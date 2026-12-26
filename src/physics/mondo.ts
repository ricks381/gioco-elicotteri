import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three/webgpu';
import { CONFIG } from '../config';
import type { Rilievo } from '../world/rilievo';
import type { Agganciabile } from './carico';

/** Ostacolo fermo: scatola o cilindro, con la posizione del centro. */
export type Ostacolo =
  | { forma: 'scatola'; x: number; y: number; z: number; mezzi: [number, number, number]; giro?: number; storto?: [number, number, number, number] }
  | { forma: 'cilindro'; x: number; y: number; z: number; raggio: number; mezzaAltezza: number };

export interface Appoggio {
  /** Quota della superficie. */
  quota: number;
  normale: Vector3;
  /** È la superficie dell'acqua, non qualcosa di solido. */
  acqua?: boolean;
}

const GIU = { x: 0, y: -1, z: 0 };
/** Gruppi di Rapier: il terreno sta da solo, così i raggi verso il basso cercano solo ciò che vi sta sopra. */
const TERRENO = 0x0001_ffff;
const OGGETTI = 0x0002_ffff;
/** Oggetti sollevabili, e quello che in questo momento pende da un elicottero: i raggi verso il basso non lo devono vedere. */
export const SOLLEVABILI = 0x0004_ffff;
export const APPESI = 0x0008_ffff;
/** Le persone poggiano su terreno, tetti e piazzole, ma l'elicottero non le urta mai. */
export const PERSONE = 0x0010_0003;
export const SCAFI = 0xffff_ffef;
/** Un elicottero appeso all'altro: come gli altri carichi appesi, non conta come suolo per chi lo porta. */
export const SCAFI_APPESI = 0x0008_ffef;
const SOLO_OGGETTI = 0xffff_0006;
const SOLO_FISSI = 0xffff_0002;

/** Mondo fisico di Rapier con il terreno e gli ostacoli fermi. */
export class MondoFisico {
  readonly rapier: RAPIER.World;
  /** Oggetti a cui ci si può agganciare. */
  readonly carichi = new Set<Agganciabile>();
  /** Quota dell'acqua in un punto, dove ce n'è. */
  acqua: ((x: number, z: number) => number | null) | null = null;

  /** `base` = centro del piazzale di casa: i posti di partenza si contano da lì. */
  private constructor(readonly rilievo: Rilievo, readonly base: { x: number; z: number }) {
    this.rapier = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    this.rapier.timestep = 1 / CONFIG.fisica.passiAlSecondo;
    const n = rilievo.celle + 1;
    // Rapier vuole le altezze colonna per colonna, con le righe lungo Z
    const colonne = new Float32Array(n * n);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) colonne[c * n + r] = rilievo.griglia[r * n + c]!;
    // senza `FIX_INTERNAL_EDGES` ciò che striscia inciampa nelle giunture invisibili tra un triangolo e l'altro
    this.rapier.createCollider(RAPIER.ColliderDesc.heightfield(n - 1, n - 1, colonne, { x: rilievo.lato, y: 1, z: rilievo.lato }, RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES).setFriction(0.7).setCollisionGroups(TERRENO));
  }

  static async crea(rilievo: Rilievo, base = { x: 0, z: 0 }): Promise<MondoFisico> {
    await RAPIER.init();
    return new MondoFisico(rilievo, base);
  }

  aggiungi(o: Ostacolo): RAPIER.Collider {
    const d = o.forma === 'scatola' ? RAPIER.ColliderDesc.cuboid(...o.mezzi) : RAPIER.ColliderDesc.cylinder(o.mezzaAltezza, o.raggio);
    d.setTranslation(o.x, o.y, o.z).setFriction(0.6).setCollisionGroups(OGGETTI);
    if (o.forma === 'scatola' && o.giro) d.setRotation({ x: 0, y: Math.sin(o.giro / 2), z: 0, w: Math.cos(o.giro / 2) });
    if (o.forma === 'scatola' && o.storto) d.setRotation({ x: o.storto[0], y: o.storto[1], z: o.storto[2], w: o.storto[3] });
    return this.rapier.createCollider(d);
  }

  togli(c: RAPIER.Collider): void {
    this.rapier.removeCollider(c, false);
  }

  /** Quota di ciò che si vede dall'alto senza contare gli oggetti: terreno o acqua. */
  superficie(x: number, z: number): number {
    const terra = this.rilievo.altezza(x, z);
    return Math.max(terra, this.acqua?.(x, z) ?? terra);
  }

  /** Superficie sotto un punto, acqua compresa. */
  sotto(x: number, y: number, z: number, escludi?: RAPIER.RigidBody): Appoggio {
    const solido = this.solido(x, y, z, escludi);
    const acqua = this.acqua?.(x, z) ?? null;
    return acqua !== null && acqua > solido.quota ? { quota: acqua, normale: new Vector3(0, 1, 0), acqua: true } : solido;
  }

  /** Dove si posa ciò che si mette in un punto della mappa: piazzale, molo o strada se ce n'è uno appena sopra il terreno, altrimenti terreno o acqua. */
  appoggio(x: number, z: number, escludi?: RAPIER.RigidBody): Appoggio {
    // in fondo a un molo il fondale è profondo: si parte sempre da sopra il pelo dell'acqua
    return this.sotto(x, this.superficie(x, z) + 4, z, escludi);
  }

  /** Superficie solida sotto un punto: terreno, oppure piazzola o tetto se ce n'è uno in mezzo. */
  solido(x: number, y: number, z: number, escludi?: RAPIER.RigidBody): Appoggio {
    const quota = this.rilievo.altezza(x, z);
    const alto = y - quota;
    if (alto > 0 && alto < 400) {
      const t = this.rapier.castRayAndGetNormal(new RAPIER.Ray({ x, y, z }, GIU), alto, false, undefined, SOLO_OGGETTI, undefined, escludi);
      if (t && y - t.timeOfImpact > quota + 0.02 && t.normal.y > 0.3) return { quota: y - t.timeOfImpact, normale: new Vector3(t.normal.x, t.normal.y, t.normal.z) };
    }
    return { quota, normale: new Vector3(...this.rilievo.normale(x, z, 1)) };
  }

  /** Da `da` si vede `a` senza terreno, edifici o elicotteri in mezzo? `largo` = metri liberi attorno alla linea dello sguardo. */
  siVede(da: Vector3, a: Vector3, escludi: RAPIER.RigidBody, largo = 0): boolean {
    const verso = a.clone().sub(da);
    if (this.rapier.castRay(new RAPIER.Ray(da, verso), 1, true, undefined, undefined, undefined, escludi)) return false;
    return largo === 0 || !this.rapier.castShape(da, { x: 0, y: 0, z: 0, w: 1 }, verso, new RAPIER.Ball(largo), 0, 0.7, true, undefined, SOLO_OGGETTI, undefined, escludi);
  }

  /** Quanta strada è libera da edifici andando da `da` verso `a`, da 0 a 1, con una palla di raggio `largo`. Pali e cavi non contano. */
  via(da: Vector3, a: Vector3, largo: number): number {
    const t = this.rapier.castShape(da, { x: 0, y: 0, z: 0, w: 1 }, a.clone().sub(da), new RAPIER.Ball(largo), 0, 1, false, RAPIER.QueryFilterFlags.ONLY_FIXED, SOLO_OGGETTI, undefined, undefined, (c) => {
      // un elicottero parcheggiato è fermo, ma non è un edificio
      if (c.parent()) return false;
      const m = c.halfExtents();
      return m ? Math.max(Math.min(m.x, m.z), Math.min(m.x, m.y), Math.min(m.y, m.z)) > 0.6 : c.radius() > 0.6;
    });
    return t ? t.time_of_impact : 1;
  }

  /**
   * Lo spigolo di un edificio che una linea sta attraversando: dove si incontrano la faccia da cui entra e quella da cui esce.
   * `punto` e `verso` ne danno la retta. Pali, cavi e terreno non contano.
   */
  spigolo(da: Vector3, a: Vector3): { punto: Vector3; verso: Vector3; edificio: RAPIER.Collider } | null {
    const cerca = (p: Vector3, q: Vector3, solo?: RAPIER.Collider) => this.rapier.castRayAndGetNormal(new RAPIER.Ray(p, q.clone().sub(p)), 1, false, RAPIER.QueryFilterFlags.ONLY_FIXED, SOLO_FISSI, undefined, undefined, (c) => {
      if (solo) return c.handle === solo.handle;
      if (c.parent()) return false;
      const m = c.halfExtents();
      return !!m && Math.min(m.x, m.y, m.z) > 0.6;
    });
    const entra = cerca(da, a);
    const esce = entra && cerca(a, da, entra.collider);
    if (!entra || !esce) return null;
    const [n, m] = [entra, esce].map((t) => new Vector3(t.normal.x, t.normal.y, t.normal.z)) as [Vector3, Vector3];
    const verso = n.clone().cross(m);
    // entra ed esce da due facce opposte: non sta girando attorno a uno spigolo
    if (verso.lengthSq() < 0.1) return null;
    verso.normalize();
    // il punto comune ai due piani più vicino a dove la linea entra
    const p = da.clone().lerp(a, entra.timeOfImpact);
    const q = a.clone().lerp(da, esce.timeOfImpact);
    const [h, k, c] = [n.dot(p), m.dot(q), n.dot(m)];
    const s = 1 - c * c;
    const punto = n.clone().multiplyScalar((h - k * c) / s).addScaledVector(m, (k - h * c) / s);
    punto.addScaledVector(verso, verso.dot(p) - verso.dot(punto));
    // appena fuori dal muro, quanto è spessa la corda
    return { punto: punto.addScaledVector(n.add(m).normalize(), 0.04), verso, edificio: entra.collider };
  }

  /** La linea da `da` ad `a` attraversa questo edificio? */
  attraversa(da: Vector3, a: Vector3, edificio: RAPIER.Collider): boolean {
    return edificio.isValid() && edificio.castRay(new RAPIER.Ray(da, a.clone().sub(da)), 1, true) >= 0;
  }

  /** Il disco di un rotore tocca un ostacolo fermo? */
  tocca(centro: Vector3, rotazione: { x: number; y: number; z: number; w: number }, raggio: number, escludi: RAPIER.RigidBody): boolean {
    return this.rapier.intersectionWithShape(centro, rotazione, new RAPIER.Cylinder(0.1, raggio), undefined, undefined, undefined, escludi) !== null;
  }

  /** Distanza dall'ostacolo fisso più vicino (edifici, alberi, piazzole escluse le superfici piatte), entro `raggio` metri. */
  fissoVicino(p: Vector3, raggio: number): boolean {
    const t = this.rapier.projectPoint(p, true, undefined, SOLO_FISSI);
    return !!t && Math.hypot(t.point.x - p.x, t.point.y - p.y, t.point.z - p.z) < raggio && t.point.y - this.rilievo.altezza(t.point.x, t.point.z) > 0.4;
  }

  passo(): void {
    this.rapier.step();
  }

  /** I raggi trovano gli oggetti appena spostati solo dopo un passo: ne fa uno di un milionesimo di secondo, che non muove nulla. */
  aggiorna(): void {
    const dt = this.rapier.timestep;
    this.rapier.timestep = 1e-6;
    this.rapier.step();
    this.rapier.timestep = dt;
  }

  libera(): void {
    this.rapier.free();
  }
}
