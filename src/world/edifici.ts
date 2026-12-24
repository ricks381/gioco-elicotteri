import { Cantiere, pasta, type Pasta, type V3 } from './cantiere';
import type { Luce } from './luci';

/** Colori e superfici usati in tutto il mondo. */
export const P = {
  cemento: pasta('cemento', '#a8a59d'),
  cementoScuro: pasta('cemento', '#7f7c75'),
  piazzola: pasta('cemento', '#706e69'),
  asfalto: pasta('asfalto', '#5c5c5f'),
  asfaltoVecchio: pasta('asfalto', '#737270'),
  lamiera: pasta('lamiera', '#a9b0ad'),
  lamieraScura: pasta('lamiera', '#5f6b70'),
  verde: pasta('lamiera', '#5d6b56'),
  bianco: pasta('vernice', '#e4e2da'),
  grigio: pasta('vernice', '#8d9295'),
  scuro: pasta('vernice', '#2b2f32'),
  acciaio: pasta('metallo', '#9aa0a3'),
  rosso: pasta('vernice', '#a8291e'),
  arancio: pasta('vernice', '#d0601c'),
  giallo: pasta('vernice', '#d8a016'),
  vetro: pasta('vetro', '#101418'),
  gomma: pasta('gomma', '#1a1a1b'),
  legno: pasta('legno', '#b59a7a'),
  legnoScuro: pasta('legno', '#7a624c'),
  pietra: pasta('pietra', '#c2b8a3'),
  tegole: pasta('tegole', '#d98a63'),
  intonaco: pasta('intonaco', '#e9e2d2'),
  segno: pasta('segno', '#f1efe6'),
  segnoGiallo: pasta('segno', '#c98f14'),
  lampada: pasta('luce', '#fff0cf'),
} as const;

/** Interni: più scuri, perché la luce del cielo ci arriva poco. */
const DENTRO = pasta('lamiera', '#4a4f4c');
const PAVIMENTO = pasta('cemento', '#6d6a64');

export const LATI = { s: 0, e: Math.PI / 2, n: Math.PI, o: -Math.PI / 2 } as const;

/** Lavora su una facciata: x lungo il muro, z verso l'esterno, y dal basso. */
export function facciata(c: Cantiere, l: number, p: number, lato: keyof typeof LATI, f: (largo: number) => void): void {
  const lungo = lato === 's' || lato === 'n';
  const fuori = (lungo ? p : l) / 2;
  const g = LATI[lato];
  c.in({ x: Math.sin(g) * fuori, z: Math.cos(g) * fuori, giro: g }, () => f(lungo ? l : p));
}

/** Finestra con telaio, davanzale e, volendo, persiane aperte. (x, y) = centro del bordo in basso. `accesa` da 0 a 1 = quanto brilla la notte. */
export function finestra(c: Cantiere, x: number, y: number, l: number, a: number, telaio: Pasta, accesa: number, persiane: Pasta | null = null): void {
  c.in({ x, y }, () => {
    const vetro: Pasta = { strato: pasta('finestra').strato, rgb: [accesa * 255, 0, 0] };
    c.faccia([[-l / 2, 0, 0.025], [l / 2, 0, 0.025], [l / 2, a, 0.025], [-l / 2, a, 0.025]], vetro);
    const t = 0.07;
    for (const [w, h, ox, oy] of [[l + t * 2, t, 0, -t], [l + t * 2, t, 0, a], [t, a, -l / 2 - t / 2, 0], [t, a, l / 2 + t / 2, 0], [0.045, a, 0, 0]] as const) c.scatola(w, h, 0.07, telaio, { x: ox, y: oy, z: 0.035, senza: 'sn' });
    c.scatola(l + 0.34, 0.06, 0.2, P.pietra, { y: -t - 0.06, z: 0.1, senza: 'n' });
    if (persiane) for (const k of [-1, 1]) c.scatola(l / 2 + 0.02, a + 0.08, 0.045, persiane, { x: k * (l * 0.75 + 0.1), y: -0.04, z: 0.03, senza: 'sn' });
  });
}

export function porta(c: Cantiere, x: number, l: number, a: number, anta: Pasta, stipite: Pasta = P.pietra): void {
  c.in({ x }, () => {
    c.scatola(l, a, 0.05, anta, { z: 0.02, senza: 'sn' });
    c.scatola(0.16, a, 0.12, stipite, { x: -l / 2 - 0.08, z: 0.06, senza: 'sn' });
    c.scatola(0.16, a, 0.12, stipite, { x: l / 2 + 0.08, z: 0.06, senza: 'sn' });
    c.scatola(l + 0.5, 0.2, 0.14, stipite, { y: a, z: 0.07, senza: 'n' });
    c.scatola(l + 0.6, 0.14, 0.45, P.pietra, { y: -0.02, z: 0.22, senza: 'sn' });
  });
}

/** Fila di finestre a passo regolare su ogni piano. */
export function finestrature(c: Cantiere, largo: number, piani: readonly number[], passo: number, l: number, a: number, telaio: Pasta, caso: () => number, persiane: Pasta | null = null, salta: (i: number, piano: number) => boolean = () => false): void {
  const n = Math.max(1, Math.floor((largo - 0.8) / passo));
  piani.forEach((y, piano) => {
    for (let i = 0; i < n; i++) if (!salta(i, piano)) finestra(c, (i - (n - 1) / 2) * passo, y, l, a, telaio, caso() < 0.45 ? 0.3 + caso() * 0.7 : 0, persiane);
  });
}

/** Lampione: palo, braccio e alone. */
export function lampione(c: Cantiere, luci: Luce[], x: number, z: number, giro: number, alto = 6.5, y = 0): void {
  c.in({ x, y, z, giro }, () => {
    c.tubo([0, 0, 0], [0, alto, 0], 0.08, P.grigio, 6, 0.05);
    c.tubo([0, alto - 0.1, 0], [0, alto + 0.25, 1.3], 0.04, P.grigio, 5);
    c.scatola(0.2, 0.1, 0.55, P.grigio, { y: alto + 0.2, z: 1.5, senza: '' });
    c.faccia([[-0.08, alto + 0.195, 1.28], [0.08, alto + 0.195, 1.28], [0.08, alto + 0.195, 1.72], [-0.08, alto + 0.195, 1.72]], P.lampada);
    const p = c.punto(0, alto + 0.12, 1.5);
    luci.push({ x: p.x, y: p.y, z: p.z, colore: '#ffcf8a', grande: 1.5 });
  });
}

/** Piazzola con la H: cerchio giallo, lettera bianca, luci verdi sul bordo. */
export function piazzolaH(c: Cantiere, luci: Luce[], raggio: number, y: number, fondo: Pasta | null, nLuci = 12): void {
  const h = 0.012;
  if (fondo) c.corona(0, raggio, y, fondo, 40);
  c.corona(raggio * 0.86, raggio * 0.9, y + h, P.segnoGiallo, 48);
  const s = raggio * 0.36;
  const g = raggio * 0.09;
  for (const k of [-1, 1]) c.lastra(k * s * 0.62 - g, -s, k * s * 0.62 + g, s, y + h, P.segno);
  c.lastra(-s * 0.62 + g, -g, s * 0.62 - g, g, y + h, P.segno);
  for (let i = 0; i < nLuci; i++) {
    const a = (i / nLuci) * 2 * Math.PI;
    const [x, z] = [Math.cos(a) * raggio * 0.96, Math.sin(a) * raggio * 0.96];
    c.tornito([[0.11, 0], [0.11, 0.05], [0.05, 0.09], [0.001, 0.1]], P.segnoGiallo, 6, { x, y, z });
    const p = c.punto(x, y + 0.14, z);
    luci.push({ x: p.x, y: p.y, z: p.z, colore: '#5dff86', grande: 0.45, giorno: true });
  }
}

/** Serbatoio orizzontale su due selle. */
export function serbatoio(c: Cantiere, lungo: number, r: number, col: Pasta, fascia: Pasta): void {
  const y = r + 0.7;
  const anello = (x: number, q: number): V3[] => Array.from({ length: 20 }, (_, j) => {
    const t = (j / 20) * 2 * Math.PI;
    return [x, y + Math.sin(t) * q, Math.cos(t) * q];
  });
  const h = lungo / 2;
  c.loft([anello(-h - r * 0.42, 0.01), anello(-h - r * 0.36, r * 0.45), anello(-h - r * 0.2, r * 0.8), anello(-h, r), anello(-h * 0.2, r), anello(h * 0.2, r), anello(h, r), anello(h + r * 0.2, r * 0.8), anello(h + r * 0.36, r * 0.45), anello(h + r * 0.42, 0.01)].reverse(), (i) => (i === 4 ? fascia : col));
  for (const k of [-0.6, 0.6]) c.scatola(0.4, y - r * 0.55, r * 1.5, P.cemento, { x: k * h });
  c.tubo([0, y + r - 0.05, 0], [0, y + r + 0.25, 0], 0.3, P.acciaio, 10, 0.3, true);
  c.tubo([h * 0.8, y - r + 0.1, r * 0.3], [h * 0.8, 0.2, r * 0.3], 0.07, P.rosso, 6);
  c.urto(lungo + r, y + r, r * 2);
}

/** Baracca, ufficio o casermetta con il tetto piano. */
export function palazzina(c: Cantiere, l: number, a: number, p: number, muro: Pasta, telaio: Pasta, caso: () => number, piani = Math.max(1, Math.floor(a / 3.2)), porte: Partial<Record<keyof typeof LATI, number>> = { s: 0 }): void {
  c.scatola(l, a, p, muro, { senza: 'sa', urto: true });
  c.lastra(-l / 2, -p / 2, l / 2, p / 2, a - 0.25, P.cementoScuro);
  for (const lato of ['s', 'n', 'e', 'o'] as const) {
    facciata(c, l, p, lato, (largo) => {
      c.scatola(largo + 0.24, 0.35, 0.3, P.cemento, { y: a - 0.1, z: -0.03, senza: '' });
      const dove = porte[lato];
      if (dove !== undefined) porta(c, dove, 1.2, 2.25, P.scuro, telaio);
      const n = Math.max(1, Math.floor((largo - 0.8) / 2.6));
      finestrature(c, largo, Array.from({ length: piani }, (_, i) => 1 + i * 3.2), 2.6, 1.35, 1.35, telaio, caso, null, (i, piano) => piano === 0 && dove !== undefined && Math.abs((i - (n - 1) / 2) * 2.6 - dove) < 1.6);
    });
  }
  c.scatola(1.6, 0.9, 1.2, P.grigio, { x: l * 0.22, y: a - 0.25, z: -p * 0.1 });
}

/** Hangar ad arco aperto a sud: ci si entra. Luce interna, larghezza e profondità in metri. */
export function hangar(c: Cantiere, luci: Luce[], l: number, a: number, p: number, guscio: Pasta, porte: Pasta, apertura: number, vano: number): void {
  const n = 18;
  const muro = a * 0.5;
  // profilo: muri dritti e volta a mezza ellisse
  const giro = (dx: number, dy: number): [number, number][] => [
    [l / 2 + dx, 0],
    ...Array.from({ length: n + 1 }, (_, i): [number, number] => {
      const t = (i / n) * Math.PI;
      return [Math.cos(t) * (l / 2 + dx), muro + Math.sin(t) * (a - muro + dy)];
    }),
    [-l / 2 - dx, 0],
  ];
  const fuori = giro(0, 0);
  const dentro = giro(-0.35, -0.35);
  const z = p / 2;
  c.loft([-z, 0, z].map((k) => fuori.map(([x, y]): V3 => [x, y, k])), guscio, false);
  c.loft([z, 0, -z].map((k) => dentro.map(([x, y]): V3 => [x, y, k])), DENTRO, false);
  // centine
  for (let k = -z + 0.6; k <= z - 0.4; k += (p - 1) / 6) {
    const r1 = giro(-0.35, -0.35);
    const r2 = giro(-0.8, -0.8);
    for (let i = 0; i < r1.length - 1; i++) {
      const [b, d, e, f] = [r1[i]!, r1[i + 1]!, r2[i]!, r2[i + 1]!];
      c.faccia([[b[0], b[1], k + 0.12], [d[0], d[1], k + 0.12], [f[0], f[1], k + 0.12], [e[0], e[1], k + 0.12]], P.lamieraScura);
      c.faccia([[e[0], e[1], k], [f[0], f[1], k], [d[0], d[1], k], [b[0], b[1], k]], P.lamieraScura);
      c.faccia([[e[0], e[1], k + 0.12], [f[0], f[1], k + 0.12], [f[0], f[1], k], [e[0], e[1], k]], P.lamieraScura);
    }
  }
  // fondo chiuso e frontone sopra il vano
  const fondo = fuori.map(([x, y]): V3 => [x, y, -z]);
  c.faccia([...fondo].reverse(), guscio);
  c.faccia(dentro.map(([x, y]): V3 => [x, y, -z + 0.2]), DENTRO);
  for (const [q, verso] of [[z, 1], [z - 0.3, -1]] as const) {
    for (let i = 0; i < n; i++) {
      const [b, d] = [fuori[i + 1]!, fuori[i + 2]!];
      const s = (x: number) => Math.min(apertura / 2, Math.max(-apertura / 2, x));
      // tra l'arco e l'architrave, e i due fianchi accanto al vano
      const pezzi: V3[][] = [[[b[0], b[1], q], [d[0], d[1], q], [s(d[0]), Math.min(vano, d[1]), q], [s(b[0]), Math.min(vano, b[1]), q]]];
      for (const f of pezzi) c.faccia(verso > 0 ? f : [...f].reverse(), verso > 0 ? guscio : DENTRO);
    }
    for (const k of [-1, 1]) {
      const f: V3[] = [[k * apertura / 2, 0, q], [k * l / 2, 0, q], [k * l / 2, muro, q], [k * apertura / 2, Math.min(vano, muro), q]];
      c.faccia((k > 0) === (verso > 0) ? f : [...f].reverse(), verso > 0 ? guscio : DENTRO);
    }
  }
  // architrave, binari e ante scorrevoli raccolte ai lati
  c.scatola(l + 1, 0.5, 0.7, P.lamieraScura, { y: vano, z: z + 0.35, senza: '' });
  const anta = apertura / 6;
  for (const k of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = k * (apertura / 2 + anta * 0.42 + i * 0.25);
      c.scatola(anta, vano, 0.12, porte, { x, z: z + 0.12 + i * 0.18 });
      c.scatola(0.12, vano, 0.2, P.lamieraScura, { x: x - k * anta * 0.5, z: z + 0.12 + i * 0.18 });
    }
    c.urto(anta * 1.2, vano, 0.7, { x: k * (apertura / 2 + anta * 0.6), z: z + 0.3 });
  }
  c.lastra(-l / 2 + 0.3, -z + 0.2, l / 2 - 0.3, z, 0.07, PAVIMENTO);
  // corsia dipinta e lampade sotto la volta
  for (const k of [-1, 1]) c.lastra(k * apertura * 0.4 - 0.08, -z + 2, k * apertura * 0.4 + 0.08, z, 0.08, P.segnoGiallo);
  for (let i = -1; i <= 1; i++) {
    for (const k of [-0.3, 0.3]) {
      const y = muro + (a - muro) * Math.sqrt(1 - (k * 2) ** 2) - 0.9;
      c.scatola(0.4, 0.12, 1.6, P.grigio, { x: k * l, y, z: (i * p) / 3.4, senza: 's' });
      c.faccia([[k * l - 0.15, y - 0.01, (i * p) / 3.4 - 0.75], [k * l + 0.15, y - 0.01, (i * p) / 3.4 - 0.75], [k * l + 0.15, y - 0.01, (i * p) / 3.4 + 0.75], [k * l - 0.15, y - 0.01, (i * p) / 3.4 + 0.75]], P.lampada);
      const q = c.punto(k * l, y - 0.1, (i * p) / 3.4);
      luci.push({ x: q.x, y: q.y, z: q.z, colore: '#ffe9c0', grande: 1.4 });
    }
  }
  // scaffali, banchi e casse lungo le pareti
  for (let i = 0; i < 4; i++) {
    c.in({ x: -l / 2 + 1.1, z: -z + 3 + i * 3.2 }, () => {
      for (const y of [0.1, 1, 1.9]) c.scatola(0.9, 0.05, 2.6, P.acciaio, { y, senza: '' });
      for (const [q, w] of [[0.4, 1.2], [-0.4, 1.2]] as const) c.scatola(0.06, 2.5, 0.06, P.arancio, { x: q, z: w });
      c.scatola(0.7, 0.55, 0.9, P.legno, { y: 0.15, z: -0.7 });
      c.scatola(0.6, 0.4, 0.7, P.verde, { y: 1.05, z: 0.5 });
      c.scatola(0.6, 0.6, 0.8, P.legnoScuro, { y: 1.95, z: -0.2 });
    });
  }
  c.in({ x: l / 2 - 1.3, z: -z + 6 }, () => {
    c.scatola(1, 0.08, 6, P.legno, { y: 0.9, senza: '' });
    for (const k of [-2.6, 0, 2.6]) c.scatola(0.8, 0.9, 0.5, P.rosso, { z: k });
    c.scatola(0.4, 0.35, 0.5, P.grigio, { y: 0.98, z: 1.5 });
  });
  // muri e tetto per gli urti: dentro si sta davvero
  c.urto(0.5, muro, p, { x: -l / 2 + 0.2 });
  c.urto(0.5, muro, p, { x: l / 2 - 0.2 });
  c.urto(l, a, 0.5, { z: -z + 0.1 });
  for (let i = 0; i < 6; i++) {
    const [u, v] = [(i / 6) * Math.PI, ((i + 1) / 6) * Math.PI];
    const q = (t: number) => [Math.cos(t) * (l / 2), muro + Math.sin(t) * (a - muro)] as const;
    const [b, d] = [q(u), q(v)];
    c.urtoStorto([(b[0] + d[0]) / 2, (b[1] + d[1]) / 2, 0], [Math.hypot(b[0] - d[0], b[1] - d[1]) / 2, 0.15, p / 2], Math.atan2(b[1] - d[1], b[0] - d[0]));
  }
  c.urto(l, a - vano - 0.5, 0.5, { y: vano, z: z - 0.1 });
}
