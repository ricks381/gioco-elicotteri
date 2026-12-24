import type { CONFIG } from '../config';
import type { IdElicottero } from '../vehicles/dati';
import type { IdMeteo } from '../world/meteo';

/** Punto della mappa, in metri. */
export interface Dove {
  x: number;
  z: number;
}

/** Ciò che si chiede al pilota in un passo. */
export type Verbo = 'sali' | 'raggiungi' | 'hovering' | 'fermo' | 'gira' | 'aggancia' | 'consegna' | 'recupera' | 'atterra';

/**
 * Un passo di una missione. Servono solo `fa` e `frase`; il resto ha valori normali (`CONFIG.missioni`).
 * Appena un passo è fatto si salva il punto di controllo: da lì si riparte dopo un incidente.
 */
export interface Passo {
  fa: Verbo;
  /** L'obiettivo in poche parole, come si legge in volo. */
  frase: string;
  /** Un consiglio al posto di quello normale. Vale la scrittura di `componi`: `{azione|con le dita|col controller}`. */
  aiuto?: string;
  /** Dove. Senza, il passo vale ovunque. */
  dove?: Dove;
  /** Raggio del cerchio, in metri. */
  raggio?: number;
  /** `sali`: metri da raggiungere. `raggiungi` e `fermo`: altezza massima. */
  altezza?: number;
  /** Quanto bisogna resistere in `fermo`. */
  secondi?: number;
  /** Nome dell'oggetto da agganciare o consegnare (gli `id` di `oggetti`). */
  cosa?: string;
}

export interface Missione {
  /** Nome unico: ritrova le stelle salvate. Non cambiarlo mai. */
  id: string;
  /** Una lezione non dà stelle. */
  lezione?: true;
  titolo: string;
  /** Cosa si impara, o che cos'ha di particolare, in poche parole. */
  sunto: string;
  /** L'introduzione: due righe. */
  intro: readonly [string, string];
  elicottero: IdElicottero;
  /** Dove si comincia. Con un'altezza si parte già in volo. */
  parte: Dove & { prua: number; altezza?: number };
  /** Da 0 a 24. */
  ora: number;
  meteo: IdMeteo;
  /** Vento tutto suo: m/s, gradi da cui soffia, raffiche in più. Senza, è calmo. */
  vento?: { forza: number; da: number; raffiche: number };
  mare?: keyof typeof CONFIG.mare.scelte;
  /** Oggetti della mappa da mettere altrove (gli `id` di `loads/posti.ts`). Gli altri stanno ai loro posti di partenza. */
  oggetti?: readonly (Dove & { id: string; prua: number })[];
  /** Persone in acqua da recuperare. */
  naufraghi?: readonly Dove[];
  passi: readonly Passo[];
  /** Secondi entro cui si prendono tre stelle, e due, per il tempo. */
  tempi: readonly [number, number];
}
