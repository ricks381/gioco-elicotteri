import type { Sessione } from '../core/sessione';
import type { Situazione } from '../input/tastiera';

/** Schermate che stanno sopra tutto il resto, dalla più alta. */
const SOPRA = ['.guasto', '.scollegato', '.cattura', '.sposta', '.anteprima'];

/** Schermata più in alto fra quelle aperte sopra il gioco. Null = si vede il gioco, o la vetrina. */
export function schermata(): HTMLElement | null {
  for (const s of SOPRA) {
    const e = document.querySelector<HTMLElement>(s);
    if (e) return e;
  }
  const pagine = document.querySelectorAll<HTMLElement>('.pagina:not([hidden])');
  return pagine[pagine.length - 1] ?? document.querySelector<HTMLElement>('.pausa') ?? document.querySelector<HTMLElement>('.carta');
}

/** Dice agli ingressi quale schermata è viva: da questo dipende cosa fa ogni tasto. */
export function doveSono(sessione: Sessione | null | undefined): Situazione {
  const s = schermata();
  // qualche schermata legge il controller per conto suo: prova dei tasti, riassegnazione, procedura guidata
  if (s) return s.dataset.ascolto === 'diretto' ? 'niente' : 'menu';
  const { classList: c } = document.body;
  if (c.contains('in-prova') || c.contains('in-partenza') || document.querySelector('.avvio')) return 'niente';
  if (!sessione) return document.querySelector('.interfaccia') ? 'vetrina' : 'niente';
  if (document.querySelector('.mappa')) return 'mappa';
  return sessione.telecamere.tipo === 'foto' ? 'foto' : 'volo';
}
