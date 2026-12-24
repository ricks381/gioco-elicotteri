import { Quaternion, Vector3 } from 'three/webgpu';
import { CONFIG } from '../config';
import { BASE, LUOGHI } from '../world/luoghi';
import type { Rilievo } from '../world/rilievo';
import type { IdCarico } from './dati';

/** Dove sta un oggetto e come è girato. */
export interface Posto {
  posizione: Vector3;
  rotazione: Quaternion;
}

/** Cambia nome quando cambia la mappa: i posti salvati su quella vecchia non valgono più. */
const CHIAVE = 'elicotteri.carichi.2';

/** Un oggetto della mappa: di alcuni tipi ce n'è più d'uno, sparsi nei vari luoghi. */
export interface Oggetto {
  /** Nome unico. Per quelli del piazzale è lo stesso del tipo. */
  id: string;
  cosa: IdCarico;
  x: number;
  z: number;
  /** Prua in gradi. */
  prua: number;
  /** Sta sul piazzale di casa. */
  casa: boolean;
}

export const OGGETTI: readonly Oggetto[] = [
  ...Object.entries(CONFIG.carichi.posti).map(([id, [x, z, prua]]): Oggetto => ({ id, cosa: id as IdCarico, x: BASE.x + x!, z: BASE.z + z!, prua: prua!, casa: true })),
  ...Object.entries(CONFIG.carichi.sparsi).map(([id, [cosa, x, z, prua]]): Oggetto => ({ id, cosa: cosa as IdCarico, x: x as number, z: z as number, prua: prua as number, casa: false })),
];

/** Il posto di partenza. Sui pendii l'oggetto segue la terra; la quota giusta su moli e strade la trova la fisica. */
export function postoIniziale(o: Oggetto, rilievo?: Rilievo): Posto {
  const rotazione = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (-o.prua * Math.PI) / 180);
  if (o.casa || !rilievo) return { posizione: new Vector3(o.x, BASE.y + CONFIG.piazzale.sporge, o.z), rotazione };
  const su = new Vector3(...rilievo.normale(o.x, o.z, 3));
  return { posizione: new Vector3(o.x, rilievo.altezza(o.x, o.z), o.z), rotazione: rotazione.premultiply(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), su)) };
}

/** Legge i posti salvati: sette numeri per oggetto. Quelli che mancano o non hanno senso tornano al posto di partenza (`null`). */
export function leggiPosti(testo: string | null): Map<string, Posto | null> {
  let salvati: Record<string, unknown> = {};
  try {
    const v: unknown = JSON.parse(testo ?? '{}');
    if (typeof v === 'object' && v !== null) salvati = v as Record<string, unknown>;
  } catch {
    // testo rovinato: si riparte dai posti iniziali
  }
  const mezzo = LUOGHI.lato / 2;
  return new Map(OGGETTI.map(({ id }): [string, Posto | null] => {
    const n = salvati[id];
    if (!Array.isArray(n) || n.length !== 7 || !n.every((x) => typeof x === 'number' && Number.isFinite(x))) return [id, null];
    const [x, y, z, a, b, c, d] = n as [number, number, number, number, number, number, number];
    const q = new Quaternion(a, b, c, d);
    if (Math.abs(x) > mezzo || Math.abs(z) > mezzo || Math.abs(y) > 2000 || q.length() < 0.9 || q.length() > 1.1) return [id, null];
    return [id, { posizione: new Vector3(x, y, z), rotazione: q.normalize() }];
  }));
}

export function scriviPosti(posti: ReadonlyMap<string, Posto>): string {
  const tondo = (x: number) => Math.round(x * 1e4) / 1e4;
  return JSON.stringify(Object.fromEntries([...posti].map(([id, p]) => [id, [...p.posizione.toArray(), ...p.rotazione.toArray()].map(tondo)])));
}

export function caricaPosti(): Map<string, Posto | null> {
  try {
    return leggiPosti(localStorage.getItem(CHIAVE));
  } catch {
    return leggiPosti(null);
  }
}

export function salvaPosti(posti: ReadonlyMap<string, Posto>): void {
  try {
    localStorage.setItem(CHIAVE, scriviPosti(posti));
  } catch {
    // navigazione privata o memoria piena: gli oggetti restano dove sono solo per questa partita
  }
}
