import { scelteCambiate } from '../audio/motore';
import { salvaImpostazioni } from '../core/impostazioni';
import type { Gioco } from '../core/gioco';
import { leggiSalvataggio, PESO_MASSIMO, scriviSalvataggio, type Salvataggio } from '../core/salvataggio';
import type { Ingressi } from '../input/ingressi';
import { caricaPosti, OGGETTI, postoIniziale, salvaPosti, type Posto } from '../loads/posti';
import { risultati, unisci, type Archivio } from '../missioni/archivio';
import { LEZIONI, MISSIONI } from '../missioni/dati';
import { avviso } from './avviso';
import { condividiFile } from './condivisione';
import { el, tabella, tasto } from './dom';

const CHIAVE_COPIA = 'elicotteri.copia';
const giorno = (d: Date) => d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
const quante = (n: number, una: string, tante: string) => `${n} ${n === 1 ? una : tante}`;
const stelleDi = (a: Archivio) => MISSIONI.reduce((s, m) => s + (a[m.id]?.stelle ?? 0), 0);
const lezioniDi = (a: Archivio) => LEZIONI.filter((m) => a[m.id]).length;

function ultimaCopia(): string {
  try {
    const d = new Date(localStorage.getItem(CHIAVE_COPIA) ?? '');
    return Number.isNaN(d.getTime()) ? 'mai' : giorno(d);
  } catch {
    return 'mai';
  }
}

/** Gli oggetti spostati dal loro posto di partenza. */
function spostati(gioco: Gioco): Map<string, Posto> {
  const salvati = caricaPosti();
  return new Map(OGGETTI.flatMap((o): [string, Posto][] => {
    const p = salvati.get(o.id);
    return p && p.posizione.distanceTo(postoIniziale(o, gioco.rilievo).posizione) > 1.5 ? [[o.id, p]] : [];
  }));
}

/** Scheda "Salvataggio": che cosa è salvato, e la copia in un file da tenere al sicuro. */
export function schedaSalvataggio(gioco: Gioco, ingressi: Ingressi, rifai: () => void): HTMLElement[] {
  const tutto = risultati();
  const esporta = async () => {
    const ora = new Date();
    const posti = new Map([...caricaPosti()].filter((o): o is [string, Posto] => o[1] !== null));
    const testo = scriviSalvataggio({ missioni: risultati(), impostazioni: gioco.impostazioni, controller: ingressi.scelte, oggetti: posti }, ora);
    const file = new File([testo], `elicotteri-${ora.toISOString().slice(0, 10)}.json`, { type: 'application/json' });
    if (!(await condividiFile(file, 'Esporta'))) return;
    try {
      localStorage.setItem(CHIAVE_COPIA, ora.toISOString());
    } catch {
      // senza memoria non si ricorda la data: la copia c'è lo stesso
    }
    rifai();
  };

  const conferma = el('div', 'conferma');
  conferma.setAttribute('role', 'status');
  const usa = (s: Salvataggio) => {
    unisci(s.missioni);
    Object.assign(gioco.impostazioni, s.impostazioni);
    salvaImpostazioni(gioco.impostazioni);
    scelteCambiate();
    ingressi.importa(s.controller);
    salvaPosti(s.oggetti);
    gioco.cortile?.ricarica();
    gioco.alCambio?.();
    avviso(['Salvataggio caricato']);
    rifai();
  };
  const mostra = (s: Salvataggio | string) => {
    if (typeof s === 'string') return void conferma.replaceChildren(el('p', 'sbagliato', s));
    const si = tasto('Usa questo', 'primario', () => usa(s));
    conferma.replaceChildren(
      el('p', '', el('b', '', `Salvataggio del ${giorno(s.data)}: `), `${quante(stelleDi(s.missioni), 'stella', 'stelle')} e ${quante(lezioniDi(s.missioni), 'lezione', 'lezioni')}.`),
      el('p', 'nota', 'Impostazioni e oggetti prendono il posto di quelli di adesso. Di stelle e record resta sempre il migliore.'),
      el('div', 'bottoni', si, tasto('Annulla', '', () => conferma.replaceChildren())),
    );
    si.focus({ preventScroll: true });
  };
  const scegli = el('input');
  Object.assign(scegli, { type: 'file', accept: '.json,application/json', hidden: true });
  scegli.addEventListener('change', () => {
    const f = scegli.files?.[0];
    scegli.value = '';
    if (!f) return;
    if (f.size > PESO_MASSIMO) return mostra('Questo file non è un salvataggio del gioco');
    f.text().then((t) => mostra(leggiSalvataggio(t)), () => mostra('Il file non si apre: riprova'));
  });
  const importa = tasto('Importa', '', () => {
    // Safari apre la scelta dei file solo dopo un tocco vero
    if (navigator.userActivation && !navigator.userActivation.isActive) return void avviso(['Per scegliere un file Safari vuole un dito: tocca Importa sullo schermo'], 6);
    scegli.click();
  });

  const inVolo = !!gioco.sessione;
  return [
    el(
      'div',
      'colonne salvataggio',
      el(
        'div',
        '',
        el('h2', '', 'Su questo iPad'),
        tabella([
          ['Stelle', `${stelleDi(tutto)} di ${MISSIONI.length * 3}`],
          ['Lezioni', `${lezioniDi(tutto)} di ${LEZIONI.length}`],
          ['Oggetti spostati', String(spostati(gioco).size)],
          ['Ultima copia', ultimaCopia()],
        ]),
        el('p', 'nota', 'Si salva tutto da solo.'),
      ),
      el(
        'div',
        '',
        el('h2', '', 'Copia in un file'),
        el('p', 'nota', 'Safari può cancellare i dati di un sito che non apri da settimane. Ogni tanto fai una copia e tienila in File.'),
        el('div', 'bottoni', tasto('Esporta', 'primario', () => void esporta()), ...(inVolo ? [] : [importa, scegli])),
        ...(inVolo ? [el('p', 'nota', 'Per importare torna al menu principale.')] : []),
        conferma,
      ),
    ),
  ];
}
