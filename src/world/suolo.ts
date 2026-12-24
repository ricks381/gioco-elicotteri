import { LUOGHI } from './luoghi';
import type { Rilievo } from './rilievo';

/** Gli strati di terreno, nell'ordine in cui stanno nei file `public/mondo/terreno-*.ktx2` (vedi `tools/mondo/superfici.mjs`). */
export const MATERIALI = ['sabbia', 'erba', 'secca', 'roccia', 'ghiaia', 'fango', 'neve', 'terra', 'asfalto', 'sottobosco'] as const;
export type Materiale = (typeof MATERIALI)[number] | 'cemento';

/** Le mappe del terreno come arrivano da `tools/mondo/genera.py`: un valore per ogni nodo della griglia. */
export interface MappeSuolo {
  /** Nodi per lato. */
  n: number;
  /** Sabbia, roccia, ghiaia, fango. */
  duri: Uint8Array;
  /** Neve, terra, bosco, ombra degli alberi, un nodo ogni due. */
  verdi: Uint8Array;
  /** Nodi per lato di `verdi`. */
  mezzi: number;
  /** Distanza dalla strada più vicina (32 metri = 255), confine dei campi. */
  vie: Uint8Array;
  /** Quale coltura; il bit più basso dice se la strada più vicina è sterrata. */
  colture: Uint8Array;
}

/** Di che cosa è fatto il terreno in ogni punto: lo leggono polvere, carichi e atterraggi. */
export class Suolo {
  constructor(private readonly rilievo: Rilievo, readonly mappe: MappeSuolo) {}

  private nodo(x: number, z: number): number {
    const { lato, passo } = this.rilievo;
    const { n } = this.mappe;
    const c = Math.min(n - 1, Math.max(0, Math.round((x + lato / 2) / passo)));
    const r = Math.min(n - 1, Math.max(0, Math.round((z + lato / 2) / passo)));
    return r * n + c;
  }

  /** Metri dal centro della strada più vicina, fino a 32. */
  strada(x: number, z: number): number {
    return this.mappe.vie[this.nodo(x, z) * 2]! / 8;
  }

  /** Cosa è coltivato qui, con le stesse soglie del disegno in `terreno.ts`. */
  campo(x: number, z: number): 'grano' | 'arato' | 'medica' | null {
    const k = this.nodo(x, z);
    if (this.mappe.vie[k * 2 + 1]! / 255 < 0.27) return null;
    const t = Math.floor(this.mappe.colture[k]! / 16) / 15;
    return t < 0.31 ? 'medica' : t < 0.65 ? 'grano' : 'arato';
  }

  /** Prato tagliato: attorno a piste, piazzole e case. */
  curato(x: number, z: number): boolean {
    const { aeroporto: a, faro, paese, rifugio } = LUOGHI;
    return (x > a.x0 - 40 && x < a.x1 + 40 && z > a.z0 - 40 && z < a.z1 + 40) || Math.hypot(x - faro.x, z - faro.z) < 45 || Math.hypot(x - paese.campo.x, z - paese.campo.z) < 70 || Math.hypot(x - rifugio.x, z - rifugio.z) < 26;
  }

  /** Sotto gli alberi: foglie e aghi secchi invece dell'erba. */
  bosco(x: number, z: number): boolean {
    const k = this.nodo(x, z);
    const { verdi, n, mezzi } = this.mappe;
    return verdi[(Math.min(mezzi - 1, Math.round(Math.floor(k / n) / 2)) * mezzi + Math.min(mezzi - 1, Math.round((k % n) / 2))) * 4 + 2]! > 110;
  }

  materiale(x: number, z: number): Materiale {
    const k = this.nodo(x, z);
    const { duri, verdi, vie, colture, n, mezzi } = this.mappe;
    if (vie[k * 2]! < 30) return colture[k]! & 1 ? 'terra' : 'asfalto';
    const m = (Math.min(mezzi - 1, Math.round(Math.floor(k / n) / 2)) * mezzi + Math.min(mezzi - 1, Math.round((k % n) / 2))) * 4;
    const pesi: [Materiale, number][] = [['sabbia', duri[k * 4]!], ['roccia', duri[k * 4 + 1]!], ['ghiaia', duri[k * 4 + 2]!], ['fango', duri[k * 4 + 3]!], ['neve', verdi[m]!], ['terra', verdi[m + 1]!]];
    const [chi, quanto] = pesi.reduce((a, b) => (b[1] > a[1] ? b : a));
    return quanto > 110 ? chi : 'erba';
  }
}
