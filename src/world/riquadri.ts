import * as THREE from 'three/webgpu';
import { limita } from '../physics/numeri';

export interface Opzioni {
  /** Lato della zona, centrata nell'origine, in metri. */
  lato: number;
  /** Celle per lato di ogni riquadro. */
  foglia: number;
  /** Lato della cella più piccola, in metri. */
  passo: number;
  livelli: number;
  /** Fino a che distanza si usano i riquadri più piccoli; raddoppia a ogni livello. */
  dettaglio: number;
  massimo: number;
  /** I riquadri più vicini di così si tengono anche fuori dallo schermo. */
  sempre: number;
  /** Quota minima e massima di un riquadro in `min.y` e `max.y`. Falso = lì non c'è nulla da disegnare. */
  quote: (livello: number, r: number, c: number, scatola: THREE.Box3) => boolean;
}

/**
 * Sceglie i riquadri con cui coprire una superficie enorme: piccoli vicino alla telecamera, sempre più grandi lontano.
 * Ogni riquadro è una copia della stessa griglia, con posizione, passo e distanza a cui finisce il suo livello in `posto`.
 */
export class Riquadri {
  readonly posti: THREE.InstancedBufferAttribute;
  readonly geometria = new THREE.InstancedBufferGeometry();
  quanti = 0;
  /** Che cosa vedono la telecamera grande e, se c'è, la vista dal gancio. */
  private readonly viste = [new THREE.Frustum(), new THREE.Frustum()] as const;
  private quanteViste = 1;
  private readonly matrice = new THREE.Matrix4();
  private readonly scatola = new THREE.Box3();

  constructor(private readonly o: Opzioni) {
    const n = o.foglia + 1;
    const pos = new Float32Array(n * n * 3);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) pos.set([c, 0, r], (r * n + c) * 3);
    const indici: number[] = [];
    for (let r = 0; r < o.foglia; r++) {
      for (let c = 0; c < o.foglia; c++) {
        const a = r * n + c;
        // la diagonale è la stessa usata da Rilievo.altezza
        indici.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
      }
    }
    this.posti = new THREE.InstancedBufferAttribute(new Float32Array(o.massimo * 4), 4);
    this.geometria.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.geometria.setIndex(indici);
    this.geometria.setAttribute('posto', this.posti);
    this.geometria.instanceCount = 0;
  }

  /** `giu` = la vista dal gancio: dall'alto guarda un suolo che alla telecamera grande resta fuori dallo schermo. */
  aggiorna(camera: THREE.PerspectiveCamera, giu: THREE.PerspectiveCamera | null = null): void {
    this.quanteViste = giu ? 2 : 1;
    [camera, giu].forEach((c, i) => c && this.viste[i as 0 | 1].setFromProjectionMatrix(this.matrice.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, c.reversedDepth));
    this.quanti = 0;
    const { lato, foglia, passo, livelli } = this.o;
    const quanti = Math.round(lato / (foglia * passo * 2 ** (livelli - 1)));
    for (let r = 0; r < quanti; r++) for (let c = 0; c < quanti; c++) this.visita(camera.position, livelli - 1, r, c, false);
    this.geometria.instanceCount = this.quanti;
    this.posti.clearUpdateRanges();
    this.posti.addUpdateRange(0, this.quanti * 4);
    this.posti.needsUpdate = true;
  }

  private visita(occhio: THREE.Vector3, livello: number, r: number, c: number, tutto: boolean): void {
    const { lato, foglia, passo, livelli, dettaglio, massimo, sempre } = this.o;
    const l = foglia * passo * 2 ** livello;
    const b = this.scatola;
    if (!this.o.quote(livello, r, c, b)) return;
    b.min.x = c * l - lato / 2;
    b.min.z = r * l - lato / 2;
    b.max.x = b.min.x + l;
    b.max.z = b.min.z + l;
    const d = b.distanceToPoint(occhio);
    let dentro = tutto;
    if (!dentro) {
      if (d > sempre && !this.siVede(b)) return;
      dentro = d > sempre && this.contiene(b);
    }
    if (livello > 0 && d < dettaglio * 2 ** (livello - 1)) {
      for (let i = 0; i < 4; i++) this.visita(occhio, livello - 1, r * 2 + (i >> 1), c * 2 + (i & 1), dentro);
      return;
    }
    if (this.quanti >= massimo) return;
    this.posti.setXYZW(this.quanti++, c * l - lato / 2, r * l - lato / 2, passo * 2 ** livello, livello === livelli - 1 ? 1e9 : dettaglio * 2 ** livello);
  }

  private siVede(b: THREE.Box3): boolean {
    return this.viste[0].intersectsBox(b) || (this.quanteViste > 1 && this.viste[1].intersectsBox(b));
  }

  /** La scatola sta tutta dentro lo schermo? Allora non serve controllare i pezzi più piccoli. */
  private contiene(b: THREE.Box3): boolean {
    return this.viste[0].planes.every((p) => p.normal.x * (p.normal.x > 0 ? b.min.x : b.max.x) + p.normal.y * (p.normal.y > 0 ? b.min.y : b.max.y) + p.normal.z * (p.normal.z > 0 ? b.min.z : b.max.z) + p.constant >= 0);
  }
}

/** Da `n` × `n` valori a uno solo, dimezzando ogni volta il lato e tenendo il minore dei quattro. */
export function piramideMinimi(base: Float32Array, n: number): Float32Array[] {
  const tutti = [base];
  for (let m = n / 2; m >= 1; m /= 2) {
    const sotto = tutti.at(-1)!;
    const q = new Float32Array(m * m);
    for (let r = 0; r < m; r++) {
      for (let c = 0; c < m; c++) {
        const k = r * 2 * m * 2 + c * 2;
        q[r * m + c] = Math.min(sotto[k]!, sotto[k + 1]!, sotto[k + m * 2]!, sotto[k + m * 2 + 1]!);
      }
    }
    tutti.push(q);
  }
  return tutti;
}

/** Profondità in un byte, precisa vicino a riva (3 cm) e grossolana al largo. Negativa sulla terraferma, fino a 2 metri. */
export const comprimi = (fondo: number): number => Math.round(fondo >= 0 ? 64 + (191 * fondo) / (fondo + 6) : 64 + limita(fondo, -2, 0) * 32);
