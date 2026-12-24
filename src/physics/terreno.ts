import { CONFIG } from '../config';

export interface Rotta {
  x: number;
  z: number;
  /** Quota delle ruote e altezza dalla superficie. */
  quota: number;
  altezza: number;
  vx: number;
  vy: number;
  vz: number;
}

/**
 * Pericolo terreno, come lo cercano gli aerei veri: `giu` = stai scendendo troppo in fretta per l'altezza che hai,
 * `davanti` = andando avanti così, tra pochi secondi il terreno è più alto di te.
 */
export function terrenoVicino(r: Rotta, altezza: (x: number, z: number) => number): 'giu' | 'davanti' | null {
  const c = CONFIG.terrenoVicino;
  if (r.altezza < 3) return null;
  if (-r.vy > c.discesa && r.altezza / -r.vy < c.scendendo) return 'giu';
  if (Math.hypot(r.vx, r.vz) < c.velocita) return null;
  for (let t = 1; t <= c.avanti; t += 0.5) {
    // il mare è piatto: sotto lo zero conta la superficie
    if (Math.max(0, altezza(r.x + r.vx * t, r.z + r.vz * t)) > r.quota + r.vy * t - c.margine) {
      // sul piano ci si vola bassi apposta: è un pericolo solo se il terreno sale, o se si sta scendendo
      const sale = Math.max(0, altezza(r.x + r.vx * t, r.z + r.vz * t)) - Math.max(0, altezza(r.x, r.z));
      if (sale > 6 || (-r.vy > 2 && r.altezza > 8)) return 'davanti';
    }
  }
  return null;
}
