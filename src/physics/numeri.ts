/** Piccole funzioni usate da tutta la fisica. */
export const GRAVITA = 9.81;

export const limita = (x: number, min: number, max: number): number => (x < min ? min : x > max ? max : x);
export const mescola = (a: number, b: number, k: number): number => a + (b - a) * k;

/** Passaggio graduale da 0 a 1 quando x va da a a b. */
export function gradino(x: number, a: number, b: number): number {
  const t = limita((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Come `gradino` ma ancora più dolce, da 0 a 1: per portelli, pieghe e bracci che partono e si fermano piano. */
export const morbido = (t: number): number => {
  const x = limita(t, 0, 1);
  return x * x * x * (x * (x * 6 - 15) + 10);
};

/** Avvicina `x` a `meta` con costante di tempo `tau`: il risultato non dipende dalla lunghezza del passo. */
export const insegui = (x: number, meta: number, tau: number, dt: number): number => (tau <= 0 ? meta : meta + (x - meta) * Math.exp(-dt / tau));

/** Avvicina `x` a `meta` senza superare una certa velocità. */
export const avvicina = (x: number, meta: number, massimo: number): number => x + limita(meta - x, -massimo, massimo);

/** Riporta un angolo tra -π e π. */
export const angolo = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** Numero casuale ripetibile tra 0 e 1, legato a un intero e a un seme. */
export function caso(n: number, seme: number): number {
  let h = Math.imul(n ^ (seme * 374761393), 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Rumore morbido lungo una linea, tra -1 e 1. */
export function rumore1(x: number, seme: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * f * (f * (f * 6 - 15) + 10);
  return mescola(caso(i, seme), caso(i + 1, seme), u) * 2 - 1;
}
