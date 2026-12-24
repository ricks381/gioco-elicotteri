import { CONFIG } from '../config';
import type { MappaGuidata } from './lettore';
import { CLASSICO, SIMULATORE, mappaValida, scambiate, type Lato, type Mappa, type Schema } from './schemi';

export type NomeSchema = 'classico' | 'simulatore' | 'personale';

/** Scelte del controller, salvate su questo iPad. */
export interface ScelteController {
  schema: NomeSchema;
  /** Tasti cambiati dall'utente e schema da cui è partito. */
  personale: { base: 'classico' | 'simulatore'; tasti: Mappa } | null;
  /** Sensibilità: 1 = normale. */
  volo: number;
  rotazione: number;
  telecamera: number;
  mortaLevette: number;
  mortaGrilletti: number;
  invertiInclina: boolean;
  invertiSali: boolean;
  invertiGuardaSu: boolean;
  invertiGuardaLati: boolean;
  scambiaLevette: boolean;
  /** Durata del "tieni premuto": 1 = normale. */
  tieni: number;
}

export const SCELTE_INIZIALI: ScelteController = {
  schema: 'classico',
  personale: null,
  volo: 1,
  rotazione: 1,
  telecamera: 1,
  mortaLevette: CONFIG.controller.mortaLevette,
  mortaGrilletti: CONFIG.controller.mortaGrilletti,
  invertiInclina: false,
  invertiSali: false,
  invertiGuardaSu: false,
  invertiGuardaLati: false,
  scambiaLevette: false,
  tieni: 1,
};

/** Limiti dei cursori: [minimo, massimo]. */
export const LIMITI = { volo: [0.5, 1.5], rotazione: [0.5, 1.5], telecamera: [0.4, 2], mortaLevette: [0.05, 0.3], mortaGrilletti: [0.01, 0.2], tieni: [0.6, 1.6] } as const;

const CHIAVE = 'elicotteri.controller';
const CHIAVE_GUIDATE = 'elicotteri.controller.guidate';
const BASI = { classico: CLASSICO, simulatore: SIMULATORE } as const;

/** Rilegge le scelte salvate: ciò che manca o non è valido torna al valore iniziale. */
export function leggiScelte(testo: string | null): ScelteController {
  const esce: ScelteController = { ...SCELTE_INIZIALI };
  let s: Record<string, unknown>;
  try {
    const letto: unknown = JSON.parse(testo ?? '{}');
    if (typeof letto !== 'object' || letto === null) return esce;
    s = letto as Record<string, unknown>;
  } catch {
    return esce;
  }
  for (const [k, [min, max]] of Object.entries(LIMITI) as [keyof typeof LIMITI, readonly [number, number]][]) {
    const v = s[k];
    if (typeof v === 'number' && v >= min && v <= max) esce[k] = v;
  }
  for (const k of ['invertiInclina', 'invertiSali', 'invertiGuardaSu', 'invertiGuardaLati', 'scambiaLevette'] as const) if (typeof s[k] === 'boolean') esce[k] = s[k];
  const p = s.personale as { base?: string; tasti?: unknown } | null | undefined;
  if (p && (p.base === 'classico' || p.base === 'simulatore') && mappaValida(p.tasti, BASI[p.base].tasti)) esce.personale = { base: p.base, tasti: p.tasti };
  if (s.schema === 'simulatore' || (s.schema === 'personale' && esce.personale)) esce.schema = s.schema;
  return esce;
}

const leggi = (chiave: string): string | null => {
  try {
    return localStorage.getItem(chiave);
  } catch {
    return null;
  }
};
const scrivi = (chiave: string, valore: unknown): void => {
  try {
    localStorage.setItem(chiave, JSON.stringify(valore));
  } catch {
    // navigazione privata o memoria piena: vale per questa partita
  }
};

export const caricaScelte = (): ScelteController => leggiScelte(leggi(CHIAVE));
export const salvaScelte = (s: ScelteController): void => scrivi(CHIAVE, s);

export function caricaGuidate(): Record<string, MappaGuidata> {
  try {
    const x: unknown = JSON.parse(leggi(CHIAVE_GUIDATE) ?? '{}');
    return typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Record<string, MappaGuidata>) : {};
  } catch {
    return {};
  }
}
export const salvaGuidate = (g: Record<string, MappaGuidata>): void => scrivi(CHIAVE_GUIDATE, g);

/** Schema di volo scelto, prima dello scambio delle levette. */
export function schemaScelto(s: ScelteController): Schema {
  if (s.schema === 'personale' && s.personale) return { levette: BASI[s.personale.base].levette, tasti: s.personale.tasti };
  return s.schema === 'simulatore' ? SIMULATORE : CLASSICO;
}

/** Schema di volo che vale davvero sotto le dita, con le levette eventualmente scambiate. */
export const schemaVolo = (s: ScelteController): Schema => (s.scambiaLevette ? scambiate(schemaScelto(s)) : schemaScelto(s));

export const latoOpposto = (l: Lato): Lato => (l === 'sinistra' ? 'destra' : 'sinistra');
