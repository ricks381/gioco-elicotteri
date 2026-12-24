import { type Volume, VOLUMI } from '../audio/canali';
import type { Modalita } from '../physics/controllo';
import type { CONFIG } from '../config';

export interface Posto {
  /** Centro, in frazioni dello schermo. */
  x: number;
  y: number;
}

export interface Impostazioni {
  modalita: Modalita;
  avvioRapido: boolean;
  vento: keyof typeof CONFIG.vento.scelte;
  mare: keyof typeof CONFIG.mare.scelte;
  carburante: boolean;
  hud: 'completo' | 'minimo' | 'spento';
  /** Sensibilità, dimensione e trasparenza dei comandi: 1 = normale. */
  sensibilita: number;
  grandezza: number;
  opacita: number;
  /** Leva destra: tirare indietro alza il muso (vero, come sugli aerei) oppure il contrario. */
  invertiAvanti: boolean;
  invertiSali: boolean;
  mancino: boolean;
  suoni: boolean;
  /** Suona anche con l'iPad in modalità silenziosa. */
  sempre: boolean;
  /** Volumi da 0 a 1. */
  volumi: Record<Volume, number>;
  /** Con la corda calata, vista dal gancio in un riquadro. */
  riquadro: boolean;
  /** Posizione dei comandi spostati dall'utente. */
  posti: Partial<Record<string, Posto>>;
}

export const PREDEFINITE: Impostazioni = {
  modalita: 'assistita',
  avvioRapido: true,
  vento: 'leggero',
  mare: 'mosso',
  carburante: true,
  hud: 'completo',
  sensibilita: 1,
  grandezza: 1,
  opacita: 1,
  invertiAvanti: false,
  invertiSali: false,
  mancino: false,
  suoni: true,
  sempre: true,
  volumi: { generale: 1, elicottero: 1, ambiente: 1, avvisi: 1 },
  riquadro: true,
  posti: {},
};

const CHIAVE = 'elicotteri.impostazioni';

/** Legge le impostazioni salvate; ciò che manca o non è valido torna al valore normale. */
export function leggiImpostazioni(testo: string | null): Impostazioni {
  const esce: Impostazioni = { ...PREDEFINITE, volumi: { ...PREDEFINITE.volumi }, posti: {} };
  let salvate: unknown;
  try {
    salvate = JSON.parse(testo ?? '{}');
  } catch {
    return esce;
  }
  if (typeof salvate !== 'object' || salvate === null) return esce;
  const s = salvate as Record<string, unknown>;
  const scelte: Partial<Record<keyof Impostazioni, readonly string[]>> = {
    modalita: ['assistita', 'realistica'],
    vento: ['calmo', 'leggero', 'forte'],
    mare: ['calmo', 'mosso', 'agitato', 'tempesta'],
    hud: ['completo', 'minimo', 'spento'],
  };
  for (const chiave of Object.keys(PREDEFINITE) as (keyof Impostazioni)[]) {
    const v = s[chiave];
    if (chiave === 'volumi') {
      for (const nome of VOLUMI) {
        const quanto = (v as Partial<Record<Volume, unknown>> | null | undefined)?.[nome];
        if (typeof quanto === 'number' && quanto >= 0 && quanto <= 1) esce.volumi[nome] = quanto;
      }
    } else if (chiave === 'posti') {
      if (typeof v !== 'object' || v === null) continue;
      for (const [nome, p] of Object.entries(v as Record<string, Posto | undefined>)) {
        if (p && Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) esce.posti[nome] = { x: p.x, y: p.y };
      }
    } else if (scelte[chiave]) {
      if (typeof v === 'string' && scelte[chiave].includes(v)) (esce as unknown as Record<string, unknown>)[chiave] = v;
    } else if (typeof v === typeof PREDEFINITE[chiave]) {
      if (typeof v === 'number' && !(v >= 0.3 && v <= 2)) continue;
      (esce as unknown as Record<string, unknown>)[chiave] = v;
    }
  }
  return esce;
}

/** Impostazioni di questo iPad. Se Safari non permette di salvare, valgono solo per la partita. */
export function caricaImpostazioni(): Impostazioni {
  try {
    return leggiImpostazioni(localStorage.getItem(CHIAVE));
  } catch {
    return leggiImpostazioni(null);
  }
}

export function salvaImpostazioni(i: Impostazioni): void {
  try {
    localStorage.setItem(CHIAVE, JSON.stringify(i));
  } catch {
    // navigazione privata o memoria piena: si continua senza salvare
  }
}
