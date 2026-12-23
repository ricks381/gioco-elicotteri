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

const scatola = (x: number, y: number, z: number) => [{ centro: [0, y / 2, 0], mezzi: [x / 2, y / 2, z / 2] }] as const satisfies DatiCarico['scafo'];
/** Quattro punti agli angoli di un rettangolo. */
const angoli = (x: number, y: number, z: number): Punto[] => [[-x, y, -z], [x, y, -z], [x, y, z], [-x, y, z]];

const CONTAINER = { scafo: scatola(2.44, 2.59, 6.06), imbraco: 'cinghie', punti: angoli(1.16, 2.59, 2.95), apice: 6.4, resistenza: 1.15, volume: 37_000, regge: 2.2, suono: 'metallo' } as const;

/** Tutti gli oggetti che si possono sollevare. Per aggiungerne uno bastano poche righe qui e il suo modello. */
export const CARICHI = {
  barile: { nome: 'Barile', massa: 200, scafo: scatola(0.56, 0.88, 0.56), baricentro: 0.44, imbraco: 'attacco', punti: [[0.27, 0.86, 0], [-0.27, 0.86, 0]], apice: 1.7, resistenza: 1, volume: 216, regge: 3, suono: 'metallo' },
  cassa: { nome: 'Cassa di legno', massa: 500, scafo: scatola(1.3, 1.1, 1.3), baricentro: 0.5, imbraco: 'cinghie', punti: angoli(0.58, 1.08, 0.58), apice: 2.6, resistenza: 1.1, volume: 1500, regge: 2, suono: 'legno' },
  rete: { nome: 'Rete di merci', massa: 900, scafo: [{ centro: [0, 0.62, 0], mezzi: [0.95, 0.62, 0.95] }], baricentro: 0.55, imbraco: 'rete', punti: angoli(0.72, 1.2, 0.72), apice: 3, resistenza: 1, volume: 1200, regge: 3.5, suono: 'sordo' },
  auto: { nome: 'Automobile', massa: 1400, scafo: [{ centro: [0, 0.55, 0], mezzi: [0.86, 0.38, 2.12] }, { centro: [0, 1.1, 0.25], mezzi: [0.66, 0.3, 1.1] }], baricentro: 0.55, imbraco: 'cinghie', punti: angoli(0.84, 0.42, 1.36), apice: 4.2, resistenza: 0.6, volume: 1150, regge: 1.8, suono: 'metallo' },
  tronchi: { nome: 'Tronchi', massa: 1500, scafo: [{ centro: [0, 0.42, 0], mezzi: [0.56, 0.42, 2.3] }], baricentro: 0.42, imbraco: 'cappio', punti: [[0, 0.84, -1.35], [0, 0.84, 1.35]], apice: 3.3, resistenza: 1, volume: 2100, regge: 4, suono: 'legno' },
  container: { ...CONTAINER, nome: 'Container vuoto', massa: 2300, baricentro: 1.15 },
  fuoristrada: { nome: 'Fuoristrada militare', massa: 2500, scafo: [{ centro: [0, 0.78, 0], mezzi: [0.98, 0.42, 2.25] }, { centro: [0, 1.5, 0.55], mezzi: [0.86, 0.4, 1.5] }], baricentro: 0.8, imbraco: 'cinghie', punti: angoli(0.8, 0.72, 2.1), apice: 5, resistenza: 0.9, volume: 1900, regge: 2.2, suono: 'metallo' },
  masso: { nome: 'Masso', massa: 3500, scafo: scatola(1.7, 1.25, 1.6), baricentro: 0.6, imbraco: 'rete', punti: angoli(0.6, 1.2, 0.6), apice: 3, resistenza: 0.7, volume: 1350, regge: 6, suono: 'sordo' },
  camion: { nome: 'Camion', massa: 8000, scafo: [{ centro: [0, 1.0, 0], mezzi: [1.2, 0.5, 3.6] }, { centro: [0, 2.1, -2.6], mezzi: [1.15, 0.7, 0.95] }, { centro: [0, 2.2, 1.2], mezzi: [1.22, 0.85, 2.35] }], baricentro: 1.25, imbraco: 'cinghie', punti: angoli(0.95, 1.0, 3.2), apice: 7.4, resistenza: 0.9, volume: 6200, regge: 2, suono: 'metallo' },
  containerPieno: { ...CONTAINER, nome: 'Container pieno', massa: 10_000, baricentro: 1.05 },
  caccia: { nome: 'Caccia parcheggiato', massa: 14_500, scafo: [{ centro: [0, 1.75, -0.4], mezzi: [0.85, 0.65, 7] }, { centro: [0, 1.7, 1.6], mezzi: [4.6, 0.12, 1.7] }], baricentro: 1.7, imbraco: 'cinghie', punti: angoli(0.7, 2.35, 2.6), apice: 7, resistenza: 0.4, volume: 14_000, regge: 1.8, suono: 'metallo' },
} as const satisfies Record<string, DatiCarico>;

export type IdCarico = keyof typeof CARICHI;
export const ID_CARICHI = Object.keys(CARICHI) as IdCarico[];
