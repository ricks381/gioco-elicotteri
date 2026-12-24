/**
 * Pezzi con cui si costruiscono i suoni, un campione alla volta. Nessuna dipendenza dal browser:
 * gli stessi calcoli girano nell'iPad e nei controlli fuori dal tempo reale (`tools/suoni.mjs`, `test/suoni.test.ts`).
 * Regola d'oro: niente oggetti nuovi mentre suona, altrimenti la pulizia della memoria fa scattare l'audio.
 */
export const DUE_PI = Math.PI * 2;

/** Rumore bianco tra -1 e 1, e numeri a caso ripetibili. */
export class Caso {
  constructor(private s = 0x9e3779b9) {}

  /** Tra -1 e 1. */
  bianco(): number {
    let s = this.s;
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    this.s = s;
    return s * 4.656612873077393e-10;
  }

  /** Tra `da` e `a`. */
  tra(da: number, a: number): number {
    return da + (a - da) * (this.bianco() * 0.5 + 0.5);
  }
}

/** Filtro a due poli che si può spostare mentre suona senza scatti: dà insieme bassi, banda e alti. */
export class Filtro {
  basso = 0;
  banda = 0;
  alto = 0;
  private a = 0;
  private b = 0;
  private c = 0;
  private k = 1;
  private m1 = 0;
  private m2 = 0;

  constructor(private readonly campioni: number, taglio = 1000, q = 0.707) {
    this.regola(taglio, q);
  }

  regola(taglio: number, q: number): this {
    const g = Math.tan((Math.PI * Math.min(Math.max(taglio, 10), this.campioni * 0.45)) / this.campioni);
    this.k = 1 / q;
    this.a = 1 / (1 + g * (g + this.k));
    this.b = g * this.a;
    this.c = g * this.b;
    return this;
  }

  passa(x: number): this {
    const v3 = x - this.m2;
    const banda = this.a * this.m1 + this.b * v3;
    const basso = this.m2 + this.b * this.m1 + this.c * v3;
    this.m1 = 2 * banda - this.m1;
    this.m2 = 2 * basso - this.m2;
    this.banda = banda * this.k;
    this.basso = basso;
    this.alto = x - this.k * banda - basso;
    return this;
  }
}

/** Filtro a un polo: toglie gli alti con dolcezza. */
export class UnPolo {
  y = 0;
  private a = 1;

  constructor(private readonly campioni: number, taglio: number) {
    this.regola(taglio);
  }

  regola(taglio: number): void {
    this.a = 1 - Math.exp((-DUE_PI * Math.min(taglio, this.campioni * 0.45)) / this.campioni);
  }

  passa(x: number): number {
    return (this.y += this.a * (x - this.y));
  }
}

/** Valore che insegue il suo traguardo campione per campione: niente scatti quando un comando cambia. */
export class Liscio {
  meta: number;
  private readonly a: number;

  constructor(campioni: number, secondi: number, public v = 0) {
    this.meta = v;
    this.a = 1 - Math.exp(-1 / (campioni * secondi));
  }

  passo(): number {
    return (this.v += this.a * (this.meta - this.v));
  }
}

/** Linea di ritardo con lettura tra un campione e l'altro. */
export class Ritardo {
  private readonly dati: Float32Array;
  private i = 0;

  constructor(lungo: number) {
    this.dati = new Float32Array(2 ** Math.ceil(Math.log2(lungo + 4)));
  }

  scrivi(x: number): void {
    this.i = (this.i + 1) & (this.dati.length - 1);
    this.dati[this.i] = x;
  }

  leggi(campioni: number): number {
    const n = Math.floor(campioni);
    const f = campioni - n;
    const m = this.dati.length - 1;
    return this.dati[(this.i - n) & m]! * (1 - f) + this.dati[(this.i - n - 1) & m]! * f;
  }
}

const META = 1024;
const ONDINA = new Float32Array(META * 2 + 2);
for (let i = 0; i < ONDINA.length; i++) {
  const u = Math.PI * ((i - META) / META);
  ONDINA[i] = (1 - 2 * u * u) * Math.exp(-u * u);
}

/** Impulso breve e pulito, con l'energia attorno alla frequenza `nota`: dura un giro prima e uno dopo il centro. `t` = secondi dal centro. */
export function ondina(t: number, nota: number): number {
  const x = t * nota;
  if (x <= -1 || x >= 1) return 0;
  const p = (x + 1) * META;
  const n = p | 0;
  return ONDINA[n]! + (ONDINA[n + 1]! - ONDINA[n]!) * (p - n);
}

const SENO = new Float32Array(4097);
for (let i = 0; i < SENO.length; i++) SENO[i] = Math.sin((i / 4096) * DUE_PI);
/** Seno di una fase contata in giri (0-1), mai negativa. */
export function seno(giri: number): number {
  const p = (giri - Math.floor(giri)) * 4096;
  const n = p | 0;
  return SENO[n]! + (SENO[n + 1]! - SENO[n]!) * (p - n);
}

/** Onda che si ripete, con dentro le armoniche date: la prima è la nota, poi la seconda, la terza… */
export class Timbro {
  private readonly dati = new Float32Array(2049);

  constructor(armoniche: readonly number[]) {
    // fasi sparse: a parità di energia il picco è più basso e il suono meno "elettronico"
    armoniche.forEach((forza, k) => {
      for (let i = 0; i < 2049; i++) this.dati[i]! += forza * Math.sin(DUE_PI * ((i / 2048) * (k + 1) + ((k * k * 0.37) % 1)));
    });
  }

  leggi(giri: number): number {
    const p = (giri - Math.floor(giri)) * 2048;
    const n = p | 0;
    return this.dati[n]! + (this.dati[n + 1]! - this.dati[n]!) * (p - n);
  }
}

/** Schiaccia i picchi con dolcezza: più energia senza superare il massimo. */
export const satura = (x: number): number => x / Math.sqrt(1 + x * x);

export const stringi = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
