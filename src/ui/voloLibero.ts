import type { Gioco } from '../core/gioco';
import { salvaImpostazioni } from '../core/impostazioni';
import { ELICOTTERI, ID_ELICOTTERI } from '../vehicles/dati';
import { POSTI, type Luogo } from '../world/luoghi';
import { el, tasto } from './dom';
import { sceltaMeteo, sceltaOra } from './oraMeteo';
import { rigaScelta } from './righe';
import type { InterfacciaVolo } from './volo';

/** Da dove si è partiti l'ultima volta: riaprendo si ritrova. */
let partenza: Luogo = POSTI[0]!;

const ONDE = {
  calmo: 'Quasi piatto.',
  mosso: 'Onde basse, spruzzi in volo radente.',
  agitato: 'Onde alte: attento a volare basso.',
  tempesta: 'Il peggio che c’è: stanne in alto.',
};

/** Tutto ciò che serve per partire, in una schermata sola. Sopra si vedono l'elicottero scelto e il cielo che cambia. */
export function mostraVoloLibero(gioco: Gioco, volo: InterfacciaVolo, ricentra: () => void): void {
  const i = gioco.impostazioni;
  const quale = () => (gioco.vista === 'ch47' ? 'ch47' : 'seahawk');
  const chiudi = () => {
    pagina.remove();
    gioco.sceglieTempo = false;
    gioco.guarda(quale());
    ricentra();
  };
  const vola = tasto('', 'primario vola', () => {
    chiudi();
    void volo.vola(quale(), undefined, partenza);
  });
  vola.dataset.primo = 'sempre';
  const scrivi = () => (vola.textContent = `Vola col ${ELICOTTERI[quale()].nome}`);
  const via = tasto('Indietro', '', chiudi);
  via.dataset.indietro = '';

  const elicottero = rigaScelta('Elicottero', ID_ELICOTTERI.map((id) => [id, ELICOTTERI[id].nome] as [typeof id, string]), quale, (id) => {
    gioco.guarda(id);
    scrivi();
  });
  elicottero.querySelector<HTMLElement>('.scelta')!.dataset.schede = '';
  const da = rigaScelta('Partenza', POSTI.filter((l) => l.parti).map((l) => [l, l.nome.replace(' del faro', '')] as [Luogo, string]), () => partenza, (l) => (partenza = l));
  da.classList.add('sparsa');
  const { ore, momenti } = sceltaOra(gioco);
  const mare = rigaScelta('Mare', [['calmo', 'Calmo'], ['mosso', 'Mosso'], ['agitato', 'Agitato'], ['tempesta', 'Tempesta']] as [typeof i.mare, string][], () => i.mare, (m) => {
    i.mare = m;
    salvaImpostazioni(i);
  }, (m) => ONDE[m]);
  scrivi();
  // tre righe basse, e i pulsanti di lato: il cielo che si sta scegliendo deve restare in vista
  const righe = el('div', 'righe', el('div', '', elicottero, da), el('div', '', ore, momenti), el('div', '', sceltaMeteo(gioco), mare));
  const pagina = el('section', 'pagina libero', righe, el('div', 'bottoni', vola, via));
  document.body.append(pagina);
  // il cielo cambia in fretta, mentre si sceglie, e si vede dal basso
  gioco.sceglieTempo = true;
  gioco.guarda(quale());
  ricentra();
}
