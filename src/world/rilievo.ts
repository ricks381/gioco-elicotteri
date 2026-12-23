import { CONFIG } from '../config';
import { caso, gradino, mescola } from '../physics/numeri';

/** Zona spianata del terreno: una piazzola o il campo di volo. */
export interface Spianata {
  nome: string;
  x: number;
  z: number;
  /** Raggio in piano e raggio in cui si raccorda al terreno, in metri. */
  raggio: number;
  raccordo: number;
}

/** Rumore a gradiente in due dimensioni, tra circa -1 e 1, sempre uguale per lo stesso seme. */
function rumore2(x: number, z: number, seme: number): number {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = x - i;
  const w = z - j;
  const g = (a: number, b: number) => {
    const t = caso(i + a + (j + b) * 7919, seme) * Math.PI * 2;
    return Math.cos(t) * (u - a) + Math.sin(t) * (w - b);
  };
  const su = u * u * u * (u * (u * 6 - 15) + 10);
  const sw = w * w * w * (w * (w * 6 - 15) + 10);
  return 1.5 * mescola(mescola(g(0, 0), g(1, 0), su), mescola(g(0, 1), g(1, 1), su), sw);
}

function strati(x: number, z: number, quanti: number, seme: number, crinali = false): number {
  let somma = 0;
  let peso = 0.5;
  let f = 1;
  for (let i = 0; i < quanti; i++) {
    const n = rumore2(x * f, z * f, seme + i * 17);
    somma += peso * (crinali ? (1 - Math.abs(n)) ** 2 : n);
    peso *= 0.5;
    f *= 2.03;
  }
  return somma;
}

/**
 * Forma del terreno di prova: un campo piatto al centro, colline attorno, montagne in fondo.
 * La stessa griglia serve alla fisica e al disegno, così ruote e prati coincidono.
 */
export class Rilievo {
  readonly lato = CONFIG.terreno.lato;
  readonly celle = CONFIG.terreno.celle;
  readonly passo = this.lato / this.celle;
  /** Altezze ai nodi, riga per riga da nord a sud. */
  readonly griglia: Float32Array;
  readonly spianate: Spianata[] = [];
  private readonly quote: number[] = [];

  private readonly seme = CONFIG.terreno.seme;

  /** `griglia` = altezze già calcolate altrove, per non rifare il lavoro. */
  constructor(griglia?: Float32Array) {
    for (const s of CONFIG.terreno.spianate) {
      const quota = this.formula(s.x, s.z);
      this.spianate.push(s);
      this.quote.push(quota);
    }
    if (griglia) {
      this.griglia = griglia;
      return;
    }
    const n = this.celle + 1;
    this.griglia = new Float32Array(n * n);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) this.griglia[r * n + c] = this.formula(c * this.passo - this.lato / 2, r * this.passo - this.lato / 2);
  }

  private formula(x: number, z: number): number {
    const c = CONFIG.terreno;
    const d = Math.hypot(x / 1.3, z);
    const fuori = gradino(d, c.raggioCampo, c.raggioCampo * 3.2);
    let h = 0;
    if (fuori > 0) {
      const dolci = strati(x / 520, z / 520, 4, this.seme) * c.altezzaDolci;
      const crinali = strati(x / 1500 + 3.7, z / 1500 - 1.3, 5, this.seme + 100, true);
      const lontano = gradino(d, 1700, 7500);
      h = fuori * (dolci + (crinali - 0.42) * mescola(c.altezzaColline, c.altezzaMontagne, lontano) + lontano * 120);
      // le conche non scendono troppo sotto il campo
      if (h < -8) h = -8 - 12 * (1 - Math.exp((h + 8) / 30));
    }
    for (let i = 0; i < this.quote.length; i++) {
      const s = this.spianate[i]!;
      const r = Math.hypot(x - s.x, z - s.z);
      if (r < s.raccordo) h = mescola(this.quote[i]!, h, gradino(r, s.raggio, s.raccordo));
    }
    return h;
  }

  /** Quota del terreno, in metri. Dentro la griglia segue gli stessi triangoli che si vedono. */
  altezza(x: number, z: number): number {
    const u = (x + this.lato / 2) / this.passo;
    const w = (z + this.lato / 2) / this.passo;
    const c = Math.floor(u);
    const r = Math.floor(w);
    if (!(c >= 0 && r >= 0 && c < this.celle && r < this.celle)) return Number.isFinite(x + z) ? this.formula(x, z) : 0;
    const n = this.celle + 1;
    const k = r * n + c;
    const a = u - c;
    const b = w - r;
    const h00 = this.griglia[k]!;
    const h11 = this.griglia[k + n + 1]!;
    // ogni cella è divisa dalla diagonale nord-ovest / sud-est
    if (a >= b) {
      const h10 = this.griglia[k + 1]!;
      return h00 + a * (h10 - h00) + b * (h11 - h10);
    }
    const h01 = this.griglia[k + n]!;
    return h00 + b * (h01 - h00) + a * (h11 - h01);
  }

  /** Direzione perpendicolare al terreno. */
  normale(x: number, z: number, passo = this.passo): [number, number, number] {
    const dx = (this.altezza(x + passo, z) - this.altezza(x - passo, z)) / (2 * passo);
    const dz = (this.altezza(x, z + passo) - this.altezza(x, z - passo)) / (2 * passo);
    const l = Math.hypot(dx, 1, dz);
    return [-dx / l, 1 / l, -dz / l];
  }
}
