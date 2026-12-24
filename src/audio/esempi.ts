import type { Canale } from './canali';

export type Valori = Partial<Record<Canale, number>>;

/** Luoghi e tempi tipici: li usano la pagina di ascolto e i controlli fuori dal tempo reale. */
export const LUOGHI_DA_SENTIRE = {
  riva: ['Riva', { riva: 1, onde: 1, vento: 4, gabbiani: 0.8 }],
  tempesta: ['Mare in tempesta', { riva: 1, onde: 3.2, vento: 15, pioggia: 1, largo: 0.5 }],
  largo: ['Mare aperto', { largo: 1, onde: 1, vento: 5 }],
  cima: ['Vento in quota', { vento: 14, fischia: 1 }],
  paese: ['Paese', { paese: 1, vento: 2 }],
  porto: ['Porto', { porto: 1, riva: 0.5, onde: 0.6, vento: 3, gabbiani: 1 }],
  torrente: ['Torrente nel bosco', { torrente: 1, vento: 2, bosco: 0.5 }],
  pioggia: ['Pioggia', { pioggia: 1, vento: 5 }],
  notte: ['Notte', { notte: 1, vento: 2, bosco: 0.6 }],
} as const satisfies Record<string, readonly [string, Valori]>;

/** Suoni che continuano finché durano. */
export const CONTINUI_DA_SENTIRE = {
  corda: ['Corda che cigola', { cigola: 1 }],
  verricello: ['Verricello', { verricello: 1.5, tiro: 0.7 }],
  portellone: ['Portellone', { motorino: 120 }],
  pieghe: ['Pale che si ripiegano', { motorino: 88 }],
  rullaggio: ['Ruote che rotolano', { rotola: 9 }],
  sabbia: ['Sabbia addosso', { sabbia: 1 }],
  gocce: ['Pioggia addosso', { gocce: 1 }],
  spruzzi: ['Spruzzi', { spruzzi: 1 }],
} as const satisfies Record<string, readonly [string, Valori]>;

/** Passaggio radente: arriva da destra a 55 m/s e sfila a 40 m da chi ascolta. `t` in secondi, dura 20. */
export function passaggio(t: number): Valori {
  const x = 550 - 55 * t;
  const d = Math.hypot(x, 40);
  const lato = x / d;
  return { aria: 55, distanza: d, latoA: lato, latoB: lato, latoM: lato, fronte: lato, doppler: 343 / (343 - 55 * lato), eco: 240 / d };
}
