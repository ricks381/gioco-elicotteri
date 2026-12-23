import { CONFIG } from '../config';
import { gradino, limita, mescola } from './numeri';

/** Densità dell'aria a quota zero, in kg/m³. */
export const ARIA = 1.225;

/** Aria incontrata dal disco: `assiale` lungo l'albero (positiva se il rotore sale), `traverso` lungo il disco, in m/s. */
export interface Flusso {
  assiale: number;
  traverso: number;
  /** Densità rispetto al livello del mare. */
  densita: number;
  /** Altezza del mozzo dalla superficie sottostante, in metri. */
  suolo: number;
  acqua: boolean;
}

/** Effetto suolo: 1 / (1 − (R/4z)²), al massimo 1,25. Sull'acqua vale la metà. */
export function effettoSuolo(z: number, raggio: number, acqua = false): number {
  const q = (raggio / (4 * Math.max(z, 0.01))) ** 2;
  const k = q >= 0.2 ? 1.25 : 1 / (1 - q);
  return acqua ? 1 + (k - 1) / 2 : k;
}

/** Portanza traslazionale: da 30 a 80 km/h l'efficienza sale fino a +20%. */
export const traslazione = (v: number): number => 1 + CONFIG.volo.traslazione * gradino(v * 3.6, 30, 80);

/** Moltiplicatore complessivo della spinta. In velocità il cuscino d'aria resta indietro e l'effetto suolo svanisce. */
export function rendimento(f: Flusso, raggio: number): number {
  const suolo = 1 + (effettoSuolo(f.suolo, raggio, f.acqua) - 1) / (1 + (f.traverso / 14) ** 2);
  return f.densita * suolo * traslazione(f.traverso);
}

/** Di quanto l'aria che attraversa il disco toglie passo alle pale. */
const passoPerso = (f: Flusso, velocitaRiferimento: number): number => f.assiale / (velocitaRiferimento * (1 + f.traverso / 30));

/** Spinta in newton. `massima` = spinta con tutto il passo, a giri pieni, a quota zero e lontano dal suolo. */
export function spinta(collettivo: number, giri: number, massima: number, raggio: number, velocitaRiferimento: number, f: Flusso): number {
  // oltre un certo passo le pale stallano: la spinta non cresce più
  const passo = limita(collettivo - passoPerso(f, velocitaRiferimento), -0.06, 1.12);
  return massima * giri * giri * rendimento(f, raggio) * passo;
}

/** Passo collettivo che serve per ottenere una certa spinta: l'inverso di `spinta`. */
export function passoPerSpinta(voluta: number, giri: number, massima: number, raggio: number, velocitaRiferimento: number, f: Flusso): number {
  const piena = massima * Math.max(giri * giri, 0.05) * rendimento(f, raggio);
  return voluta / piena + passoPerso(f, velocitaRiferimento);
}

/**
 * Velocità dell'aria spinta in basso dal disco (teoria della quantità di moto).
 * In discesa verticale la teoria non vale: si usa la curva misurata di Leishman.
 */
export function velocitaIndotta(T: number, raggio: number, f: Flusso): number {
  if (T <= 0) return 0;
  const vh = Math.sqrt(T / (2 * ARIA * f.densita * Math.PI * raggio * raggio));
  const x = f.assiale / vh;
  let v = vh;
  for (let i = 0; i < 8; i++) v = mescola(v, (vh * vh) / Math.max(0.2 * vh, Math.hypot(f.traverso, f.assiale + v)), 0.5);
  if (x >= 0) return v;
  const k = Math.max(x, -2);
  const discesa = vh * (1 - 1.125 * k - 1.372 * k * k - 1.718 * k ** 3 - 0.655 * k ** 4);
  return mescola(discesa, v, gradino(f.traverso / vh, 0.4, 1.3));
}

/** Potenza assorbita dal rotore, in watt. Negativa quando è l'aria a farlo girare (autorotazione). */
export function potenza(T: number, giri: number, raggio: number, profilo: number, giriNominali: number, f: Flusso): number {
  const mu = f.traverso / (giriNominali * raggio);
  return T * (1.15 * velocitaIndotta(T, raggio, f) + f.assiale) + profilo * f.densita * giri ** 3 * (1 + 3 * mu * mu);
}

/** Anello di vortice: quanto il rotore affonda nella propria scia (0 = niente, 1 = pieno). */
export const anelloDiVortice = (f: Flusso): number => gradino(-f.assiale, 5, 9) * (1 - gradino(f.traverso, 8, 15));
