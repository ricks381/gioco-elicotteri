import * as THREE from 'three/webgpu';
import type { Ostacolo } from '../physics/mondo';
import type { Masso } from './rocce';
import { STRATI } from './superfici';

export type V3 = readonly [number, number, number];

/** Superfici senza immagine, dopo quelle vere di `STRATI`. L'ordine è lo stesso usato in `muratura.ts`. */
export const LISCE = ['vernice', 'vetro', 'metallo', 'gomma', 'luce', 'finestra', 'segno'] as const;
type Superficie = (typeof STRATI)[number] | (typeof LISCE)[number];
const NUMERO = new Map<string, number>([...STRATI, ...LISCE].map((n, i) => [n, i]));

/** Di cosa è fatto un pezzo: superficie e tinta. */
export interface Pasta {
  strato: number;
  rgb: readonly [number, number, number];
}

export function pasta(superficie: Superficie, tinta: string | number = '#ffffff'): Pasta {
  const c = new THREE.Color(tinta);
  // le tinte stanno in un byte per colore: si salvano come le vede l'occhio, e il disegno le riporta in luce
  c.convertLinearToSRGB();
  return { strato: NUMERO.get(superficie)!, rgb: [c.r * 255, c.g * 255, c.b * 255] };
}

/** Numeri a caso ma sempre uguali: la mappa non cambia da una partita all'altra. */
export function dado(seme: number): () => number {
  let s = seme >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Dove {
  x?: number;
  y?: number;
  z?: number;
  /** Rotazione attorno alla verticale, in radianti. */
  giro?: number;
}

/** Mette insieme muri, tetti, tubi e curve in un solo pezzo: un intero quartiere costa un disegno. */
export class Cantiere {
  readonly ostacoli: Ostacolo[] = [];
  readonly massi: Masso[] = [];
  /** Bocche dei camini accesi e cime delle aste delle bandiere: li muove `aria.ts`. */
  readonly camini: V3[] = [];
  readonly aste: { p: V3; colori: [string, string, string]; grande?: number }[] = [];
  private m = new THREE.Matrix4();
  private giroOra = 0;
  private base = 0;
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private tin: number[] = [];
  private alt: number[] = [];
  private ind: number[] = [];

  get vertici(): number {
    return this.alt.length;
  }

  /** Lavora in un sistema spostato e girato. `base` = da qui si misura l'altezza da terra, per lo sporco in basso. */
  in(d: Dove, f: () => void, base = false): void {
    const [m, g, b] = [this.m, this.giroOra, this.base];
    this.m = m.clone().multiply(new THREE.Matrix4().makeRotationY(d.giro ?? 0).setPosition(d.x ?? 0, d.y ?? 0, d.z ?? 0));
    this.giroOra += d.giro ?? 0;
    if (base) this.base = this.m.elements[13]!;
    f();
    this.m = m;
    this.giroOra = g;
    this.base = b;
  }

  /** Come `in`, con una rotazione qualsiasi. */
  storto(p: V3, giri: V3, f: () => void): void {
    const m = this.m;
    this.m = m.clone().multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...giri)).setPosition(...p));
    f();
    this.m = m;
  }

  private vertice(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, c: Pasta): number {
    const q = p.clone().applyMatrix4(this.m);
    const k = n.clone().transformDirection(this.m);
    this.pos.push(q.x, q.y, q.z);
    this.nor.push(k.x, k.y, k.z);
    this.uv.push(u, v);
    this.tin.push(...c.rgb, c.strato * 8);
    this.alt.push(q.y - this.base);
    return this.alt.length - 1;
  }

  /** Faccia piana convessa, vista dal lato in cui i punti girano in senso antiorario. */
  faccia(punti: readonly V3[], c: Pasta, sposta: readonly [number, number] = [0, 0]): void {
    const p = punti.map((q) => new THREE.Vector3(...q));
    const n = new THREE.Vector3();
    for (let i = 0; i < p.length; i++) {
      const [a, b] = [p[i]!, p[(i + 1) % p.length]!];
      n.x += (a.y - b.y) * (a.z + b.z);
      n.y += (a.z - b.z) * (a.x + b.x);
      n.z += (a.x - b.x) * (a.y + b.y);
    }
    n.normalize();
    // l'immagine sta dritta: verso l'alto sui muri, verso il colmo sui tetti
    const t = Math.abs(n.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(n).normalize();
    const b = n.clone().cross(t);
    const k = p.map((q) => this.vertice(q, n, q.dot(t) + sposta[0], q.dot(b) + sposta[1], c));
    for (let i = 1; i < k.length - 1; i++) this.ind.push(k[0]!, k[i]!, k[i + 1]!);
  }

  /** Scatola con la base in (x, y, z): larghezza, altezza, profondità. `senza` = facce da non fare (s = sotto, a = alto, n o e w = lati). */
  scatola(l: number, a: number, p: number, c: Pasta, d: Dove & { senza?: string; urto?: boolean } = {}): void {
    const senza = d.senza ?? 's';
    this.in(d, () => {
      const [x, z] = [l / 2, p / 2];
      if (!senza.includes('o')) this.faccia([[x, 0, z], [x, 0, -z], [x, a, -z], [x, a, z]], c);
      if (!senza.includes('w')) this.faccia([[-x, 0, -z], [-x, 0, z], [-x, a, z], [-x, a, -z]], c);
      if (!senza.includes('e')) this.faccia([[-x, 0, z], [x, 0, z], [x, a, z], [-x, a, z]], c);
      if (!senza.includes('n')) this.faccia([[x, 0, -z], [-x, 0, -z], [-x, a, -z], [x, a, -z]], c);
      if (!senza.includes('a')) this.faccia([[-x, a, z], [x, a, z], [x, a, -z], [-x, a, -z]], c);
      if (!senza.includes('s')) this.faccia([[-x, 0, -z], [x, 0, -z], [x, 0, z], [-x, 0, z]], c);
      if (d.urto) this.urto(l, a, p);
    });
  }

  /** Superficie liscia tra anelli di punti: fusoliere, scafi, tubi. Gli anelli girano in senso antiorario visti da dove si va. */
  loft(anelli: readonly (readonly V3[])[], c: Pasta | ((anello: number, punto: number) => Pasta), chiuso = true): void {
    const n = anelli[0]!.length;
    const v = anelli.map((a) => a.map((q) => new THREE.Vector3(...q)));
    const giu = anelli.length;
    const lungo = [0];
    for (let i = 1; i < giu; i++) lungo.push(lungo[i - 1]! + v[i]![0]!.distanceTo(v[i - 1]![0]!));
    const quale = typeof c === 'function' ? c : () => c;
    const giro = [0];
    const medio = v[Math.floor(giu / 2)]!;
    for (let j = 1; j <= n; j++) giro.push(giro[j - 1]! + medio[j % n]!.distanceTo(medio[j - 1]!));
    const colonne = chiuso ? n + 1 : n;
    // dove due colori si toccano il bordo resta netto: il punto si sdoppia
    const fatti = new Map<string, number>();
    const punto = (i: number, j: number, col: Pasta): number => {
        const anello = v[i]!;
        const chiave = `${i} ${j} ${col.strato} ${col.rgb.join()}`;
        const gia = fatti.get(chiave);
        if (gia !== undefined) return gia;
        const q = j % n;
        const lato = anello[chiuso ? (q + 1) % n : Math.min(q + 1, n - 1)]!.clone().sub(anello[chiuso ? (q + n - 1) % n : Math.max(q - 1, 0)]!);
        const avanti = v[Math.min(i + 1, giu - 1)]![q]!.clone().sub(v[Math.max(i - 1, 0)]![q]!);
        // sulla punta l'anello è un punto solo: la direzione si prende dal vicino
        if (lato.lengthSq() < 1e-8) {
          const vicino = v[i === 0 ? 1 : giu - 2]!;
          lato.copy(vicino[(q + 1) % n]!).sub(vicino[(q + n - 1) % n]!);
        }
        const normale = lato.cross(avanti).normalize();
        const fatto = this.vertice(anello[q]!, normale, giro[j]!, lungo[i]!, col);
        fatti.set(chiave, fatto);
        return fatto;
    };
    for (let i = 0; i < giu - 1; i++) {
      for (let j = 0; j < colonne - 1; j++) {
        const col = quale(i, j);
        const [a, b, d, e] = [punto(i, j, col), punto(i, j + 1, col), punto(i + 1, j, col), punto(i + 1, j + 1, col)];
        this.ind.push(a, b, e, a, e, d);
      }
    }
  }

  /** Solido di rotazione attorno alla verticale: profilo di [raggio, quota] dal basso in alto. */
  tornito(profilo: readonly (readonly [number, number])[], c: Pasta | ((anello: number, punto: number) => Pasta), spicchi = 16, d: Dove = {}): void {
    this.in(d, () => {
      this.loft(profilo.map(([r, y]) => Array.from({ length: spicchi }, (_, j): V3 => {
        const a = (j / spicchi) * 2 * Math.PI;
        return [Math.cos(a) * r, y, -Math.sin(a) * r];
      })), c);
    });
  }

  /** Tubo dritto tra due punti. */
  tubo(da: V3, a: V3, r: number, c: Pasta, spicchi = 8, r2 = r, tappi = false): void {
    const [p, q] = [new THREE.Vector3(...da), new THREE.Vector3(...a)];
    const asse = q.clone().sub(p).normalize();
    const u = Math.abs(asse.y) < 0.9 ? new THREE.Vector3(0, 1, 0).cross(asse).normalize() : new THREE.Vector3(1, 0, 0).cross(asse).normalize();
    const w = asse.clone().cross(u);
    const anello = (centro: THREE.Vector3, raggio: number) => Array.from({ length: spicchi }, (_, j): V3 => {
      const t = (j / spicchi) * 2 * Math.PI;
      const v = centro.clone().addScaledVector(u, Math.cos(t) * raggio).addScaledVector(w, Math.sin(t) * raggio);
      return [v.x, v.y, v.z];
    });
    const [k, l] = [anello(p, r), anello(q, r2)];
    this.loft([k, l], c);
    if (tappi) {
      this.faccia([...k].reverse(), c);
      this.faccia(l, c);
    }
  }

  /** Tubo che segue una linea curva, senza spacchi nelle pieghe. `r` = raggio in ogni punto, da solo o uguale per tutti. */
  condotto(punti: readonly V3[], r: number | ((i: number) => number), c: Pasta | ((tratto: number, punto: number) => Pasta), spicchi = 10): void {
    const v = punti.map((p) => new THREE.Vector3(...p));
    const raggio = typeof r === 'number' ? () => r : r;
    const u = new THREE.Vector3();
    const anelli = v.map((p, i) => {
      const asse = v[Math.min(i + 1, v.length - 1)]!.clone().sub(v[Math.max(i - 1, 0)]!).normalize();
      // il verso di partenza si porta dietro da un anello all'altro: il tubo non si attorciglia
      if (!i) u.set(0, 1, 0).cross(asse).normalize();
      u.addScaledVector(asse, -u.dot(asse)).normalize();
      const w = asse.clone().cross(u);
      return Array.from({ length: spicchi }, (_, j): V3 => {
        const t = (j / spicchi) * 2 * Math.PI;
        return p.clone().addScaledVector(u, Math.cos(t) * raggio(i)).addScaledVector(w, Math.sin(t) * raggio(i)).toArray() as unknown as V3;
      });
    });
    this.loft(anelli, c);
    const colore = typeof c === 'function' ? c : () => c;
    this.faccia([...anelli[0]!].reverse(), colore(0, 0));
    this.faccia(anelli.at(-1)!, colore(v.length - 2, 0));
  }

  /** Tetto a due falde con il colmo lungo x; `sporge` = gronda. Chiude anche i due timpani. */
  capanna(l: number, p: number, alto: number, sporge: number, tetto: Pasta, muro: Pasta, spesso = 0.18): void {
    const [x, z] = [l / 2 + sporge, p / 2 + sporge];
    const giu = (-alto * sporge) / (p / 2);
    const s = spesso;
    this.faccia([[-x, giu + s, z], [x, giu + s, z], [x, alto + s, 0], [-x, alto + s, 0]], tetto);
    this.faccia([[x, giu + s, -z], [-x, giu + s, -z], [-x, alto + s, 0], [x, alto + s, 0]], tetto);
    // sotto la gronda e bordi
    this.faccia([[-x, giu, z], [-x, alto, 0], [x, alto, 0], [x, giu, z]], muro);
    this.faccia([[x, giu, -z], [x, alto, 0], [-x, alto, 0], [-x, giu, -z]], muro);
    this.faccia([[-x, giu, z], [x, giu, z], [x, giu + s, z], [-x, giu + s, z]], tetto);
    this.faccia([[x, giu, -z], [-x, giu, -z], [-x, giu + s, -z], [x, giu + s, -z]], tetto);
    for (const k of [1, -1]) {
      const lato: V3[] = [[k * x, giu, z], [k * x, giu, -z], [k * x, giu + s, -z], [k * x, alto + s, 0], [k * x, giu + s, z]];
      this.faccia(k > 0 ? lato : lato.reverse(), tetto);
      const timpano: V3[] = [[(k * l) / 2, 0, p / 2], [(k * l) / 2, 0, -p / 2], [(k * l) / 2, alto, 0]];
      this.faccia(k > 0 ? timpano : timpano.reverse(), muro);
    }
  }

  /** Tetto a padiglione, quattro falde. */
  padiglione(l: number, p: number, alto: number, sporge: number, tetto: Pasta, spesso = 0.15): void {
    const [x, z] = [l / 2 + sporge, p / 2 + sporge];
    const c = Math.max(0, x - z);
    const s = spesso;
    this.faccia([[-x, s, z], [x, s, z], [c, alto, 0], ...(c > 0 ? [[-c, alto, 0] as V3] : [])], tetto);
    this.faccia([[x, s, -z], [-x, s, -z], [-c, alto, 0], ...(c > 0 ? [[c, alto, 0] as V3] : [])], tetto);
    this.faccia([[x, s, z], [x, s, -z], [c, alto, 0]], tetto);
    this.faccia([[-x, s, -z], [-x, s, z], [-c, alto, 0]], tetto);
    this.scatola(2 * x, s, 2 * z, tetto, { senza: 'a' });
  }

  /** Lastra piana appoggiata al suolo: un rettangolo da (x0, z0) a (x1, z1) alla quota `y`. */
  lastra(x0: number, z0: number, x1: number, z1: number, y: number, c: Pasta): void {
    this.faccia([[x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]], c);
  }

  /** Corona circolare piana. */
  corona(r0: number, r1: number, y: number, c: Pasta, spicchi = 40, d: Dove = {}, da = 0, a = 2 * Math.PI): void {
    this.in(d, () => {
      for (let i = 0; i < spicchi; i++) {
        const [t, u] = [da + ((a - da) * i) / spicchi, da + ((a - da) * (i + 1)) / spicchi];
        const q = (r: number, g: number): V3 => [Math.cos(g) * r, y, -Math.sin(g) * r];
        this.faccia(r0 > 0 ? [q(r0, t), q(r1, t), q(r1, u), q(r0, u)] : [q(0, t), q(r1, t), q(r1, u)], c);
      }
    });
  }

  /** Striscia che segue una linea adagiandosi sul terreno: strade, sentieri, righe dipinte. `sposta` = metri a destra della linea. */
  nastro(linea: readonly (readonly [number, number])[], largo: number, quota: (x: number, z: number) => number, su: number, c: Pasta, sposta = 0, traverso = 2): void {
    const n = linea.length;
    let lungo = 0;
    let prima: number[] | null = null;
    for (let i = 0; i < n; i++) {
      const [p, a, b] = [linea[i]!, linea[Math.max(0, i - 1)]!, linea[Math.min(n - 1, i + 1)]!];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [dx, dz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      if (i > 0) lungo += Math.hypot(p[0] - a[0], p[1] - a[1]);
      const fila = Array.from({ length: traverso + 1 }, (_, j) => {
        const k = sposta + (j / traverso - 0.5) * largo;
        const [x, z] = [p[0] - dz * k, p[1] + dx * k];
        const e = 1.5;
        const m = new THREE.Vector3(quota(x - e, z) - quota(x + e, z), 2 * e, quota(x, z - e) - quota(x, z + e)).normalize();
        return this.vertice(new THREE.Vector3(x, quota(x, z) + su, z), m, k, lungo, c);
      });
      if (prima) for (let j = 0; j < traverso; j++) this.ind.push(prima[j]!, prima[j + 1]!, fila[j + 1]!, prima[j]!, fila[j + 1]!, fila[j]!);
      prima = fila;
    }
  }

  /** Masso di roccia: lo disegna `rocce.ts`, tutti insieme. */
  masso(p: V3, raggio: number, giro: number): void {
    const q = this.punto(...p);
    this.massi.push({ x: q.x, y: q.y, z: q.z, raggio, giro });
  }

  /** Scatola invisibile contro cui si urta, con la base nel punto indicato. */
  urto(l: number, a: number, p: number, d: Dove = {}): void {
    this.in(d, () => {
      const c = new THREE.Vector3(0, a / 2, 0).applyMatrix4(this.m);
      this.ostacoli.push({ forma: 'scatola', x: c.x, y: c.y, z: c.z, mezzi: [l / 2, a / 2, p / 2], giro: this.giroOra });
    });
  }

  /** Lastra da urtare inclinata attorno alla profondità: serve per le volte. */
  urtoStorto(centro: V3, mezzi: [number, number, number], inclina: number): void {
    const p = new THREE.Vector3(...centro).applyMatrix4(this.m);
    const q = new THREE.Quaternion().setFromRotationMatrix(this.m).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), inclina));
    this.ostacoli.push({ forma: 'scatola', x: p.x, y: p.y, z: p.z, mezzi, storto: [q.x, q.y, q.z, q.w] });
  }

  urtoTondo(r: number, a: number, d: Dove = {}): void {
    const c = new THREE.Vector3(d.x ?? 0, (d.y ?? 0) + a / 2, d.z ?? 0).applyMatrix4(this.m);
    this.ostacoli.push({ forma: 'cilindro', x: c.x, y: c.y, z: c.z, raggio: r, mezzaAltezza: a / 2 });
  }

  /** Aggiunge il disegno di un altro cantiere nel sistema attuale, con i colori spinti verso `verso` (0 = com'è, 1 = tutto di quel colore). */
  innesta(altro: Cantiere, verso?: Pasta, quanto = 0): void {
    const prima = this.alt.length;
    const [p, n] = [new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < altro.alt.length; i++) {
      p.fromArray(altro.pos, i * 3).applyMatrix4(this.m);
      n.fromArray(altro.nor, i * 3).transformDirection(this.m);
      this.pos.push(p.x, p.y, p.z);
      this.nor.push(n.x, n.y, n.z);
      this.uv.push(altro.uv[i * 2]!, altro.uv[i * 2 + 1]!);
      for (let j = 0; j < 3; j++) this.tin.push(altro.tin[i * 4 + j]! * (1 - quanto) + (verso?.rgb[j] ?? 0) * quanto);
      this.tin.push(altro.tin[i * 4 + 3]!);
      this.alt.push(p.y - this.base);
    }
    for (const k of altro.ind) this.ind.push(prima + k);
  }

  camino(x: number, y: number, z: number): void {
    this.camini.push(this.punto(x, y, z).toArray());
  }

  /** Bandiera con il bordo sull'asta nel punto indicato (metà altezza del drappo). */
  bandiera(p: V3, colori: [string, string, string], grande = 1): void {
    this.aste.push({ p: this.punto(...p).toArray(), colori, grande });
  }

  /** Dove finisce, nel mondo, un punto del sistema in cui si sta lavorando. */
  punto(x: number, y: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.m);
  }

  geometria(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    const n = this.alt.length;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    const nor = new Int8Array(n * 4);
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) nor[i * 4 + j] = Math.round(this.nor[i * 3 + j]! * 127);
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('tinta', new THREE.BufferAttribute(new Uint8Array(this.tin), 4, true));
    g.setAttribute('daTerra', new THREE.BufferAttribute(new Float32Array(this.alt), 1));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? new Uint32Array(this.ind) : new Uint16Array(this.ind), 1));
    g.computeBoundingSphere();
    return g;
  }

  mesh(materiale: THREE.Material, nome: string, ombra = true): THREE.Mesh {
    const o = new THREE.Mesh(this.geometria(), materiale);
    o.name = nome;
    o.castShadow = ombra;
    o.receiveShadow = true;
    o.matrixAutoUpdate = false;
    return o;
  }
}
