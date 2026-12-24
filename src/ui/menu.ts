import type { Gioco, Vista } from '../core/gioco';
import { ELICOTTERI, ID_ELICOTTERI, type IdElicottero } from '../vehicles/dati';
import type { Ingressi } from '../input/ingressi';
import { mostraAlbum } from './album';
import { mostraComandi } from './comandi';
import { mostraCrediti } from './crediti';
import { mostraDiagnosi } from './diagnosi';
import { el, numero, tasto, testoVersione } from './dom';
import { mostraImpostazioni } from './impostazioni';
import { mostraOraMeteo } from './oraMeteo';
import { avviaProva } from './prova';
import { mostraProvaController } from './provaController';
import { mostraSuoni } from './suoni';
import type { InterfacciaVolo } from './volo';

/** Spazio occupato a sinistra dalla scheda (stile.css), in punti. */
const LARGHEZZA_SCHEDA = 350;

const VISTE: [Vista, string][] = [['seahawk', 'Seahawk'], ['entrambi', 'Entrambi'], ['ch47', 'Chinook']];

/** Menu della vetrina: scelta dell'elicottero, decollo, impostazioni; il resto sta sotto "Altro". */
export function creaMenu(gioco: Gioco, volo: InterfacciaVolo, ingressi: Ingressi): void {
  const scheda = el('aside', 'scheda');
  const scelta = el('div', 'scelta');
  scelta.setAttribute('role', 'group');
  scelta.dataset.schede = '';
  scelta.setAttribute('aria-label', 'Elicottero da guardare');

  const parti = tasto('Parti mobili', '', () => {
    // l'elenco riguarda un elicottero alla volta
    if (!gioco.partiVisibili && gioco.vista === 'entrambi') gioco.guarda('seahawk');
    gioco.mostraParti(!gioco.partiVisibili);
  });

  const tasti = VISTE.map(([vista, nome]) => {
    const b = tasto(nome, '', () => {
      gioco.guarda(vista);
      if (vista === 'entrambi' && gioco.partiVisibili) gioco.mostraParti(false);
    });
    scelta.append(b);
    return [vista, b] as const;
  });

  const decolli = ID_ELICOTTERI.map((id: IdElicottero) => [id, tasto(`Vola col ${ELICOTTERI[id].nome}`, 'primario vola', () => void volo.vola(id))] as const);
  for (const [, b] of decolli) b.dataset.primo = '';

  function aggiorna(): void {
    gioco.motore.spostaCentro(gioco.vista === 'entrambi' ? 0 : LARGHEZZA_SCHEDA / 2);
    for (const [vista, b] of tasti) b.setAttribute('aria-pressed', String(vista === gioco.vista));
    parti.setAttribute('aria-pressed', String(gioco.partiVisibili));
    scheda.replaceChildren();
    const id = ID_ELICOTTERI.find((x) => x === gioco.vista);
    for (const [quale, b] of decolli) b.hidden = !!id && quale !== id;
    scheda.hidden = !id;
    if (!id) return;
    const d = ELICOTTERI[id];
    scheda.append(el('h1', '', `${d.sigla} ${d.nome}`));
    if (!gioco.partiVisibili) {
      const r = d.reale;
      scheda.append(
        el('p', '', `Peso a vuoto ${numero(r.pesoVuoto)} kg, massimo ${numero(r.pesoMassimo)} kg. Al gancio solleva ${numero(r.gancio)} kg. Rotore da ${numero(d.rotori[0]!.diametro, 2)} m.`),
      );
      return;
    }
    scheda.append(el('p', '', 'Scegli una parte: la telecamera ci va e la mostra.'));
    scheda.append(
      el('div', 'elenco-parti', ...d.parti.map((g) => {
        const b = tasto(g.nome, 'parte', () => gioco.provaParte(id, g));
        b.style.setProperty('--colore', `#${g.colore.toString(16).padStart(6, '0')}`);
        return b;
      })),
    );
  }

  const altre = el(
    'div',
    'altre',
    parti,
    tasto('Le mie foto', '', () => void mostraAlbum()),
    tasto('Ascolta i suoni', '', () => mostraSuoni(gioco)),
    tasto('Prova del controller', '', () => mostraProvaController(ingressi)),
    tasto('Diagnosi', '', () => void mostraDiagnosi(gioco)),
    tasto('Prova 60 s', '', () => void avviaProva(gioco)),
    tasto('Crediti', '', mostraCrediti),
  );
  altre.hidden = true;
  const apri = (si: boolean) => {
    altre.hidden = !si;
    altro.setAttribute('aria-expanded', String(si));
  };
  const altro = tasto('Altro', '', () => apri(!!altre.hidden));
  altro.setAttribute('aria-expanded', 'false');

  const barra = el('nav', 'barra', scelta, ...decolli.map(([, b]) => b));
  const alto = el('nav', 'alto', tasto('Comandi', '', () => mostraComandi(ingressi)), tasto('Ora e meteo', '', () => mostraOraMeteo(gioco)), tasto('Impostazioni', '', () => mostraImpostazioni(gioco, volo, ingressi, () => {})), altro, altre);
  const interfaccia = el('div', 'interfaccia', scheda, alto, barra, el('p', 'versione', testoVersione()), el('p', 'invito-controller', 'Hai un controller? Premi un tasto del controller'));
  // B chiude prima l'elenco delle parti, poi il menu Altro
  interfaccia.addEventListener('indietro', (e) => {
    if (gioco.partiVisibili) gioco.mostraParti(false);
    else if (!altre.hidden) apri(false);
    else return;
    e.preventDefault();
  });
  document.body.append(interfaccia);
  gioco.alCambio = aggiorna;
  aggiorna();
}

/** Se online c'è una versione più nuova, propone di aggiornare. */
export function controllaVersione(): void {
  const controlla = async () => {
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}versione.json`, { cache: 'no-store' });
      if (!r.ok || document.querySelector('.nuova-versione')) return;
      const nuova = (await r.json()) as typeof __VERSIONE__;
      if (nuova.data > __VERSIONE__.data && nuova.codice !== __VERSIONE__.codice) {
        document.body.append(tasto('C’è una versione nuova: aggiorna', 'primario nuova-versione', () => location.replace(`${location.pathname}?v=${nuova.codice}`)));
      }
    } catch {
      // senza rete si continua con la versione già aperta
    }
  };
  void controlla();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void controlla();
  });
}
