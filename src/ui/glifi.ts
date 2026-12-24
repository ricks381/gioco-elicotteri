import type { Gesto, Pezzo } from '../input/schemi';
import { el } from './dom';

/** Nome di ogni pezzo del controller, per le scritte e per chi usa un lettore di schermo. */
export const NOMI_PEZZI: Readonly<Record<Pezzo, string>> = {
  A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB', LT: 'LT', RT: 'RT', View: 'View', Menu: 'Menu',
  L3: 'levetta sinistra premuta', R3: 'levetta destra premuta', LS: 'levetta sinistra', RS: 'levetta destra',
  Su: 'croce su', Giu: 'croce giù', Sinistra: 'croce a sinistra', Destra: 'croce a destra',
};

const COLORI: Partial<Record<Pezzo, string>> = { A: '#86e05a', B: '#ff7a6b', X: '#6bbcff', Y: '#ffd23e' };
const lettera = (t: string, x: number, y: number, misura: number, colore = '#fff') => `<text x="${x}" y="${y}" font-size="${misura}" fill="${colore}">${t}</text>`;
const disco = '<circle class="fondo-glifo" cx="20" cy="20" r="17.5"/>';
const piastra = (l: number) => `<rect class="fondo-glifo" x="2.5" y="6.5" width="${l - 5}" height="27" rx="9"/>`;
const grilletto = '<path class="fondo-glifo" d="M10 37.5h34a4 4 0 0 0 4-4V20C48 9 40 2.5 27 2.5S6 9 6 20v13.5a4 4 0 0 0 4 4z"/>';
const croce = (braccio: string) => `<path class="fondo-glifo" d="M14 3h12v11h11v12H26v11H14V26H3V14h11z"/><path d="${braccio}" fill="#ffb52e"/>`;
const levetta = (l: string, premuta: boolean) => `${disco}<circle cx="20" cy="20" r="10.5" fill="${premuta ? '#ffb52e' : 'none'}" stroke="#fff" stroke-width="1.6"/>${lettera(l, 20, 25, 13.5, premuta ? '#1c1503' : '#fff')}`;

const DISEGNI: Record<Pezzo, string> = {
  A: disco + lettera('A', 20, 27.4, 21, COLORI.A),
  B: disco + lettera('B', 20, 27.4, 21, COLORI.B),
  X: disco + lettera('X', 20, 27.4, 21, COLORI.X),
  Y: disco + lettera('Y', 20, 27.4, 21, COLORI.Y),
  LB: piastra(54) + lettera('LB', 27, 26, 17),
  RB: piastra(54) + lettera('RB', 27, 26, 17),
  LT: grilletto + lettera('LT', 27, 28, 17),
  RT: grilletto + lettera('RT', 27, 28, 17),
  View: `${disco}<path d="M12.5 13.5h10v8h-10zM17.5 18.5h10v8h-10z" fill="#161d22" stroke="#fff" stroke-width="2"/>`,
  Menu: `${disco}<path d="M12 14h16M12 20h16M12 26h16" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`,
  L3: levetta('L', true),
  R3: levetta('R', true),
  LS: levetta('L', false),
  RS: levetta('R', false),
  Su: croce('M20 5.5l5 6.5H15z'),
  Giu: croce('M20 34.5l5-6.5H15z'),
  Sinistra: croce('M5.5 20l6.5-5v10z'),
  Destra: croce('M34.5 20l-6.5-5v10z'),
};
const LARGHI: readonly Pezzo[] = ['LB', 'RB', 'LT', 'RT'];
const FRECCE = { su: 'M20 -9l5 6h-10z', giu: 'M20 49l5-6h-10z', sinistra: 'M-9 20l6-5v10z', destra: 'M49 20l-6-5v10z' } as const;

/** La stessa icona dentro un altro disegno, centrata in un punto. */
export function glifoInDisegno(p: Pezzo, x: number, y: number, alto = 34): string {
  const largo = LARGHI.includes(p) ? 54 : 40;
  const l = (alto * largo) / 40;
  return `<svg class="glifo" x="${x - l / 2}" y="${y - alto / 2}" width="${l}" height="${alto}" viewBox="0 0 ${largo} 40">${DISEGNI[p]}</svg>`;
}

/** Icona di un tasto: disco scuro e bordo bianco, così si legge anche sulla sabbia chiara. */
export function glifo(p: Pezzo, verso?: Gesto['verso']): HTMLElement {
  const largo = LARGHI.includes(p) ? 54 : 40;
  const bordo = verso ? 10 : 0;
  const s = el('span', `glifo${largo > 40 ? ' largo' : ''}`);
  s.setAttribute('role', 'img');
  s.setAttribute('aria-label', NOMI_PEZZI[p] + (verso ? ` ${verso === 'giu' ? 'in giù' : verso === 'su' ? 'in su' : `a ${verso}`}` : ''));
  s.innerHTML = `<svg viewBox="${-bordo} ${-bordo} ${largo + bordo * 2} ${40 + bordo * 2}" aria-hidden="true">${DISEGNI[p]}${verso ? `<path d="${FRECCE[verso]}" fill="#ffb52e" stroke="#12181d" stroke-width="1"/>` : ''}</svg>`;
  return s;
}
