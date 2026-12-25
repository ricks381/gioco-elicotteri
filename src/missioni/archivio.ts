import { trovaMissione } from './dati';
import type { Stelle } from './voto';

/** Il risultato migliore di una missione. Per una lezione conta solo che ci sia. */
export interface Risultato {
  stelle: Stelle;
  /** Tempo migliore, in secondi. */
  tempo: number;
}
export type Archivio = Record<string, Risultato>;

const CHIAVE = 'elicotteri.missioni';

/** Legge i risultati salvati. Ciò che non ha senso si dimentica, il resto resta. */
export function leggiArchivio(testo: string | null): Archivio {
  const esce: Archivio = {};
  try {
    const v: unknown = JSON.parse(testo ?? '{}');
    if (typeof v !== 'object' || v === null) return esce;
    for (const [id, r] of Object.entries(v as Record<string, Partial<Risultato> | null>)) {
      if (!trovaMissione(id) || !r || ![1, 2, 3].includes(r.stelle!) || typeof r.tempo !== 'number' || !(r.tempo > 0)) continue;
      esce[id] = { stelle: r.stelle!, tempo: r.tempo };
    }
  } catch {
    // salvataggio rovinato: si ricomincia da zero stelle
  }
  return esce;
}

let memoria: Archivio | null = null;

export function risultati(): Archivio {
  if (!memoria) {
    let testo: string | null = null;
    try {
      testo = localStorage.getItem(CHIAVE);
    } catch {
      // navigazione privata: le stelle valgono solo per questa partita
    }
    memoria = leggiArchivio(testo);
  }
  return memoria;
}

/** Tiene il meglio: stelle e tempo contano ognuno per sé. Dice se è un primato. */
export function segna(id: string, stelle: Stelle, tempo: number): { stelle: boolean; tempo: boolean } {
  const tutti = risultati();
  const era = tutti[id];
  tutti[id] = { stelle: Math.max(stelle, era?.stelle ?? 1) as Stelle, tempo: Math.min(tempo, era?.tempo ?? Infinity) };
  try {
    localStorage.setItem(CHIAVE, JSON.stringify(tutti));
  } catch {
    // memoria piena o navigazione privata
  }
  return { stelle: !!era && stelle > era.stelle, tempo: !!era && tempo < era.tempo };
}
