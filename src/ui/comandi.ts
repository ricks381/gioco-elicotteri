import { AZIONI, esiste } from '../input/azioni';
import type { Ingressi } from '../input/ingressi';
import { dove, RUOTA } from '../input/schemi';
import { rigaCollegamento } from './controller';
import { disegnoVivo } from './disegnoController';
import { el, tabella, tasto, tastoChiudi } from './dom';
import { NOMI_PEZZI } from './glifi';

const colonna = (titolo: string, nota: string, righe: [string, string][]) => el('div', '', el('h2', '', titolo), el('p', 'nota', nota), tabella(righe));

function dita(): HTMLElement[] {
  return [
    el(
      'div',
      'colonne',
      colonna('Dita', 'Le leve nascono dove appoggi i pollici.', [
        ['Leva sinistra, su e giù', 'sali e scendi'],
        ['Leva sinistra, ai lati', 'ruota'],
        ['Leva destra', 'inclina e vai'],
        ['Hovering', 'resta fermo sul posto'],
        ['Gancio', 'cala, aggancia; tieni premuto per sganciare in volo'],
        ['▲ ▼', 'recupera e cala la corda'],
        ['Un dito al centro', 'gira la telecamera'],
        ['Due dita', 'avvicina e allontana'],
        ['Motore ed elicottero', 'motori, porte, verricello, comandi fini, pieno'],
        ['Mappa', 'tocca un luogo per andarci o partire da lì'],
        ['Nelle foto', 'un dito gira, due spostano e inclinano'],
      ]),
      colonna('Tastiera', 'Le leve a schermo spariscono al primo tasto.', [
        ['W, S', 'sali e scendi'],
        ['A, D', 'ruota'],
        ['Frecce', 'inclina e vai'],
        ['H, N', 'hovering, comandi fini'],
        ['G', 'gancio'],
        ['R, F', 'recupera e cala la corda'],
        ['V, O', 'vista dal gancio, portellone'],
        ['L, K', 'luci, faro'],
        ['C, E', 'telecamera, motore ed elicottero'],
        ['M', 'mappa'],
        ['P o Esc', 'pausa'],
      ]),
    ),
  ];
}

function controller(ingressi: Ingressi): HTMLElement[] {
  const ruota = dove(ingressi.schema.tasti, 'ruota');
  return [
    rigaCollegamento(ingressi),
    disegnoVivo(ingressi),
    el('p', 'nota', `Ruota delle azioni: tieni premuto ${ruota ? NOMI_PEZZI[ruota.tasto] : ''}, scegli con la levetta destra e rilascia. Contiene: ${RUOTA.filter(esiste).map((a) => AZIONI[a].nome).join(', ')}.`),
    el(
      'div',
      'colonne',
      colonna('Menu', 'Uguale in ogni schermata.', [
        ['Croce o levetta sinistra', 'sposta la selezione'],
        ['Sinistra e destra', 'regola i cursori'],
        ['A, B', 'conferma, indietro'],
        ['LB, RB', 'cambia scheda o elicottero'],
        ['Levetta destra', 'scorri, gira attorno all’elicottero'],
        ['LT, RT', 'zoom, davanti agli elicotteri'],
      ]),
      colonna('Foto', 'Dalla ruota delle azioni.', [
        ['Levetta sinistra', 'sposta la telecamera'],
        ['Levetta destra', 'guarda'],
        ['LT, RT', 'scendi e sali'],
        ['LB, RB', 'inclina'],
        ['Croce su e giù', 'zoom'],
        ['X, A, B', 'nascondi le scritte, scatta, esci'],
      ]),
      colonna('Mappa', 'A gioco fermo.', [
        ['Levetta sinistra', 'sposta il cursore'],
        ['LT, RT', 'zoom'],
        ['A', 'metti o togli la destinazione'],
        ['X', 'parti da qui, dai luoghi con la H'],
        ['B', 'chiudi'],
      ]),
    ),
  ];
}

/** Elenco dei comandi: il disegno del controller oppure dita e tastiera. */
export function mostraComandi(ingressi: Ingressi): void {
  const corpo = el('div', 'corpo-scheda');
  const schede = el('div', 'scelta schede');
  schede.dataset.schede = '';
  const voci = ([['Controller', () => controller(ingressi)], ['Dita e tastiera', dita]] as const).map(([nome, crea], i) => {
    const b = tasto(nome, '', () => apri(i));
    schede.append(b);
    return { b, crea };
  });
  const apri = (quale: number) => {
    voci.forEach(({ b }, i) => b.setAttribute('aria-pressed', String(i === quale)));
    corpo.replaceChildren(...voci[quale]!.crea());
    pagina.scrollTop = 0;
  };
  const pagina = el('section', 'pagina schema', el('header', '', el('h1', '', 'Comandi'), schede, tastoChiudi(() => pagina.remove())), corpo, el('p', 'nota', 'In modalità realistica la leva sinistra, o i grilletti, muovono il collettivo: resta dove lo lasci. In assistita, lasciando tutto, l’elicottero si ferma e tiene la quota da solo.'));
  apri(ingressi.fonte === 'controller' ? 0 : 1);
  document.body.append(pagina);
}
