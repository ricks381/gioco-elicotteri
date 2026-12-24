import { Quaternion, Vector3 } from 'three/webgpu';
import { CONFIG } from '../config';
import { BASE, LUOGHI } from '../world/luoghi';
import { ID_CARICHI, type IdCarico } from './dati';

/** Dove sta un oggetto e come è girato. */
export interface Posto {
  posizione: Vector3;
  rotazione: Quaternion;
}

/** Cambia nome quando cambia la mappa: i posti salvati su quella vecchia non valgono più. */
const CHIAVE = 'elicotteri.carichi.2';

/** Il posto di partenza, sul lato est del piazzale. */
export function postoIniziale(id: IdCarico): Posto {
  const [x, z, prua] = CONFIG.carichi.posti[id];
  return { posizione: new Vector3(BASE.x + x, BASE.y + CONFIG.piazzale.sporge, BASE.z + z), rotazione: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (-prua * Math.PI) / 180) };
}

/** Legge i posti salvati: sette numeri per oggetto. Quelli che mancano o non hanno senso tornano al posto di partenza. */
export function leggiPosti(testo: string | null): Map<IdCarico, Posto> {
  let salvati: Record<string, unknown> = {};
  try {
    const v: unknown = JSON.parse(testo ?? '{}');
    if (typeof v === 'object' && v !== null) salvati = v as Record<string, unknown>;
  } catch {
    // testo rovinato: si riparte dai posti iniziali
  }
  const mezzo = LUOGHI.lato / 2;
  return new Map(ID_CARICHI.map((id) => {
    const n = salvati[id];
    if (!Array.isArray(n) || n.length !== 7 || !n.every((x) => typeof x === 'number' && Number.isFinite(x))) return [id, postoIniziale(id)];
    const [x, y, z, a, b, c, d] = n as [number, number, number, number, number, number, number];
    const q = new Quaternion(a, b, c, d);
    if (Math.abs(x) > mezzo || Math.abs(z) > mezzo || Math.abs(y) > 2000 || q.length() < 0.9 || q.length() > 1.1) return [id, postoIniziale(id)];
    return [id, { posizione: new Vector3(x, y, z), rotazione: q.normalize() }];
  }));
}

export function scriviPosti(posti: ReadonlyMap<IdCarico, Posto>): string {
  const tondo = (x: number) => Math.round(x * 1e4) / 1e4;
  return JSON.stringify(Object.fromEntries([...posti].map(([id, p]) => [id, [...p.posizione.toArray(), ...p.rotazione.toArray()].map(tondo)])));
}

export function caricaPosti(): Map<IdCarico, Posto> {
  try {
    return leggiPosti(localStorage.getItem(CHIAVE));
  } catch {
    return leggiPosti(null);
  }
}

export function salvaPosti(posti: ReadonlyMap<IdCarico, Posto>): void {
  try {
    localStorage.setItem(CHIAVE, scriviPosti(posti));
  } catch {
    // navigazione privata o memoria piena: gli oggetti restano dove sono solo per questa partita
  }
}
