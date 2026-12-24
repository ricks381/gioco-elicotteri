/**
 * Ultimo passaggio prima degli altoparlanti: guarda qualche millesimo avanti e abbassa il volume prima che arrivi un picco,
 * così il suono non supera mai il tetto e non gracchia.
 */
export class Limitatore {
  /** Quanto sta abbassando adesso: 1 = niente. */
  guadagno = 1;
  private readonly s: Float32Array;
  private readonly d: Float32Array;
  /** Guadagno richiesto da ogni campione in attesa, e la coda dei minimi. */
  private readonly chiede: Float32Array;
  private readonly coda: Int32Array;
  private testa = 0;
  private fine = 0;
  private n = 0;
  private somma: number;
  private readonly tenuti: Float32Array;
  private rilascio = 1;
  private readonly torna: number;
  private readonly lungo: number;

  constructor(campioni: number, private readonly tetto: number, avanti = 0.004, rilascio = 0.18) {
    this.lungo = Math.round(campioni * avanti);
    this.s = new Float32Array(this.lungo);
    this.d = new Float32Array(this.lungo);
    this.chiede = new Float32Array(this.lungo).fill(1);
    this.tenuti = new Float32Array(this.lungo).fill(1);
    this.coda = new Int32Array(this.lungo + 1);
    this.somma = this.lungo;
    this.torna = 1 - Math.exp(-1 / (campioni * rilascio));
  }

  /** Lavora sul posto. */
  passa(sinistra: Float32Array, destra: Float32Array, quanti: number): void {
    const { lungo, s, d, chiede, coda, tenuti, tetto } = this;
    const giro = coda.length;
    for (let i = 0; i < quanti; i++) {
      const p = this.n % lungo;
      const xs = sinistra[i]!;
      const xd = destra[i]!;
      const picco = Math.max(Math.abs(xs), Math.abs(xd));
      const g = picco > tetto ? tetto / picco : 1;
      // il più piccolo dei guadagni richiesti nella finestra
      while (this.testa !== this.fine && chiede[coda[(this.fine + giro - 1) % giro]! % lungo]! >= g) this.fine = (this.fine + giro - 1) % giro;
      coda[this.fine] = this.n;
      this.fine = (this.fine + 1) % giro;
      chiede[p] = g;
      while (coda[this.testa]! <= this.n - lungo) this.testa = (this.testa + 1) % giro;
      const minimo = chiede[coda[this.testa]! % lungo]!;
      // scende subito, risale piano; la media sulla finestra toglie gli spigoli
      this.rilascio = Math.min(minimo, this.rilascio + (1 - this.rilascio) * this.torna);
      this.somma += this.rilascio - tenuti[p]!;
      tenuti[p] = this.rilascio;
      this.guadagno = Math.min(1, this.somma / lungo);
      const vs = s[p]!;
      const vd = d[p]!;
      s[p] = xs;
      d[p] = xd;
      sinistra[i] = vs * this.guadagno;
      destra[i] = vd * this.guadagno;
      this.n = this.n + 1 > 0x3fffffff - lungo ? this.riparti() : this.n + 1;
    }
  }

  /** Dopo sei ore il contatore ricomincia da capo. */
  private riparti(): number {
    const base = Math.floor(this.n / this.lungo) * this.lungo;
    for (let k = this.testa; k !== this.fine; k = (k + 1) % this.coda.length) this.coda[k]! -= base;
    return this.n + 1 - base;
  }
}
