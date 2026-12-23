export interface Riassunto {
  campioni: number;
  fpsMedi: number;
  /** Il fotogramma più lento. */
  fpsMinimi: number;
  /** Media dell'1% di fotogrammi più lenti: misura gli scatti. */
  fpsBassi: number;
  msMedi: number;
}

/** Durata degli ultimi fotogrammi, in millisecondi. */
export class Statistiche {
  private readonly dati: Float64Array;
  private n = 0;
  private i = 0;

  constructor(capienza: number) {
    this.dati = new Float64Array(capienza);
  }

  aggiungi(ms: number): void {
    this.dati[this.i] = ms;
    this.i = (this.i + 1) % this.dati.length;
    this.n = Math.min(this.n + 1, this.dati.length);
  }

  azzera(): void {
    this.n = this.i = 0;
  }

  riassunto(): Riassunto {
    if (this.n === 0) return { campioni: 0, fpsMedi: 0, fpsMinimi: 0, fpsBassi: 0, msMedi: 0 };
    const v = this.dati.slice(0, this.n).sort();
    const media = (a: Float64Array) => a.reduce((s, x) => s + x, 0) / a.length;
    const msMedi = media(v);
    const lenti = v.slice(-Math.max(1, Math.ceil(this.n / 100)));
    return { campioni: this.n, fpsMedi: 1000 / msMedi, fpsMinimi: 1000 / v[this.n - 1]!, fpsBassi: 1000 / media(lenti), msMedi };
  }
}
