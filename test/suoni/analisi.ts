/** Strumenti per "guardare" un suono che nessuno può ascoltare qui: volume, spettro, ritmo, scatti. */

/** Trasformata veloce sul posto; la lunghezza dev'essere una potenza di 2. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let l = 2; l <= n; l <<= 1) {
    const a = (-2 * Math.PI) / l;
    for (let k = 0; k < l / 2; k++) {
      const [c, s] = [Math.cos(a * k), Math.sin(a * k)];
      for (let i = k; i < n; i += l) {
        const j = i + l / 2;
        const tr = re[j]! * c - im[j]! * s;
        const ti = re[j]! * s + im[j]! * c;
        re[j] = re[i]! - tr;
        im[j] = im[i]! - ti;
        re[i]! += tr;
        im[i]! += ti;
      }
    }
  }
}

/** Energia media per ogni frequenza. Il punto `k` vale `k * fs / n` Hz. */
export function spettro(x: Float32Array, n = 8192): Float64Array {
  const esce = new Float64Array(n / 2);
  let quante = 0;
  for (let da = 0; da + n <= x.length; da += n / 2) {
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = x[da + i]! * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    fft(re, im);
    for (let k = 0; k < n / 2; k++) esce[k]! += re[k]! ** 2 + im[k]! ** 2;
    quante++;
  }
  return esce.map((v) => v / Math.max(1, quante));
}

export const BANDE = [[20, 80], [80, 400], [400, 1500], [1500, 5000], [5000, 16_000]] as const;
/** Quanta energia c'è in ogni banda, da 0 a 1. */
export function bande(x: Float32Array, fs: number, quali: readonly (readonly [number, number])[] = BANDE): number[] {
  const s = spettro(x);
  const passo = fs / (s.length * 2);
  const totale = s.reduce((a, v, k) => (k * passo >= 20 && k * passo < 16_000 ? a + v : a), 0) || 1;
  return quali.map(([da, a]) => s.reduce((t, v, k) => (k * passo >= da && k * passo < a ? t + v : t), 0) / totale);
}

/** Filtro a due poli con i soliti coefficienti b0 b1 b2 a1 a2. */
export function biquad(x: Float32Array, [b0, b1, b2, a1, a2]: readonly [number, number, number, number, number]): Float32Array {
  const y = new Float32Array(x.length);
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i]! + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    [x2, x1, y2, y1] = [x1, x[i]!, y1, v];
    y[i] = v;
  }
  return y;
}

export function passaAlti(x: Float32Array, fs: number, taglio: number, q = 0.707): Float32Array {
  const w = (2 * Math.PI * taglio) / fs;
  const [c, a] = [Math.cos(w), Math.sin(w) / (2 * q)];
  const n = 1 + a;
  return biquad(x, [(1 + c) / 2 / n, -(1 + c) / n, (1 + c) / 2 / n, (-2 * c) / n, (1 - a) / n]);
}

export function passaBassi(x: Float32Array, fs: number, taglio: number, q = 0.707): Float32Array {
  const w = (2 * Math.PI * taglio) / fs;
  const [c, a] = [Math.cos(w), Math.sin(w) / (2 * q)];
  const n = 1 + a;
  return biquad(x, [(1 - c) / 2 / n, (1 - c) / n, (1 - c) / 2 / n, (-2 * c) / n, (1 - a) / n]);
}

/** Come si sente dagli altoparlanti dell'iPad: sotto i 180 Hz quasi nulla. */
export const daIPad = (x: Float32Array, fs: number): Float32Array => passaAlti(passaAlti(x, fs, 180), fs, 150);

/** Volume percepito (LUFS, norma BS.1770 senza soglia): la voce in tv sta a -23, una canzone attorno a -14. */
export function volume(canali: readonly Float32Array[], fs: number): number {
  let e = 0;
  for (const c of canali) {
    // rialzo degli acuti dovuto alla testa, poi via i bassissimi
    const K = Math.tan((Math.PI * 1681.974) / fs);
    const [Vh, Q] = [10 ** (3.99984 / 20), 0.70717];
    const Vb = Vh ** 0.49966677;
    const n = 1 + K / Q + K * K;
    const a = biquad(c, [(Vh + (Vb * K) / Q + K * K) / n, (2 * (K * K - Vh)) / n, (Vh - (Vb * K) / Q + K * K) / n, (2 * (K * K - 1)) / n, (1 - K / Q + K * K) / n]);
    const y = passaAlti(a, fs, 38.135, 0.5003);
    e += y.reduce((s, v) => s + v * v, 0) / y.length;
  }
  return -0.691 + 10 * Math.log10(e + 1e-12);
}

export const picco = (x: Float32Array): number => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
export const media = (x: Float32Array): number => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

/** Come varia la forza del suono nel tempo, 500 valori al secondo. */
export function respiro(x: Float32Array, fs: number): Float32Array {
  const e = passaBassi(passaBassi(x.map(Math.abs), fs, 90), fs, 90);
  const passo = fs / 500;
  return Float32Array.from({ length: Math.floor(x.length / passo) }, (_, i) => e[Math.floor(i * passo)]!);
}

/** I colpi al secondo che si sentono di più, tra 5 e 45, e quanto il suono "batte" (0 = liscio, oltre 0,5 = colpi netti). */
export function ritmo(x: Float32Array, fs: number): { colpi: number; batte: number; forze: (hz: number) => number } {
  const r = respiro(x, fs);
  const m = r.reduce((a, b) => a + b, 0) / r.length;
  const n = 2 ** Math.floor(Math.log2(r.length)) * 4;
  const lungo = n / 4;
  const re = new Float64Array(n);
  const im = new Float64Array(n);
  for (let i = 0; i < lungo; i++) re[i] = (r[i]! - m) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / lungo));
  fft(re, im);
  const forza = (hz: number) => {
    const k = Math.round((hz * n) / 500);
    let f = 0;
    for (let j = k - 3; j <= k + 3; j++) f = Math.max(f, Math.hypot(re[j] ?? 0, im[j] ?? 0));
    return (f / (lungo / 4)) / (m || 1);
  };
  let [colpi, alto] = [0, 0];
  for (let k = Math.ceil((5 * n) / 500); k < (45 * n) / 500; k++) {
    const f = Math.hypot(re[k]!, im[k]!);
    if (f > alto) [colpi, alto] = [(k * 500) / n, f];
  }
  return { colpi, batte: forza(colpi), forze: forza };
}

/** Scatti: punti in cui il suono si spezza. Un colpo vero ha rumore anche prima e dopo; uno scatto è solo, tra due momenti molto più calmi. */
export function scatti(x: Float32Array): number {
  const d = new Float32Array(x.length);
  // terza differenza: enorme solo dove c'è un salto
  for (let i = 3; i < x.length; i++) d[i] = Math.abs(x[i]! - 3 * x[i - 1]! + 3 * x[i - 2]! - x[i - 3]!);
  let quanti = 0;
  for (let i = 60; i < x.length - 60; i++) {
    if (d[i]! < 0.02) continue;
    let attorno = 0;
    for (let k = 7; k < 60; k++) attorno = Math.max(attorno, d[i - k]!, d[i + k]!);
    if (d[i]! > attorno * 6) {
      quanti++;
      i += 60;
    }
  }
  return quanti;
}
