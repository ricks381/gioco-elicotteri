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

function scrivi(tutti: Archivio): void {
  try {
    localStorage.setItem(CHIAVE, JSON.stringify(tutti));
    // si chiede a Safari di non buttare via i dati quando fa pulizia: può dire di no
    void globalThis.navigator?.storage?.persist?.().catch(() => false);
  } catch {
    // memoria piena o navigazione privata
  }
}

/** Aggiunge i risultati di un salvataggio: di ogni missione restano le stelle e il tempo migliori. */
export function unisci(altri: Archivio): void {
  const tutti = risultati();
  for (const [id, r] of Object.entries(altri)) tutti[id] = migliore(tutti[id], r);
  scrivi(tutti);
}

const migliore = (era: Risultato | undefined, r: Risultato): Risultato => ({ stelle: Math.max(r.stelle, era?.stelle ?? 1) as Stelle, tempo: Math.min(r.tempo, era?.tempo ?? Infinity) });

/** Tiene il meglio: stelle e tempo contano ognuno per sé. Dice se è un primato. */
export function segna(id: string, stelle: Stelle, tempo: number): { stelle: boolean; tempo: boolean } {
  const tutti = risultati();
  const era = tutti[id];
  tutti[id] = migliore(era, { stelle, tempo });
  scrivi(tutti);
  return { stelle: !!era && stelle > era.stelle, tempo: !!era && tempo < era.tempo };
}
