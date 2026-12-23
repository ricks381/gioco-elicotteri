import { el, tabella, tasto } from './dom';

/** Schema dei comandi: dita, tastiera e gamepad. */
export function mostraComandi(): void {
  const colonna = (titolo: string, nota: string, righe: [string, string][]) => el('div', '', el('h2', '', titolo), el('p', 'nota', nota), tabella(righe));
  const pagina = el(
    'section',
    'pagina schema',
    el('header', '', el('h1', '', 'Comandi'), tasto('Chiudi', 'primario', () => pagina.remove())),
    el(
      'div',
      'colonne tre',
      colonna('Dita', 'Le leve nascono dove appoggi i pollici.', [
        ['Leva sinistra, su e giù', 'sali e scendi'],
        ['Leva sinistra, ai lati', 'ruota'],
        ['Leva destra', 'inclina e vai'],
        ['Hovering', 'resta fermo sul posto'],
        ['Gancio', 'cala, aggancia, sgancia'],
        ['▲ ▼', 'recupera e cala la corda'],
        ['Un dito al centro', 'gira la telecamera'],
        ['Due dita', 'avvicina e allontana'],
      ]),
      colonna('Tastiera', 'Le leve a schermo spariscono al primo tasto.', [
        ['W, S', 'sali e scendi'],
        ['A, D', 'ruota'],
        ['Frecce', 'inclina e vai'],
        ['H', 'hovering'],
        ['G', 'gancio'],
        ['R, F', 'recupera e cala la corda'],
        ['C', 'cambia telecamera'],
        ['M', 'motore ed elicottero'],
        ['P o Esc', 'pausa'],
      ]),
      colonna('Gamepad', 'Collegalo col Bluetooth e muovi una leva.', [
        ['Leva sinistra', 'sali, scendi, ruota'],
        ['Leva destra', 'inclina e vai'],
        ['A oppure ✕', 'hovering'],
        ['B oppure ○', 'gancio'],
        ['Croce su e giù', 'recupera e cala la corda'],
        ['Y oppure △', 'cambia telecamera'],
        ['X oppure □', 'motore ed elicottero'],
        ['Menu oppure Options', 'pausa'],
      ]),
    ),
    el('p', 'nota', 'In modalità realistica la leva sinistra è il collettivo: in verticale resta dove la lasci. In assistita torna al centro e l’elicottero tiene la quota da solo.'),
  );
  document.body.append(pagina);
}
