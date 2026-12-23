import type { Gioco, Vista } from '../core/gioco';
import { ELICOTTERI, ID_ELICOTTERI } from '../vehicles/dati';
import { mostraCrediti } from './crediti';
import { mostraDiagnosi } from './diagnosi';
import { el, numero, tasto, testoVersione } from './dom';
import { avviaProva } from './prova';

/** Spazio occupato a sinistra dalla scheda (stile.css), in punti. */
const LARGHEZZA_SCHEDA = 330;

const VISTE: [Vista, string][] = [['seahawk', 'Seahawk'], ['entrambi', 'Entrambi'], ['ch47', 'Chinook']];

/** Comandi della vetrina: scelta dell'elicottero, parti mobili, diagnosi, prova e crediti. */
export function creaMenu(gioco: Gioco): void {
  const scheda = el('aside', 'scheda');
  const scelta = el('div', 'scelta');
  scelta.setAttribute('role', 'group');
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

  function aggiorna(): void {
    gioco.motore.spostaCentro(gioco.vista === 'entrambi' ? 0 : LARGHEZZA_SCHEDA / 2);
    for (const [vista, b] of tasti) b.setAttribute('aria-pressed', String(vista === gioco.vista));
    parti.setAttribute('aria-pressed', String(gioco.partiVisibili));
    scheda.replaceChildren();
    const id = ID_ELICOTTERI.find((x) => x === gioco.vista);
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
    scheda.append(el('p', '', 'Tocca una parte: la telecamera ci va e la mostra.'));
    scheda.append(
      el('div', 'elenco-parti', ...d.parti.map((g) => {
        const b = tasto(g.nome, 'parte', () => gioco.provaParte(id, g));
        b.style.setProperty('--colore', `#${g.colore.toString(16).padStart(6, '0')}`);
        return b;
      })),
      el('h2', '', 'Da costruire o separare'),
      el('ul', 'da-fare', ...d.daFare.map((t) => el('li', '', t))),
    );
  }

  const barra = el('nav', 'barra', scelta, parti, tasto('Diagnosi', '', () => void mostraDiagnosi(gioco)), tasto('Prova 60 s', '', () => void avviaProva(gioco)), tasto('Crediti', '', mostraCrediti));
  document.body.append(el('div', 'interfaccia', scheda, barra, el('p', 'versione', testoVersione())));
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
        document.body.append(tasto('C’è una versione nuova: tocca per aggiornare', 'primario nuova-versione', () => location.replace(`${location.pathname}?v=${nuova.codice}`)));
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
