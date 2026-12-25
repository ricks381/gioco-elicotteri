import type { CONFIG } from '../config';
import type { IdElicottero } from '../vehicles/dati';
import type { IdMeteo } from '../world/meteo';

/** Punto della mappa, in metri. */
export interface Dove {
  x: number;
  z: number;
}

/** Ciò che si chiede al pilota in un passo. */
export type Verbo = 'sali' | 'raggiungi' | 'cerca' | 'hovering' | 'fermo' | 'gira' | 'aggancia' | 'consegna' | 'recupera' | 'atterra';

/** Vento tutto suo: m/s, gradi da cui soffia, raffiche in più. */
export interface Vento {
  forza: number;
  da: number;
  raffiche: number;
}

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
  /** `sali`: metri da raggiungere. `raggiungi`, `cerca` e `fermo`: altezza massima. */
  altezza?: number;
  /** Quanto bisogna resistere in `fermo`. */
  secondi?: number;
  /** Nome dell'oggetto da cercare, agganciare o consegnare: un `id` di `oggetti`, o `seahawk` se c'è `trasporta`. */
  cosa?: string;
  /** Ciò che succede quando questo passo comincia: il tempo cambia un po' alla volta, qualcuno parla alla radio. */
  succede?: { meteo?: IdMeteo; vento?: Vento; radio?: string };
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
  /** Si può scegliere anche l'altro elicottero, nell'introduzione. */
  scelta?: true;
  /** Dove si comincia. Con un'altezza si parte già in volo. */
  parte: Dove & { prua: number; altezza?: number };
  /** Da 0 a 24. */
  ora: number;
  meteo: IdMeteo;
  /** Minuti di sole che passano a ogni secondo di volo. Senza, il sole sta fermo. */
  scorre?: number;
  /** Senza, è calmo. */
  vento?: Vento;
  mare?: keyof typeof CONFIG.mare.scelte;
  /** Oggetti della mappa da mettere altrove (gli `id` di `loads/posti.ts`). Gli altri stanno ai loro posti di partenza. */
  oggetti?: readonly (Dove & { id: string; prua: number })[];
  /** Il Seahawk ripiegato, da portare via appeso al Chinook: dove aspetta. Nei passi si chiama `seahawk`. */
  trasporta?: Dove & { prua: number };
  /** Persone in acqua da recuperare. */
  naufraghi?: readonly Dove[];
  /** Persone a terra che guardano e salutano: al massimo tre. */
  persone?: readonly Dove[];
  /** Chi parla alla radio, e che cosa dice appena si comincia e alla fine. */
  radio?: { chi: string; inizio: string; fine: string };
  passi: readonly Passo[];
  /** Secondi entro cui si prendono tre stelle, e due, per il tempo. */
  tempi: readonly [number, number];
}
