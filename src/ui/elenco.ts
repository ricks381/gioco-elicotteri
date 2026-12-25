import { risultati } from '../missioni/archivio';
import { LEZIONI, MISSIONI } from '../missioni/dati';
import type { Missione } from '../missioni/tipi';
import { minuti } from '../missioni/voto';
import { ELICOTTERI } from '../vehicles/dati';
import { NOMI_METEO } from '../world/meteo';
import { el, numero, tastoChiudi } from './dom';
import { stelle } from './missione';
import type { InterfacciaVolo } from './volo';

const momento = (ora: number) => (ora < 6 || ora > 20.5 ? 'notte' : ora < 12 ? 'mattina' : ora < 17 ? 'pomeriggio' : 'sera');
/** "Seahawk, pomeriggio nuvoloso, vento 32 km/h". */
function condizioni(m: Missione): string {
  const vento = (m.vento?.forza ?? 0) * 3.6;
  return `${m.scelta ? `${ELICOTTERI.seahawk.nome} o ${ELICOTTERI.ch47.nome}` : ELICOTTERI[m.elicottero].nome}, ${momento(m.ora)}, ${NOMI_METEO[m.meteo].toLowerCase()}${vento > 10 ? `${m.meteo === 'vento' ? '' : ', vento'}\u00a0a\u00a0${numero(vento)}\u00a0km/h` : ''}`;
}

/** Quanto si è già fatto, da scrivere accanto alla voce del menu. */
export const fatte = {
  lezioni: () => LEZIONI.filter((m) => risultati()[m.id]).length,
  stelle: () => MISSIONI.reduce((s, m) => s + (risultati()[m.id]?.stelle ?? 0), 0),
};

/** Elenco delle missioni con le stelle prese, o delle lezioni con la spunta. `appena` = quella da cui si torna. */
export function mostraElenco(quali: 'missioni' | 'lezioni', volo: InterfacciaVolo, appena?: Missione): void {
  const lista = quali === 'missioni' ? MISSIONI : LEZIONI;
  const presi = risultati();
  // si riparte da quella lasciata a metà, o dalla seguente se è riuscita
  const daFare = (appena && (presi[appena.id] ? lista[lista.indexOf(appena) + 1] : appena)) ?? lista.find((m) => !presi[m.id]);
  const righe = lista.map((m, i) => {
    const r = presi[m.id];
    const esito = m.lezione
      ? el('span', r ? 'esito fatta' : 'esito', r ? '✓ Fatta' : '')
      : el('span', 'esito', stelle(r?.stelle ?? 0), el('small', '', r ? `record ${minuti(r.tempo)}` : 'da fare'));
    const b = el('button', 'missione', el('span', 'numero', String(i + 1)), el('span', 'titolo', el('b', '', m.titolo), el('span', '', m.sunto)), ...(m.lezione ? [] : [el('span', 'condizioni', condizioni(m))]), esito);
    b.type = 'button';
    if (m === daFare) b.dataset.primo = 'sempre';
    b.addEventListener('click', () => {
      pagina.remove();
      void volo.comincia(m);
    });
    return b;
  });
  const pagina = el(
    'section',
    'pagina elenco',
    el('header', '', el('h1', '', quali === 'missioni' ? 'Missioni' : 'Addestramento'), el('p', '', quali === 'missioni' ? 'Tre stelle per chi è veloce, preciso e delicato.' : 'Cinque lezioni brevi. Se sbagli, si ricomincia da lì.'), tastoChiudi(() => pagina.remove(), 'Indietro')),
    el('div', 'missioni', ...righe),
  );
  document.body.append(pagina);
}
