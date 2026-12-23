import { CONFIG } from '../config';
import { caso, gradino, limita, rumore1 } from '../physics/numeri';
import type { Rilievo } from './rilievo';

export interface Albero {
  x: number;
  y: number;
  z: number;
  /** 0 = cipresso, 1 = quercia. */
  tipo: 0 | 1;
  altezza: number;
  giro: number;
}

export interface MappaSuolo {
  lato: number;
  /** Quattro valori per punto: strada, ombra degli alberi, campo coltivato, bosco. */
  dati: Uint8Array;
  /** Un valore per punto: quale coltura. */
  colture: Uint8Array;
  alberi: Albero[];
}

type P = [number, number];

/** Strade bianche: dal campo di volo alle due piazzole e verso le colline. */
const STRADE: P[][] = [
  [[60, 38], [60, 130], [-40, 260], [-260, 420], [-560, 520], [-1000, 610], [-1500, 900], [-2300, 1050]],
  [[60, 130], [190, 280], [420, 430], [700, 520], [950, 640], [1300, 760], [1750, 700], [2400, 900]],
  [[-40, 260], [-210, 60], [-330, -180], [-470, -420], [-600, -560], [-660, -680], [-640, -740]],
  [[190, 280], [330, 60], [440, -240], [620, -560], [930, -820], [1300, -1300], [1500, -2300]],
];

/** Curva morbida che passa per i punti dati. */
function curva(p: P[]): P[] {
  const esce: P[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const [a, b, c, d] = [p[Math.max(0, i - 1)]!, p[i]!, p[i + 1]!, p[Math.min(p.length - 1, i + 2)]!];
    for (let k = 0; k < 16; k++) {
      const t = k / 16;
      const f = (n: 0 | 1) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3);
      esce.push([f(0), f(1)]);
    }
  }
  esce.push(p.at(-1)!);
  return esce;
}

/** Dipinge sul terreno strade, campi e boschi e decide dove crescono gli alberi. */
export function creaMappaSuolo(rilievo: Rilievo): MappaSuolo {
  const c = CONFIG.terreno;
  const n = c.pixelMappa;
  const passo = rilievo.lato / n;
  const dati = new Uint8Array(n * n * 4);
  const colture = new Uint8Array(n * n);
  const metri = (i: number) => (i + 0.5) * passo - rilievo.lato / 2;
  const pixel = (m: number) => Math.floor((m + rilievo.lato / 2) / passo);

  // --- strade
  const strade = STRADE.map(curva);
  for (const s of strade) {
    for (let i = 0; i < s.length - 1; i++) {
      const [a, b] = [s[i]!, s[i + 1]!];
      const largo = 9;
      for (let r = Math.max(0, pixel(Math.min(a[1], b[1]) - largo)); r <= Math.min(n - 1, pixel(Math.max(a[1], b[1]) + largo)); r++) {
        for (let q = Math.max(0, pixel(Math.min(a[0], b[0]) - largo)); q <= Math.min(n - 1, pixel(Math.max(a[0], b[0]) + largo)); q++) {
          const [x, z] = [metri(q), metri(r)];
          const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
          const t = limita(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz), 0, 1);
          const d = Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
          const k = (r * n + q) * 4;
          dati[k] = Math.max(dati[k]!, 255 * (1 - gradino(d, 1.4, 4.6)));
        }
      }
    }
  }

  // --- campi: poligoni irregolari, ognuno con la sua tinta (0 = prato incolto)
  const maglia = 170;
  const memoria = new Map<number, [number, number, number]>();
  const centri = (i: number, j: number): [number, number, number] => {
    const s = i * 911 + j * 3571;
    let c = memoria.get(s);
    if (!c) memoria.set(s, (c = [(i + 0.15 + 0.7 * caso(s, 21)) * maglia, (j + 0.15 + 0.7 * caso(s, 22)) * maglia, caso(s, 23)]));
    return c;
  };
  const bosco = new Float32Array(n * n);
  // quota e pendenza sfumate tra un nodo e l'altro: senza, i bordi in collina verrebbero a gradini
  const nodi = rilievo.celle + 1;
  const pendenze = new Float32Array(nodi * nodi);
  for (let r = 0; r < nodi; r++) {
    for (let q = 0; q < nodi; q++) {
      const quota = (a: number, b: number) => rilievo.griglia[limita(a, 0, nodi - 1) * nodi + limita(b, 0, nodi - 1)]!;
      pendenze[r * nodi + q] = 1 / Math.hypot((quota(r, q + 1) - quota(r, q - 1)) / (2 * rilievo.passo), 1, (quota(r + 1, q) - quota(r - 1, q)) / (2 * rilievo.passo));
    }
  }
  const sfuma = (v: ArrayLike<number>, a: number, b: number): number => {
    const [i, j] = [Math.min(nodi - 2, a | 0), Math.min(nodi - 2, b | 0)];
    const [u, w] = [a - i, b - j];
    const k = i * nodi + j;
    return (v[k]! * (1 - w) + v[k + 1]! * w) * (1 - u) + (v[k + nodi]! * (1 - w) + v[k + nodi + 1]! * w) * u;
  };
  for (let r = 0; r < n; r++) {
    for (let q = 0; q < n; q++) {
      const [x, z] = [metri(q), metri(r)];
      const k = r * n + q;
      const [gr, gq] = [((r + 0.5) * rilievo.celle) / n, ((q + 0.5) * rilievo.celle) / n];
      const h = sfuma(rilievo.griglia, gr, gq);
      const ny = sfuma(pendenze, gr, gq);
      const centro = Math.hypot(x / 1.3, z);
      let d1 = Infinity;
      let d2 = Infinity;
      let tinta = 0;
      const [ci, cj] = [Math.floor(x / maglia), Math.floor(z / maglia)];
      for (let i = ci - 1; i <= ci + 1; i++) {
        for (let j = cj - 1; j <= cj + 1; j++) {
          const [px, pz, t] = centri(i, j);
          const d = Math.hypot(px - x, pz - z);
          if (d < d1) (d2 = d1), (d1 = d), (tinta = t);
          else if (d < d2) d2 = d;
        }
      }
      const piano = tinta < 0.25 ? 0 : gradino(ny, 0.955, 0.985) * (1 - gradino(h, 70, 130)) * gradino(centro, 250, 300);
      dati[k * 4 + 2] = 255 * piano * limita((d2 - d1) / 14, 0, 1);
      colture[k] = 255 * limita((tinta - 0.25) / 0.75, 0, 1);
      // boschi: macchie irregolari sui pendii, siepi rade lungo i campi
      const macchia = rumore1(x / 310 + 0.35 * rumore1(z / 90, 5), 61) + rumore1(z / 270 + 0.3 * rumore1(x / 120, 6), 62) + 0.5 * rumore1((x + z) / 150, 63);
      const pendio = gradino(1 - ny, 0.004, 0.03) * (1 - gradino(1 - ny, 0.2, 0.32));
      bosco[k] = gradino(macchia, 1.28, 1.42) * pendio * gradino(centro, 330, 480) * (1 - gradino(h, 260, 420));
      dati[k * 4 + 3] = bosco[k]! * 255;
    }
  }

  // --- alberi
  const alberi: Albero[] = [];
  const libero = (x: number, z: number): boolean => {
    if (Math.hypot(x / 1.3, z) < 290 || Math.max(Math.abs(x), Math.abs(z)) > rilievo.lato / 2 - 30) return false;
    if (rilievo.spianate.some((s) => Math.hypot(x - s.x, z - s.z) < s.raggio + 22)) return false;
    const k = (pixel(z) * n + pixel(x)) * 4;
    return dati[k]! < 10;
  };
  const pianta = (x: number, z: number, tipo: 0 | 1, s: number): void => {
    alberi.push({ x, y: rilievo.altezza(x, z), z, tipo, altezza: tipo === 0 ? 9 + 6 * caso(s, 71) : 6 + 5 * caso(s, 71), giro: caso(s, 72) * 6.28 });
  };
  for (let s = 0; s < 300000 && alberi.length < c.alberi; s++) {
    const x = (caso(s, 73) - 0.5) * rilievo.lato;
    const z = (caso(s, 74) - 0.5) * rilievo.lato;
    const b = bosco[pixel(z) * n + pixel(x)] ?? 0;
    if (caso(s, 75) < b + 0.0016 && libero(x, z)) pianta(x, z, caso(s, 76) < 0.12 ? 0 : 1, s);
  }
  // filari di cipressi lungo le prime due strade
  for (const [numero, strada] of strade.slice(0, 2).entries()) {
    let corsa = 0;
    for (let i = 1; i < strada.length; i++) {
      const [a, b] = [strada[i - 1]!, strada[i]!];
      const lungo = Math.hypot(b[0] - a[0], b[1] - a[1]);
      corsa += lungo;
      if (corsa < 21) continue;
      corsa = 0;
      const [nx, nz] = [-(b[1] - a[1]) / lungo, (b[0] - a[0]) / lungo];
      for (const lato of [-1, 1]) if (libero(b[0] + nx * 8 * lato, b[1] + nz * 8 * lato)) pianta(b[0] + nx * 8 * lato, b[1] + nz * 8 * lato, 0, 90000 + i * 2 + lato + numero * 5000);
    }
  }
  // macchia scura a terra: da lontano sostituisce l'ombra degli alberi
  for (const a of alberi) {
    const raggio = a.tipo === 0 ? 3.2 : a.altezza * 0.62;
    const [cx, cz] = [a.x + a.altezza * 0.12, a.z - a.altezza * 0.3];
    for (let r = pixel(cz - raggio * 1.5); r <= pixel(cz + raggio * 1.5); r++) {
      for (let q = pixel(cx - raggio * 1.5); q <= pixel(cx + raggio * 1.5); q++) {
        if (r < 0 || q < 0 || r >= n || q >= n) continue;
        const k = (r * n + q) * 4 + 1;
        dati[k] = Math.max(dati[k]!, 255 * (1 - gradino(Math.hypot(metri(q) - cx, metri(r) - cz), raggio * 0.5, raggio * 1.5)));
      }
    }
  }
  return { lato: n, dati, colture, alberi };
}
