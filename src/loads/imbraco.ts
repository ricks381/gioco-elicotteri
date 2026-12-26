import { Quaternion, Vector3 } from 'three/webgpu';
import { GRAVITA, limita } from '../physics/numeri';
import type { DatiCarico } from './dati';

const NODI = 16;
const PASSI = 4;
const RAGGIO = 0.03;

interface Tirante {
  /** Punto dell'oggetto a cui è legato. */
  punto: Vector3;
  lunga: number;
  /** Forma da tesa. */
  tesa: Float64Array;
  x: Float64Array;
  prima: Float64Array;
  v: Float64Array;
}

/**
 * Le cinghie che uniscono l'oggetto al gancio, con il loro anello. Restano sempre sull'oggetto: quando è posato si afflosciano sul tetto,
 * quando il gancio prende l'anello si alzano e si tendono. Tutto si calcola visto dall'oggetto, contro le sue scatole.
 */
export class Imbraco {
  /** Come si posano le cinghie di ogni tipo di oggetto: si calcola una volta sola, gli altri dello stesso tipo la copiano. */
  private static readonly posate = new WeakMap<object, { tiranti: { lunga: number; tesa: Float64Array; x: Float64Array }[]; anello: Vector3 }>();
  readonly tiranti: Tirante[];
  /** Anello in cui si riuniscono, visto dall'oggetto: passo precedente e attuale. */
  anelloPrima = new Vector3();
  anello = new Vector3();
  /** Fermo e appoggiato: la forma non cambia più. */
  fermo = false;
  private readonly va = new Vector3();
  private quieto = 0;
  private readonly basso: number;

  constructor(private readonly dati: Pick<DatiCarico, 'scafo' | 'punti' | 'apice'>) {
    this.basso = RAGGIO;
    const gia = Imbraco.posate.get(dati);
    if (gia) {
      this.tiranti = gia.tiranti.map((t, i) => ({ punto: new Vector3(...dati.punti[i]!), lunga: t.lunga, tesa: t.tesa, x: t.x.slice(), prima: t.x.slice(), v: new Float64Array(NODI * 3) }));
      this.riposa(gia.anello);
      return;
    }
    const apice = new Vector3(0, dati.apice, 0);
    this.tiranti = dati.punti.map((p) => {
      const punto = new Vector3(...p);
      const t: Tirante = { punto, lunga: 0, tesa: new Float64Array(NODI * 3), x: new Float64Array(NODI * 3), prima: new Float64Array(NODI * 3), v: new Float64Array(NODI * 3) };
      for (let i = 0; i < NODI; i++) new Vector3().lerpVectors(punto, apice, i / (NODI - 1)).toArray(t.x, i * 3);
      // la cinghia può dover girare attorno a uno spigolo: la sua lunghezza è quella della strada più corta
      for (let giro = 0; giro < 400; giro++) {
        for (let i = 1; i < NODI - 1; i++) for (let k = 0; k < 3; k++) t.x[i * 3 + k] = (t.x[i * 3 - 3 + k]! + t.x[i * 3 + 3 + k]!) / 2;
        for (let i = 1; i < NODI - 1; i++) this.fuori(t.x, i * 3, RAGGIO);
      }
      for (let i = 3; i < NODI * 3; i += 3) t.lunga += Math.hypot(t.x[i]! - t.x[i - 3]!, t.x[i + 1]! - t.x[i - 2]!, t.x[i + 2]! - t.x[i - 1]!);
      t.lunga *= 1.001;
      t.prima.set(t.x);
      t.tesa.set(t.x);
      return t;
    });
    this.cala();
    Imbraco.posate.set(dati, { tiranti: this.tiranti.map((t) => ({ lunga: t.lunga, tesa: t.tesa, x: t.x.slice() })), anello: this.anello.clone() });
  }

  private riposa(anello: Vector3): void {
    this.anello.copy(anello);
    this.anelloPrima.copy(anello);
    this.va.set(0, 0, 0);
    this.quieto = 0;
    this.fermo = true;
  }

  /** Le rimette posate e ferme: è come si trova l'oggetto all'inizio. */
  posa(): void {
    const { tiranti, anello } = Imbraco.posate.get(this.dati)!;
    this.tiranti.forEach((t, i) => {
      t.x.set(tiranti[i]!.x);
      t.prima.set(t.x);
      t.v.fill(0);
    });
    this.riposa(anello);
  }

  /** Le lascia cadere finché si fermano. */
  private cala(): void {
    const giu = new Vector3(0, -1, 0);
    this.anello.set(0.05, this.cima() + 0.6, 0.12);
    this.va.set(0, 0, 0);
    for (const t of this.tiranti) {
      t.v.fill(0);
      for (let i = 0; i < NODI; i++) new Vector3().lerpVectors(t.punto, this.anello, i / (NODI - 1)).toArray(t.x, i * 3);
    }
    this.fermo = false;
    this.quieto = 0;
    for (let i = 0; i < 260 && !this.fermo; i++) this.passo(1 / 120, null, giu);
    this.fermo = true;
    this.anelloPrima.copy(this.anello);
    for (const t of this.tiranti) t.prima.set(t.x);
  }

  /** Dritte dai punti di attacco all'apice: è come stanno con il carico già appeso. */
  tendi(): void {
    this.fermo = false;
    this.anello.set(0, this.dati.apice, 0);
    this.anelloPrima.copy(this.anello);
    for (const t of this.tiranti) {
      t.x.set(t.tesa);
      t.prima.set(t.x);
      t.v.fill(0);
    }
  }

  /** Forma da disegnare, a metà strada `k` tra gli ultimi due passi: pieghe smussate, ma sempre fuori dall'oggetto. */
  morbida(t: Tirante, k: number): Float64Array {
    let x = t.prima.map((p, i) => p + (t.x[i]! - p) * k);
    for (let giro = 0; giro < 2; giro++) {
      const da = x;
      x = da.map((q, i) => (i < 3 || i >= da.length - 3 ? q : q + 0.25 * (da[i - 3]! - 2 * q + da[i + 3]!)));
      for (let i = 1; i < NODI - 1; i++) {
        this.fuori(x, i * 3, RAGGIO * 0.6);
        // tra due scatole sovrapposte non c'è un fuori: lì resta dov'era
        if (this.fuori(x, i * 3, RAGGIO * 0.5, true)) for (let a = 0; a < 3; a++) x[i * 3 + a] = da[i * 3 + a]!;
      }
    }
    return x;
  }

  private cima(): number {
    return Math.max(...this.dati.scafo.map((s) => s.centro[1] + s.mezzi[1]));
  }

  /** Lunghezza della cinghia fino a un punto dell'oggetto: serve alla corda per sapere fin dove il gancio può scendere. */
  get legacci(): readonly { punto: Vector3; lunga: number }[] {
    return this.tiranti;
  }

  sveglia(): void {
    this.fermo = false;
    this.quieto = 0;
  }

  /** Un passo. `gancio` = dove sta il gancio visto dall'oggetto, se tiene l'anello; `giu` = direzione della gravità vista dall'oggetto. */
  passo(dt: number, gancio: Vector3 | null, giu: Vector3): void {
    this.anelloPrima.copy(this.anello);
    for (const t of this.tiranti) t.prima.set(t.x);
    if (this.fermo && !gancio) return;
    const h = dt / PASSI;
    const daAnello = this.anello.clone();
    let mossa = 0;
    const g = GRAVITA * h;
    const vecchio = new Float64Array(NODI * 3);
    const vecchioAnello = new Vector3();
    for (let s = 1; s <= PASSI; s++) {
      vecchioAnello.copy(this.anello);
      if (gancio) this.anello.lerpVectors(daAnello, gancio, s / PASSI);
      else {
        this.va.addScaledVector(giu, g).multiplyScalar(1 - h * 0.8);
        this.anello.addScaledVector(this.va, h);
      }
      const spinta = new Vector3();
      for (const t of this.tiranti) {
        const { x, v } = t;
        const l = t.lunga / (NODI - 1);
        vecchio.set(x);
        for (let i = 1; i < NODI - 1; i++) {
          const k = i * 3;
          v[k]! += giu.x * g;
          v[k + 1]! += giu.y * g;
          v[k + 2]! += giu.z * g;
          x[k]! += v[k]! * h;
          x[k + 1]! += v[k + 1]! * h;
          x[k + 2]! += v[k + 2]! * h;
        }
        this.anello.toArray(x, (NODI - 1) * 3);
        for (let giro = 0; giro < 3; giro++) {
          for (let j = 0; j < NODI - 1; j++) {
            const i = giro % 2 ? NODI - 2 - j : j;
            this.lega(x, i, i + 1, l, i === 0 ? 0 : 1, i + 1 === NODI - 1 ? (gancio ? 0 : 0.12) : 1);
          }
          // la fettuccia è un po' rigida: niente spigoli
          for (let i = 0; i < NODI - 2; i++) this.allarga(x, i, i + 2, l * 1.3, i === 0 ? 0 : 1, i + 2 === NODI - 1 ? 0 : 1);
          for (let i = 1; i < NODI - 1; i++) this.fuori(x, i * 3, RAGGIO);
        }
        if (!gancio) {
          const e = (NODI - 1) * 3;
          spinta.add(new Vector3(x[e]! - this.anello.x, x[e + 1]! - this.anello.y, x[e + 2]! - this.anello.z));
        }
        for (let i = 1; i < NODI - 1; i++) {
          const k = i * 3;
          const tocca = this.fuori(x, k, RAGGIO + 0.004, true);
          const e = tocca ? 1 - h * 50 : 1 - h * (gancio ? 5 : 1.5);
          for (let a = 0; a < 3; a++) {
            v[k + a] = limita(((x[k + a]! - vecchio[k + a]!) / h) * e, -12, 12);
            mossa = Math.max(mossa, Math.abs(v[k + a]!));
          }
        }
      }
      if (!gancio) {
        this.anello.add(spinta);
        const q = this.anello.toArray();
        const tocca = this.fuori(q, 0, 0.045);
        this.anello.fromArray(q);
        this.va.copy(this.anello).sub(vecchioAnello).divideScalar(h).multiplyScalar(tocca ? 1 - h * 45 : 1).clampLength(0, 12);
        mossa = Math.max(mossa, this.va.length());
      } else this.va.copy(this.anello).sub(vecchioAnello).divideScalar(h).clampLength(0, 4);
      for (const t of this.tiranti) this.anello.toArray(t.x, (NODI - 1) * 3);
    }
    this.quieto = !gancio && mossa < 0.12 ? this.quieto + dt : 0;
    if (this.quieto > 0.5) this.fermo = true;
  }

  private lega(x: Float64Array, i: number, j: number, l: number, pa: number, pb: number): void {
    const [a, b] = [i * 3, j * 3];
    const dx = x[b]! - x[a]!;
    const dy = x[b + 1]! - x[a + 1]!;
    const dz = x[b + 2]! - x[a + 2]!;
    // Math.hypot è molto più lento, e questa riga gira di continuo
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 1e-7 || pa + pb === 0) return;
    const e = ((d - l) / d / (pa + pb)) * (d > l ? 1 : 0.1);
    x[a]! += dx * e * pa;
    x[a + 1]! += dy * e * pa;
    x[a + 2]! += dz * e * pa;
    x[b]! -= dx * e * pb;
    x[b + 1]! -= dy * e * pb;
    x[b + 2]! -= dz * e * pb;
  }

  private allarga(x: Float64Array, i: number, j: number, minimo: number, pa: number, pb: number): void {
    const [a, b] = [i * 3, j * 3];
    const dx = x[b]! - x[a]!;
    const dy = x[b + 1]! - x[a + 1]!;
    const dz = x[b + 2]! - x[a + 2]!;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d >= minimo || d < 1e-7) return;
    const e = ((d - minimo) / d / (pa + pb || 1)) * 0.15;
    x[a]! += dx * e * pa;
    x[a + 1]! += dy * e * pa;
    x[a + 2]! += dz * e * pa;
    x[b]! -= dx * e * pb;
    x[b + 1]! -= dy * e * pb;
    x[b + 2]! -= dz * e * pb;
  }

  /** Porta il punto fuori dalle scatole dell'oggetto e dal suolo. Vero se toccava. */
  private fuori(x: Float64Array | number[], k: number, r: number, soloGuarda = false): boolean {
    let tocca = false;
    // si chiama milioni di volte quando si preparano gli oggetti: niente tabelle nuove qui dentro
    for (const { centro, mezzi } of this.dati.scafo) {
      const dx = x[k]! - centro[0];
      const px = mezzi[0] + r - Math.abs(dx);
      if (px <= 0) continue;
      const dy = x[k + 1]! - centro[1];
      const py = mezzi[1] + r - Math.abs(dy);
      if (py <= 0) continue;
      const dz = x[k + 2]! - centro[2];
      const pz = mezzi[2] + r - Math.abs(dz);
      if (pz <= 0) continue;
      tocca = true;
      if (soloGuarda) continue;
      if (py <= px && py <= pz) x[k + 1]! += py * Math.sign(dy || 1);
      else if (px <= pz) x[k]! += px * Math.sign(dx || 1);
      else x[k + 2]! += pz * Math.sign(dz || 1);
    }
    if (x[k + 1]! < this.basso) {
      tocca = true;
      if (!soloGuarda) x[k + 1] = this.basso;
    }
    return tocca;
  }
}

/** Dal mondo all'oggetto. */
export function vistoDa(p: Vector3, posizione: Vector3, rotazione: Quaternion): Vector3 {
  return p.clone().sub(posizione).applyQuaternion(rotazione.clone().invert());
}
