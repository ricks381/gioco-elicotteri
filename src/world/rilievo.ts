/**
 * Forma del terreno. La stessa griglia serve alla fisica e al disegno, così ruote e prati coincidono.
 * Fuori dalla griglia continua con una seconda più larga e meno fitta, fino all'orizzonte.
 */
export class Rilievo {
  readonly passo: number;

  /** `griglia` = altezze ai nodi, riga per riga da nord a sud. */
  constructor(readonly lato: number, readonly celle: number, readonly griglia: Float32Array, readonly intorno: Rilievo | null = null) {
    this.passo = lato / celle;
  }

  /** Quota del terreno, in metri. Dentro la griglia segue gli stessi triangoli che si vedono. */
  altezza(x: number, z: number): number {
    if (!Number.isFinite(x + z)) return 0;
    let u = (x + this.lato / 2) / this.passo;
    let w = (z + this.lato / 2) / this.passo;
    if (u < 0 || w < 0 || u >= this.celle || w >= this.celle) {
      if (this.intorno) return this.intorno.altezza(x, z);
      u = Math.min(Math.max(u, 0), this.celle - 1e-6);
      w = Math.min(Math.max(w, 0), this.celle - 1e-6);
    }
    const c = Math.floor(u);
    const r = Math.floor(w);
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
