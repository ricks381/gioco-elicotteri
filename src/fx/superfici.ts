import { Color } from 'three/webgpu';
import { CONFIG } from '../config';

/** Che cosa può alzarsi da terra: una voce per ogni terreno di `CONFIG.polvere.superfici`. */
export type Superficie = keyof typeof CONFIG.polvere.superfici;
export const SUPERFICI = Object.keys(CONFIG.polvere.superfici) as Superficie[];

/** Ciò che vola via rasoterra, un pezzetto alla volta. L'ordine è quello dei numeri passati alla scheda video. */
export const GRANI = ['sabbia', 'sassolini', 'fili', 'foglie', 'neve', 'carta', 'gocce'] as const;
export type Grano = (typeof GRANI)[number];

export interface Fondo {
  quanta: number;
  soglia: number;
  alta: number;
  /** Tinta della polvere, in luce lineare. */
  tinta: [number, number, number];
  grano: number;
  quanti: number;
}

/** Le stesse cose della configurazione, pronte da usare. */
export const FONDI = Object.fromEntries(
  Object.entries(CONFIG.polvere.superfici).map(([nome, s]) => [nome, { quanta: s.quanta, soglia: s.soglia, alta: s.alta, tinta: new Color(s.colore).toArray() as [number, number, number], grano: GRANI.indexOf(s.grani as Grano), quanti: s.quanti }]),
) as Record<Superficie, Fondo>;

/** Che cosa c'è sotto un punto della mappa. */
export interface LeggiSuolo {
  che(x: number, z: number): Superficie;
  /** Quota della superficie, acqua compresa. */
  quota(x: number, z: number): number;
}
