import type { Punto } from '../vehicles/dati';

/** Come si aggancia: quattro cinghie, rete, cappio attorno ai tronchi, fasce sotto lo scafo, attacco unico in cima. */
export type Imbraco = 'cinghie' | 'rete' | 'cappio' | 'fasce' | 'attacco';

export interface DatiCarico {
  /** Nome che si legge a schermo. */
  nome: string;
  massa: number;
  /** Scatole per gli urti, con l'origine a terra al centro dell'oggetto. Il muso guarda verso −Z. */
  scafo: readonly { centro: Punto; mezzi: Punto }[];
  /** Altezza del baricentro da terra. */
  baricentro: number;
  imbraco: Imbraco;
  /** Punti dell'oggetto a cui arrivano le cinghie, e altezza da terra del punto in cui si riuniscono sul gancio. */
  punti: readonly Punto[];
  apice: number;
  /** Coefficiente di resistenza dell'aria: 0,5 = affusolato, 1,2 = piatto. */
  resistenza: number;
  /** Litri d'acqua che sposta se è tutto immerso: se superano i chili, galleggia. */
  volume: number;
  /** Velocità d'urto che non fa danni, in m/s. */
  regge: number;
  suono: 'metallo' | 'legno' | 'sordo';
}

type Scatola = DatiCarico['scafo'][number];
/** Scatola dati i limiti: da x0 a x1, da y0 a y1, da z0 a z1. */
const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Scatola => ({ centro: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], mezzi: [(x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2] });
/** Appoggi delle ruote, a destra e a sinistra: raggio, mezza larghezza, distanza dal centro, posizione di ogni asse. */
const ruote = (r: number, w: number, x: number, assi: readonly number[]): Scatola[] => assi.flatMap((z) => [1, -1].map((s) => box(s * x - w, s * x + w, 0, r, z - r * 0.6, z + r * 0.6)));
/** Quattro punti a coppie: destra e sinistra davanti, destra e sinistra dietro. */
const coppie = (davanti: Punto, dietro: Punto): Punto[] => [davanti, dietro].flatMap(([x, y, z]): Punto[] => [[x, y, z], [-x, y, z]]);

const CONTAINER = { scafo: [box(-1.22, 1.22, 0, 2.59, -3.03, 3.03)], imbraco: 'cinghie', punti: coppie([1.14, 2.6, -2.94], [1.14, 2.6, 2.94]), apice: 6.4, resistenza: 1.15, volume: 37_000, regge: 2.2, suono: 'metallo' } as const;

/** Tutti gli oggetti che si possono sollevare. Per aggiungerne uno bastano poche righe qui e il suo modello: in `tools/blender/oggetti.py`, oppure disegnato come i mezzi della mappa in `murati.ts`. */
export const CARICHI = {
  barile: { nome: 'Barile', massa: 200, scafo: [box(-0.28, 0.28, 0, 0.88, -0.28, 0.28)], baricentro: 0.44, imbraco: 'attacco', punti: [[0.285, 0.93, 0], [-0.285, 0.93, 0]], apice: 1.7, resistenza: 1, volume: 216, regge: 3, suono: 'metallo' },
  cassa: { nome: 'Cassa di legno', massa: 500, scafo: [box(-0.65, 0.65, 0, 1.11, -0.65, 0.65)], baricentro: 0.5, imbraco: 'cinghie', punti: coppie([0.58, 1.165, -0.58], [0.58, 1.165, 0.58]), apice: 2.7, resistenza: 1.1, volume: 1500, regge: 2, suono: 'legno' },
  aereo: { nome: 'Aereo da turismo', massa: 750, scafo: [box(-0.55, 0.55, 0.72, 1.66, -2.5, 2.2), box(-0.3, 0.3, 1.0, 1.6, 2.2, 5), box(-0.5, 0.5, 1.6, 2.22, -0.9, 1.4), box(-5.45, 5.45, 2.2, 2.46, -0.85, 0.75), box(-1.72, 1.72, 1.44, 1.58, 4.05, 5.1), box(-0.06, 0.06, 1.55, 2.72, 4.2, 5.6), ...ruote(0.22, 0.07, 1.18, [0.4]), box(-0.07, 0.07, 0, 0.44, -2.18, -1.78)], baricentro: 1.25, imbraco: 'cinghie', punti: coppie([1.5, 2.49, -0.55], [1.5, 2.49, 0.45]), apice: 5, resistenza: 0.14, volume: 1500, regge: 1.7, suono: 'metallo' },
  rete: { nome: 'Rete di merci', massa: 900, scafo: [box(-1.0, 0.86, 0, 0.6, -0.82, 0.82), box(-0.85, 0.78, 0.6, 1.12, -0.72, 0.62)], baricentro: 0.55, imbraco: 'rete', punti: [[0.3, 1.17, -0.36], [-0.48, 1.17, -0.36], [0.3, 1.17, 0.36], [-0.48, 1.17, 0.36]], apice: 3, resistenza: 1, volume: 1200, regge: 3.5, suono: 'sordo' },
  auto: { nome: 'Automobile', massa: 1400, scafo: [box(-0.86, 0.86, 0.28, 0.8, -2.15, 2.15), box(-0.81, 0.81, 0.4, 0.96, -2.1, 2.1), box(-0.73, 0.73, 0.5, 1.16, -1.0, 1.6), box(-0.62, 0.62, 0.6, 1.38, -0.6, 1.1), ...ruote(0.3, 0.09, 0.74, [-1.3, 1.32])], baricentro: 0.55, imbraco: 'cinghie', punti: coppie([0.89, 0.34, -1.3], [0.89, 0.34, 1.32]), apice: 4.4, resistenza: 0.6, volume: 1150, regge: 1.8, suono: 'metallo' },
  tronchi: { nome: 'Tronchi', massa: 1500, scafo: [box(-0.63, 0.63, 0, 0.44, -2.32, 2.32), box(-0.42, 0.42, 0.44, 0.79, -2.32, 2.32)], baricentro: 0.38, imbraco: 'cappio', punti: [[0, 0.85, -1.35], [0, 0.85, 1.35]], apice: 3.3, resistenza: 1, volume: 2100, regge: 4, suono: 'legno' },
  gommone: { nome: 'Gommone', massa: 1600, scafo: [box(-1.42, 1.42, 0.1, 0.74, -2.5, 3.4), box(-1, 1, 0.2, 0.92, -3.35, -2.5), box(-0.7, 0.7, 0, 0.3, -1.2, 3.2), box(-0.4, 0.4, 0.74, 1.42, 0.05, 0.75), box(-0.64, 0.64, 0.6, 1.42, 3.2, 4), box(-0.79, 0.79, 0.74, 1.98, 2.56, 2.84)], baricentro: 0.55, imbraco: 'fasce', punti: coppie([1.47, 0.42, -1.75], [1.47, 0.42, 2.2]), apice: 5, resistenza: 0.6, volume: 6500, regge: 3, suono: 'sordo' },
  container: { ...CONTAINER, nome: 'Container vuoto', massa: 2300, baricentro: 1.15 },
  fuoristrada: { nome: 'Fuoristrada militare', massa: 2500, scafo: [box(-1.05, 1.05, 0.46, 1.1, -2.3, -0.8), box(-1.05, 1.05, 0.46, 1.26, -0.8, 2.28), box(-0.88, 0.88, 1.26, 1.83, -0.6, 1.1), ...ruote(0.465, 0.155, 0.915, [-1.6, 1.56])], baricentro: 0.8, imbraco: 'cinghie', punti: coppie([0.72, 1.155, -2.02], [0.86, 1.345, 2.08]), apice: 5, resistenza: 0.9, volume: 1900, regge: 2.2, suono: 'metallo' },
  masso: { nome: 'Masso', massa: 3500, scafo: [box(-0.8, 0.8, 0, 0.75, -0.8, 0.78), box(-0.6, 0.55, 0.75, 1.24, -0.6, 0.55)], baricentro: 0.6, imbraco: 'rete', punti: coppie([0.26, 1.29, -0.26], [0.26, 1.29, 0.26]), apice: 3, resistenza: 0.7, volume: 1350, regge: 6, suono: 'sordo' },
  furgone: { nome: 'Furgone', massa: 3800, scafo: [box(-1, 1, 0.26, 1.28, -2.65, 2.64), box(-0.96, 0.96, 1.28, 2.44, -1, 2.6), ...ruote(0.35, 0.12, 0.86, [-1.75, 1.65])], baricentro: 0.95, imbraco: 'cinghie', punti: coppie([1.03, 0.4, -1.75], [1.03, 0.4, 1.65]), apice: 5.8, resistenza: 0.8, volume: 3400, regge: 1.9, suono: 'metallo' },
  camion: { nome: 'Camion', massa: 8000, scafo: [box(-1.2, 1.2, 0.72, 1.3, -3.64, 3.62), box(-1.21, 1.21, 0.8, 2.83, -3.64, -1.72), box(-1.25, 1.25, 1.2, 2.98, -1.14, 3.64), ...ruote(0.6, 0.19, 1.02, [-2.5, 1.02, 2.42])], baricentro: 1.25, imbraco: 'cinghie', punti: coppie([1.27, 1.06, -3.52], [1.3, 1.3, 3.52]), apice: 7.6, resistenza: 0.9, volume: 6200, regge: 2, suono: 'metallo' },
  containerPieno: { ...CONTAINER, nome: 'Container pieno', massa: 10_000, baricentro: 1.05 },
  autobus: { nome: 'Autobus', massa: 11_000, scafo: [box(-1.26, 1.26, 0.34, 3.12, -5.98, 5.95), box(-0.9, 0.9, 3.08, 3.3, -0.6, 1.8), ...ruote(0.48, 0.15, 1.1, [-3.5, 2.9])], baricentro: 1.2, imbraco: 'cinghie', punti: coppie([1.3, 0.6, -4.5], [1.3, 0.6, 4.3]), apice: 8.6, resistenza: 0.95, volume: 9500, regge: 1.9, suono: 'metallo' },
  caccia: { nome: 'Caccia parcheggiato', massa: 14_500, scafo: [box(-1.1, 1.1, 1.45, 2.32, -2.4, 3.2), box(-0.45, 0.45, 1.5, 2.32, -7.2, 7), box(-0.3, 0.3, 2.32, 2.68, -4.8, 4), box(-4.62, 4.62, 1.78, 1.96, 0.4, 3.8), box(-2.6, 2.6, 1.74, 1.94, 4.8, 6.6), box(-0.08, 0.08, 2.32, 4.75, 4.2, 6.6), ...ruote(0.36, 0.1, 1.36, [1.45]), box(-0.09, 0.09, 0, 0.29, -3.92, -3.56)], baricentro: 1.7, imbraco: 'cinghie', punti: coppie([0.55, 2.43, -2.1], [0.58, 2.43, 3.1]), apice: 7, resistenza: 0.4, volume: 14_000, regge: 1.8, suono: 'metallo' },
} as const satisfies Record<string, DatiCarico>;

export type IdCarico = keyof typeof CARICHI;
/** Come lo si chiama nei suggerimenti delle missioni, con il suo articolo. */
export const DETTI: Record<IdCarico, string> = {
  barile: 'il barile', cassa: 'la cassa', aereo: 'l’aereo', rete: 'la rete', auto: 'l’auto', tronchi: 'i tronchi', gommone: 'il gommone', container: 'il container',
  fuoristrada: 'il fuoristrada', masso: 'il masso', furgone: 'il furgone', camion: 'il camion', containerPieno: 'il container', autobus: 'l’autobus', caccia: 'il caccia',
};
export const ID_CARICHI = Object.keys(CARICHI) as IdCarico[];
