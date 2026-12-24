import { Cantiere, dado, pasta, type Pasta, type V3 } from './cantiere';
import { AUTO } from './aeroporto';
import { facciata, finestra, finestrature, lampione, P, porta } from './edifici';
import { LUOGHI } from './luoghi';
import type { Luce } from './luci';
import { berlina, furgone, utilitaria } from './mezzi';
import type { Rilievo } from './rilievo';
import { fitta } from './strade';

const { x: X, z: Z } = LUOGHI.paese;
const MURI = ['#e3cfa4', '#d9b27c', '#c98f63', '#e8dcc3', '#d8a48c', '#ccb898', '#e6c9a0', '#bf7e5a', '#efe6d4', '#d6bfa0'].map((c) => pasta('intonaco', c));
const TETTI = ['#c4714c', '#b5623f', '#cc8560', '#a95c42'].map((c) => pasta('tegole', c));
const PERSIANE = ['#3f5a44', '#5b4634', '#6d7a72', '#2f4a5a', '#7a3b2c'].map((c) => pasta('legno', c));
const PIETRA = pasta('pietra', '#b3a78f');
const SELCIATO = pasta('ciottoli', '#8f8879');
const MARMO = pasta('intonaco', '#ded8cb');

/** Vie del paese, rispetto alla piazza. Le due estremità sono quelle da cui arrivano le strade di fuori. */
const VIE: { punti: [number, number][]; mezza: number; selciato: boolean; case: number }[] = [
  { punti: [[-120, -60], [-86, -18], [-48, 24], [0, 28], [62, 30], [120, 60]], mezza: 3.4, selciato: false, case: 20 },
  { punti: [[-120, -60], [-88, -80], [-40, -88], [20, -86], [72, -72], [106, -36], [114, 10], [120, 60]], mezza: 2.7, selciato: true, case: 14 },
  { punti: [[-86, -18], [-98, 32], [-74, 78], [-20, 98], [42, 94], [92, 84], [120, 60]], mezza: 2.7, selciato: true, case: 20 },
  { punti: [[-40, -88], [-37, -50], [-35, -10], [-48, 24], [-44, 60], [-46, 90]], mezza: 2.1, selciato: true, case: 8 },
  { punti: [[46, -80], [40, -44], [35, -4], [36, 29], [39, 62], [42, 94]], mezza: 2.1, selciato: true, case: 8 },
];

interface Pianta {
  x: number;
  z: number;
  giro: number;
  l: number;
  p: number;
}

/** Due rettangoli girati si toccano, con `aria` metri in mezzo? */
function tocca(a: Pianta, b: Pianta, aria: number): boolean {
  const angoli = (r: Pianta, e: number) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([u, v]) => {
    const [x, z] = [u! * (r.l / 2 + e), v! * (r.p / 2 + e)];
    return [r.x + x * Math.cos(r.giro) + z * Math.sin(r.giro), r.z - x * Math.sin(r.giro) + z * Math.cos(r.giro)] as const;
  });
  const [pa, pb] = [angoli(a, aria / 2), angoli(b, aria / 2)];
  for (const g of [a.giro, a.giro + Math.PI / 2, b.giro, b.giro + Math.PI / 2]) {
    const lungo = (q: readonly (readonly [number, number])[]) => q.map(([x, z]) => x * Math.cos(g) - z * Math.sin(g));
    const [u, v] = [lungo(pa), lungo(pb)];
    if (Math.max(...u) < Math.min(...v) || Math.max(...v) < Math.min(...u)) return false;
  }
  return true;
}

/** Una casa mediterranea: muri chiari, persiane, coppi, balconi. Il fronte guarda +z. */
export function casa(c: Cantiere, caso: () => number, l: number, p: number, piani: number, muro: Pasta, bottega = false): void {
  const scegli = <T,>(v: readonly T[]) => v[Math.floor(caso() * v.length)]!;
  const persiane = scegli(PERSIANE);
  const tetto = scegli(TETTI);
  const a = piani * 3 + 0.35;
  c.scatola(l, a + 2.2, p, muro, { y: -2.2, senza: 'sa', urto: true });
  c.scatola(l + 0.1, 2.8, p + 0.1, PIETRA, { y: -2.2, senza: 's' });
  if (caso() < 0.45) for (let i = 1; i < piani; i++) c.scatola(l + 0.14, 0.16, p + 0.14, MARMO, { y: i * 3, senza: '' });
  const alto = p * (0.2 + caso() * 0.07);
  const sfasa = caso() < 0.72;
  c.in({ y: a }, () => (sfasa ? c.capanna(l, p, alto, 0.42, tetto, muro, 0.16) : c.padiglione(l, p, alto + 0.3, 0.42, tetto)));
  c.urto(l, alto * 0.75, p * 0.62, { y: a });
  // comignoli
  for (let i = 0; i < 1 + Math.floor(caso() * 2); i++) {
    c.in({ x: (caso() - 0.5) * l * 0.55, y: a + alto * 0.4, z: (caso() - 0.5) * p * 0.4 }, () => {
      c.scatola(0.55, 1.5, 0.55, muro);
      c.scatola(0.8, 0.12, 0.8, tetto, { y: 1.62, senza: '' });
      for (const k of [-0.22, 0.22]) c.scatola(0.08, 0.13, 0.5, P.pietra, { x: k, y: 1.5 });
      // qualcuno ha il camino acceso
      if (i === 0 && caso() < 0.16) c.camino(0, 1.7, 0);
    });
  }
  const passo = 2.5 + caso() * 0.5;
  for (const lato of ['s', 'n', 'e', 'o'] as const) {
    if ((lato === 'e' || lato === 'o') && caso() < 0.3) continue;
    facciata(c, l, p, lato, (largo) => {
      const n = Math.max(1, Math.floor((largo - 0.8) / passo));
      const via = lato === 's' ? Math.floor(caso() * n) : -1;
      const x = (i: number) => (i - (n - 1) / 2) * passo;
      const quote = Array.from({ length: piani }, (_, i) => 0.95 + i * 3);
      if (lato === 's') {
        porta(c, x(via), 1.1, 2.2, persiane, MARMO);
        if (bottega) {
          for (let i = 0; i < n; i++) if (i !== via) {
            c.in({ x: x(i) }, () => {
              c.scatola(1.9, 2.2, 0.06, P.scuro, { y: 0.2, senza: 'sn' });
              c.faccia([[-0.85, 0.35, 0.07], [0.85, 0.35, 0.07], [0.85, 2.25, 0.07], [-0.85, 2.25, 0.07]], { strato: pasta('finestra').strato, rgb: [150, 0, 0] });
              // tenda da sole
              const t = scegli(['#a8382c', '#2f6b57', '#d8b25a', '#3d5f8a'].map((q) => pasta('vernice', q)));
              c.faccia([[-1.15, 2.3, 1.5], [1.15, 2.3, 1.5], [1.15, 2.85, 0.05], [-1.15, 2.85, 0.05]], t);
              c.faccia([[-1.15, 2.85, 0.04], [1.15, 2.85, 0.04], [1.15, 2.28, 1.49], [-1.15, 2.28, 1.49]], t);
              c.faccia([[-1.15, 2.08, 1.5], [1.15, 2.08, 1.5], [1.15, 2.3, 1.5], [-1.15, 2.3, 1.5]], t);
            });
          }
        }
      }
      finestrature(c, largo, quote, passo, 0.95, 1.35, MARMO, caso, persiane, (i, piano) => piano === 0 && lato === 's' && (bottega || i === via));
      // balcone sopra la porta
      if (lato === 's' && piani > 1 && caso() < 0.5) {
        const i = via;
        c.in({ x: x(i), y: 3.05 }, () => {
          c.scatola(2.1, 0.14, 1, MARMO, { z: 0.5, senza: 'n' });
          for (let k = -4; k <= 4; k++) c.scatola(0.025, 0.95, 0.025, P.scuro, { x: k * 0.25, y: 0.14, z: 0.96 });
          for (const k of [-1.03, 1.03]) for (const z of [0.3, 0.63]) c.scatola(0.025, 0.95, 0.025, P.scuro, { x: k, y: 0.14, z });
          c.scatola(2.1, 0.05, 0.05, P.scuro, { y: 1.08, z: 0.97, senza: '' });
          for (const k of [-1.03, 1.03]) c.scatola(0.05, 0.05, 0.95, P.scuro, { x: k, y: 1.08, z: 0.5, senza: '' });
          if (caso() < 0.6) c.scatola(1.5, 0.22, 0.2, pasta('vernice', '#4c7a35'), { y: 0.75, z: 1.08, senza: '' });
        });
      }
    });
  }
  // antenna o parabola
  if (caso() < 0.6) {
    c.tubo([l * 0.3, a, 0], [l * 0.3, a + alto + 1.7, 0], 0.025, P.grigio, 4);
    for (const y of [1.2, 1.5]) c.tubo([l * 0.3 - 0.5, a + alto + y, 0], [l * 0.3 + 0.5, a + alto + y, 0], 0.012, P.grigio, 3);
  }
}

function chiesa(c: Cantiere, luci: Luce[]): void {
  const muro = pasta('intonaco', '#e2d3b4');
  const [l, p, a] = [13, 25, 10.5];
  c.scatola(l, a + 2, p, muro, { y: -2, senza: 'sa', urto: true });
  c.scatola(l + 0.2, 3, p + 0.2, PIETRA, { y: -2, senza: 's' });
  // il colmo corre da sud a nord
  c.in({ y: a, giro: Math.PI / 2 }, () => c.capanna(p, l, 3.4, 0.3, TETTI[0]!, muro, 0.2));
  c.urto(l * 0.55, 3, p, { y: a });
  for (const lato of ['e', 'o'] as const) facciata(c, l, p, lato, () => {
    for (let i = -2; i <= 2; i++) {
      c.scatola(0.7, a - 0.6, 0.5, muro, { x: i * 4.9, z: 0.2 });
      if (i < 2) finestra(c, i * 4.9 + 2.45, 5.2, 0.95, 2.6, MARMO, 0.35);
    }
    // cappelle laterali
    c.scatola(p * 0.62, 4.6, 2.6, muro, { z: 1.3, urto: true });
    c.faccia([[-p * 0.32, 4.6, 2.85], [p * 0.32, 4.6, 2.85], [p * 0.32, 5.7, 0], [-p * 0.32, 5.7, 0]], TETTI[1]!);
  });
  facciata(c, l, p, 's', () => {
    porta(c, 0, 2.6, 4.2, pasta('legno', '#5a3521'), MARMO);
    c.faccia([[-2, 4.6, 0.3], [2, 4.6, 0.3], [0, 5.9, 0.3]], MARMO);
    for (const x of [-5.6, -3.1, 3.1, 5.6]) {
      c.scatola(0.75, a - 0.4, 0.35, MARMO, { x, z: 0.15, senza: 's' });
      c.scatola(1.05, 0.4, 0.55, MARMO, { x, y: a - 0.5, z: 0.2, senza: '' });
    }
    c.scatola(l + 0.5, 0.45, 0.65, MARMO, { y: a, z: 0.2, senza: '' });
    c.storto([0, 8, 0.04], [Math.PI / 2, 0, 0], () => {
      c.corona(1.15, 1.6, 0.12, MARMO, 24);
      c.corona(0, 1.15, 0.05, { strato: pasta('finestra').strato, rgb: [110, 0, 0] }, 24);
      for (let i = 0; i < 6; i++) c.tubo([0, 0.1, 0], [Math.cos((i * Math.PI) / 3) * 1.2, 0.1, Math.sin((i * Math.PI) / 3) * 1.2], 0.05, MARMO, 4);
    });
    c.tubo([0, a + 3.4, -0.2], [0, a + 5.2, -0.2], 0.06, P.scuro, 4);
    c.tubo([-0.5, a + 4.6, -0.2], [0.5, a + 4.6, -0.2], 0.05, P.scuro, 4);
    // scalinata
    for (let i = 0; i < 4; i++) c.scatola(9 - i, 0.18, 2.6 - i * 0.6, MARMO, { y: i * 0.18 - 0.35, z: 1.3 - i * 0.3, senza: 's' });
  });
  // campanile
  c.in({ x: 9.3, z: 7.5 }, () => {
    const [t, h] = [5, 24];
    c.scatola(t, h + 2, t, pasta('pietra', '#c9b48d'), { y: -2, senza: 'sa', urto: true });
    for (const y of [8, 16, h - 0.2]) c.scatola(t + 0.5, 0.35, t + 0.5, MARMO, { y, senza: '' });
    // cella campanaria aperta con la campana
    for (const x of [-1, 1]) for (const z of [-1, 1]) c.scatola(1, 4.6, 1, pasta('pietra', '#c9b48d'), { x: x * 2, y: h + 0.15, z: z * 2 });
    c.scatola(t + 0.4, 0.5, t + 0.4, MARMO, { y: h + 4.7, senza: '' });
    c.tornito([[0.85, 0], [0.7, 0.3], [0.5, 0.9], [0.3, 1.15], [0.01, 1.2]], pasta('metallo', '#8a6a35'), 14, { y: h + 1.9 });
    c.tubo([-2, h + 3.2, 0], [2, h + 3.2, 0], 0.09, P.legnoScuro, 5);
    c.in({ y: h + 5.2 }, () => c.padiglione(t, t, 3.2, 0.35, TETTI[0]!));
    c.tubo([0, h + 8.2, 0], [0, h + 9.8, 0], 0.05, P.scuro, 4);
    c.urto(t, 7.4, t, { y: h });
    // orologio
    for (const g of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) c.in({ giro: g }, () => c.storto([0, 19.6, t / 2 + 0.03], [Math.PI / 2, 0, 0], () => {
      c.corona(0, 1.15, 0.04, P.bianco, 24);
      c.corona(1.1, 1.3, 0.08, P.scuro, 24);
      c.scatola(0.09, 0.04, 0.95, P.scuro, { y: 0.05, z: -0.4, senza: 's' });
      c.scatola(0.6, 0.04, 0.1, P.scuro, { x: 0.25, y: 0.05, senza: 's' });
    }));
    const q = c.punto(0, h + 9.8, 0);
    luci.push({ x: q.x, y: q.y, z: q.z, colore: '#ff2a1a', grande: 0.9, lampeggia: 2 });
  });
}

/** Il paese: vie, piazza con la chiesa, una cinquantina di case, auto e lampioni. Torna un pezzo per quartiere. */
export function paese(luci: Luce[], rilievo: Rilievo): { muri: Cantiere[]; terra: Cantiere; case: number } {
  const caso = dado(1492);
  const quota = (x: number, z: number) => rilievo.altezza(x, z);
  const q = (u: number, v: number) => quota(X + u, Z + v);
  const muri = Array.from({ length: 4 }, () => new Cantiere());
  const quale = (u: number, v: number) => muri[(u > 0 ? 1 : 0) + (v > 0 ? 2 : 0)]!;
  const terra = new Cantiere();
  const vie = VIE.map((v) => ({ ...v, linea: fitta(v.punti, 4) }));

  // --- vie e piazza
  for (const v of vie) terra.nastro(v.linea.map(([u, w]) => [X + u, Z + w]), v.mezza * 2, quota, v.selciato ? 0.09 : 0.07, v.selciato ? SELCIATO : P.asfalto, 0, 2);
  const righe = Array.from({ length: 11 }, (_, i): [number, number] => [X - 27 + i * 5.4, Z + 0.5]);
  terra.nastro(righe, 47, quota, 0.11, SELCIATO, 0, 9);
  terra.nastro(righe.slice(1, -1), 0.5, quota, 0.13, MARMO, -14, 1);
  terra.nastro(righe.slice(1, -1), 0.5, quota, 0.13, MARMO, 14, 1);

  const occupati: Pianta[] = [{ x: 0, z: 0.5, giro: 0, l: 56, p: 48 }];
  const piazza = muri[0]!;
  piazza.in({ x: X - 3, y: q(-3, -36) + 0.15, z: Z - 36 }, () => chiesa(piazza, luci), true);
  occupati.push({ x: 0, z: -37, giro: 0, l: 27, p: 30 }, { x: LUOGHI.paese.campo.x - X, z: LUOGHI.paese.campo.z - Z + 2, giro: 0, l: 64, p: 48 });

  // fontana, panchine, ombrelloni del bar
  piazza.in({ x: X, y: q(0, 2), z: Z + 2 }, () => {
    piazza.tornito([[3.4, -0.4], [3.4, 0.55], [3.1, 0.6], [3.05, 0.35]], MARMO, 20);
    piazza.corona(0, 3.06, 0.45, P.vetro, 20);
    piazza.tornito([[0.5, 0.2], [0.35, 1.3], [1.2, 1.7], [1.25, 1.8], [0.25, 1.75], [0.2, 2.5], [0.01, 2.8]], MARMO, 14);
    piazza.urtoTondo(3.3, 1, {});
  }, true);
  for (const [u, v, g] of [[-12, 8, 0.3], [12, 8, -0.3], [-12, -6, 2.8], [12, -6, -2.8]] as const) {
    piazza.in({ x: X + u, y: q(u, v), z: Z + v, giro: g }, () => {
      piazza.scatola(2, 0.08, 0.5, P.legno, { y: 0.45, senza: '' });
      for (const k of [-0.8, 0.8]) piazza.scatola(0.1, 0.45, 0.45, P.scuro, { x: k });
      piazza.scatola(2, 0.4, 0.06, P.legno, { y: 0.6, z: -0.24, senza: '' });
    }, true);
  }
  for (let i = 0; i < 6; i++) {
    const [u, v] = [-22 + (i % 3) * 3.4, 12 + Math.floor(i / 3) * 3.6];
    piazza.in({ x: X + u, y: q(u, v), z: Z + v }, () => {
      piazza.tubo([0, 0, 0], [0, 2.5, 0], 0.03, P.bianco, 5);
      piazza.tornito([[1.5, 2.15], [0.8, 2.45], [0.01, 2.62]], pasta('vernice', i % 2 ? '#e8dfc8' : '#b0402f'), 8);
      piazza.tornito([[1.48, 2.14], [0.01, 2.55]].reverse() as [number, number][], pasta('vernice', '#a89a80'), 8);
      piazza.tornito([[0.45, 0.72], [0.45, 0.76]], P.bianco, 10);
      piazza.corona(0, 0.45, 0.76, P.bianco, 10);
      for (const k of [-0.75, 0.75]) piazza.scatola(0.42, 0.45, 0.42, P.legno, { x: k });
    }, true);
  }

  // --- case lungo le vie, da una parte e dall'altra
  const suStrada = (r: Pianta, propria: number) => vie.some((v, i) => {
    const via: Pianta = { x: 0, z: 0, giro: 0, l: 4.4, p: v.mezza * 2 };
    return v.linea.some(([u, w], j) => {
      if (Math.hypot(u - r.x, w - r.z) > 14) return false;
      const [a, b] = [v.linea[Math.max(0, j - 1)]!, v.linea[Math.min(v.linea.length - 1, j + 1)]!];
      return tocca(r, { ...via, x: u, z: w, giro: Math.atan2(-(b[1] - a[1]), b[0] - a[0]) }, i === propria ? 0.6 : 1.4);
    });
  });
  let case_ = 0;
  for (const [i, v] of vie.entries()) {
    for (const lato of [1, -1]) {
      let restano = v.case / 2;
      let s = 6 + caso() * 4;
      const lungo = (v.linea.length - 1) * 4;
      while (s < lungo - 8 && restano > 0) {
        const l = 8 + caso() * 5;
        const p = 7.5 + caso() * 2.5;
        const k = Math.min(v.linea.length - 2, Math.floor((s + l / 2) / 4));
        const [a, b] = [v.linea[Math.max(0, k - 1)]!, v.linea[k + 1]!];
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const [dx, dz] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
        const fuori = v.mezza + 0.9 + caso() * 2.2 + p / 2;
        // a destra della via il fronte guarda indietro verso la strada
        const [x, z] = [v.linea[k]![0] - dz * fuori * lato, v.linea[k]![1] + dx * fuori * lato];
        const giro = Math.atan2(dz * lato, -dx * lato);
        const r: Pianta = { x, z, giro, l, p };
        if (occupati.some((o) => tocca(r, o, 1.1)) || suStrada(r, i)) {
          s += 3;
          continue;
        }
        occupati.push(r);
        case_++;
        restano--;
        const centro = Math.hypot(x, z) < 70;
        const piani = centro ? 2 + Math.floor(caso() * 2) : 1 + Math.floor(caso() * 2.2);
        const c = quale(x, z);
        const y = Math.max(q(x, z), q(x + Math.sin(giro) * p * 0.5, z + Math.cos(giro) * p * 0.5));
        c.in({ x: X + x, y: y + 0.12, z: Z + z, giro }, () => casa(c, caso, l, p, piani, MURI[Math.floor(caso() * MURI.length)]!, centro && caso() < 0.45), true);
        s += l + 1.4 + caso() * (centro ? 1.5 : 13);
      }
    }
  }

  // --- lampioni, auto parcheggiate, muretti a secco
  vie.forEach((v, i) => {
    for (let j = 5; j < v.linea.length - 3; j += 9) {
      const [a, b] = [v.linea[j - 1]!, v.linea[j + 1]!];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [dx, dz] = [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
      const k = v.mezza + 0.35;
      const [u, w] = [v.linea[j]![0] - dz * k, v.linea[j]![1] + dx * k];
      if (Math.abs(u) < 26 && Math.abs(w) < 22) continue;
      lampione(quale(u, w), luci, X + u, Z + w, Math.atan2(dz, -dx), 5.2, q(u, w));
      if (i < 3 && caso() < 0.75) {
        const n = j + 4;
        if (n >= v.linea.length - 2) continue;
        const f = -(v.mezza - 1.15);
        const [m, o] = [v.linea[n]![0] - dz * f, v.linea[n]![1] + dx * f];
        const c = quale(m, o);
        c.in({ x: X + m, y: q(m, o) + 0.1, z: Z + o, giro: Math.atan2(-dx, -dz) + (caso() < 0.5 ? Math.PI : 0) }, () => {
          (caso() < 0.5 ? utilitaria : caso() < 0.75 ? berlina : furgone)(c, AUTO[Math.floor(caso() * AUTO.length)]!);
          c.urto(1.8, 1.4, 4);
        }, true);
      }
    }
  });
  for (const [u, v] of [[-22, -20], [22, -20], [-22, 19], [22, 19]] as const) lampione(piazza, luci, X + u, Z + v, v < 0 ? 0 : Math.PI, 5.2, q(u, v));

  // --- campo sportivo: anche un buon posto per atterrare
  const CAMPO = LUOGHI.paese.campo;
  const c = muri[2]!;
  c.in({ x: CAMPO.x, y: quota(CAMPO.x, CAMPO.z), z: CAMPO.z }, () => {
    for (const k of [-1, 1]) {
      const y = quota(CAMPO.x + k * 24, CAMPO.z) - quota(CAMPO.x, CAMPO.z);
      for (const z of [-3.6, 3.6]) c.tubo([k * 24, y, z], [k * 24, y + 2.4, z], 0.06, P.bianco, 6);
      c.tubo([k * 24, y + 2.4, -3.6], [k * 24, y + 2.4, 3.6], 0.06, P.bianco, 6);
    }
  }, true);
  const linea = (a: [number, number], b: [number, number]) => terra.nastro(fitta([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], b].map(([u, v]) => [CAMPO.x + u!, CAMPO.z + v!]), 4), 0.14, quota, 0.07, P.segno, 0, 1);
  const prato = Array.from({ length: 15 }, (_, i): [number, number] => [CAMPO.x - 28 + i * 4, CAMPO.z]);
  terra.nastro(prato, 36, quota, 0.05, pasta('intonaco', '#9a7f58'), 0, 9);
  for (const k of [-1, 1]) {
    linea([-24, k * 15], [24, k * 15]);
    linea([k * 24, -15], [k * 24, 15]);
  }
  linea([0, -15], [0, 15]);
  terra.in({ x: CAMPO.x, y: quota(CAMPO.x, CAMPO.z) + 0.1, z: CAMPO.z }, () => terra.corona(4.9, 5.05, 0, P.segno, 28));
  const spalti: V3 = [CAMPO.x, quota(CAMPO.x, CAMPO.z + 20), CAMPO.z + 20.5];
  c.in({ x: spalti[0], y: spalti[1], z: spalti[2] }, () => {
    for (let i = 0; i < 3; i++) c.scatola(22, 0.45 * (i + 1) + 0.6, 0.9, P.cemento, { y: -0.6, z: i * 0.9, senza: 's' });
    c.urto(22, 1.3, 2.7, { z: 0.9 });
  }, true);
  return { muri, terra, case: case_ };
}
