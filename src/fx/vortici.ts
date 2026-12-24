import * as THREE from 'three/webgpu';

/** Lato del cubo di rumore, in punti: si ripete all'infinito in tutte le direzioni. */
const N = 32;

/** Rumore che si ripete: un numero a caso in ogni nodo della maglia, raccordato in modo morbido. */
function maglia(celle: number, seme: number): (x: number, y: number, z: number) => number {
  const v = Float32Array.from({ length: celle ** 3 }, (_, i) => {
    let h = Math.imul(i + 1 + seme * 7919, 0x2c1b3c6d);
    h = Math.imul(h ^ (h >>> 15), 0x297a2d39);
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  });
  const s = (t: number) => t * t * (3 - 2 * t);
  return (x, y, z) => {
    const [a, b, c] = [x * celle, y * celle, z * celle];
    const [i, j, k] = [Math.floor(a), Math.floor(b), Math.floor(c)];
    const [u, w, t] = [s(a - i), s(b - j), s(c - k)];
    const l = (di: number, dj: number, dk: number) => v[(((k + dk) % celle) * celle + ((j + dj) % celle)) * celle + ((i + di) % celle)]!;
    const riga = (dj: number, dk: number) => l(0, dj, dk) * (1 - u) + l(1, dj, dk) * u;
    return (riga(0, 0) * (1 - w) + riga(1, 0) * w) * (1 - t) + (riga(0, 1) * (1 - w) + riga(1, 1) * w) * t;
  };
}

/** Grumi di una nuvola, da 0 a 1 con media un mezzo: tre grandezze sommate. */
export function grumi(): Float32Array {
  const strati = [[4, 0.55], [8, 0.29], [16, 0.16]].map(([celle, peso], i) => [maglia(celle!, i + 1), peso!] as const);
  const v = new Float32Array(N ** 3);
  let [basso, alto] = [1, 0];
  for (let k = 0, i = 0; k < N; k++) for (let j = 0; j < N; j++) for (let x = 0; x < N; x++, i++) {
    let somma = 0;
    for (const [f, peso] of strati) somma += f(x / N, j / N, k / N) * peso;
    v[i] = somma;
    basso = Math.min(basso, somma);
    alto = Math.max(alto, somma);
  }
  return v.map((x) => (x - basso) / (alto - basso));
}

/** Immagine a tre dimensioni: quanto è fitto (rosso) e verso dove lo diventa di più (verde, blu, trasparenza). */
export function vortici(): THREE.Data3DTexture {
  const v = grumi();
  const byte = new Uint8Array(N ** 3 * 4);
  const l = (x: number, y: number, z: number) => v[(((z + N) % N) * N + ((y + N) % N)) * N + ((x + N) % N)]!;
  for (let k = 0, i = 0; k < N; k++) for (let j = 0; j < N; j++) for (let x = 0; x < N; x++, i += 4) {
    const verso = [l(x + 1, j, k) - l(x - 1, j, k), l(x, j + 1, k) - l(x, j - 1, k), l(x, j, k + 1) - l(x, j, k - 1)];
    byte[i] = Math.round(l(x, j, k) * 255);
    verso.forEach((d, a) => (byte[i + 1 + a] = Math.round(Math.min(1, Math.max(0, d * 1.6 + 0.5)) * 255)));
  }
  const t = new THREE.Data3DTexture(byte, N, N, N);
  t.format = THREE.RGBAFormat;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.name = 'vortici';
  t.needsUpdate = true;
  return t;
}
