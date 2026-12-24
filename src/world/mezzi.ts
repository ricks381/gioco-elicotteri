import { Cantiere, pasta, type Pasta, type V3 } from './cantiere';
import { P } from './edifici';

/** Mezzi fermi e in movimento. Tutti hanno l'origine a terra al centro e il muso verso −Z. */

/** Sezione arrotondata: z, quota sotto e sopra, mezza larghezza sotto e sopra. */
type Sezione = readonly [z: number, sotto: number, sopra: number, largoSotto: number, largoSopra: number];

const anello = ([z, y0, y1, w0, w1]: Sezione, n: number, tondo: number): V3[] =>
  Array.from({ length: n }, (_, j) => {
    const t = (j / n) * 2 * Math.PI;
    const [c, s] = [Math.cos(t), Math.sin(t)];
    const y = Math.sign(s) * Math.abs(s) ** tondo;
    return [Math.sign(c) * Math.abs(c) ** tondo * (w0 + ((w1 - w0) * (y + 1)) / 2), (y0 + y1) / 2 + (y * (y1 - y0)) / 2, z];
  });

/** Guscio che segue le sezioni, chiuso davanti e dietro. `tondo`: 1 = ellisse, 0,3 = scatola dagli spigoli morbidi. */
export function guscio(c: Cantiere, sezioni: readonly Sezione[], col: Pasta | ((sezione: number, angolo: number) => Pasta), tondo = 0.4, n = 16): void {
  const f = typeof col === 'function' ? col : () => col;
  const anelli = sezioni.map((s) => anello(s, n, tondo));
  c.loft(anelli, (i, j) => f(i, (j + 0.5) / n));
  c.faccia([...anelli[0]!].reverse(), f(0, 0.25));
  c.faccia(anelli.at(-1)!, f(sezioni.length - 2, 0.25));
}

export function ruote(c: Cantiere, r: number, larga: number, posti: readonly (readonly [number, number])[], cerchio: Pasta = P.grigio): void {
  for (const [x, z] of posti) {
    const k = Math.sign(x);
    c.tubo([x - larga / 2, r, z], [x + larga / 2, r, z], r, P.gomma, 14, r, true);
    c.tubo([x + k * larga * 0.3, r, z], [x + k * (larga / 2 + 0.015), r, z], r * 0.6, cerchio, 10, r * 0.55, true);
  }
}

const coppie = (x: number, ...z: number[]): [number, number][] => z.flatMap((q): [number, number][] => [[x, q], [-x, q]]);
const FANALE = pasta('luce', '#fff3d8');
const STOP = pasta('luce', '#5a0a06');
const fanali = (c: Cantiere, x: number, y: number, davanti: number, dietro: number, l = 0.32, a = 0.13): void => {
  for (const k of [-1, 1]) {
    c.scatola(l, a, 0.05, FANALE, { x: k * x, y, z: davanti, senza: '' });
    c.scatola(l * 0.8, a * 1.1, 0.05, STOP, { x: k * x, y: y + 0.06, z: dietro, senza: '' });
  }
};
/** Tra 45 e 135 gradi si guarda in alto: il tetto è verniciato, i lati sono vetro. */
const inAlto = (t: number): boolean => t > 0.125 && t < 0.375;

export function berlina(c: Cantiere, col: Pasta): void {
  guscio(c, [[-2.2, 0.34, 0.6, 0.7, 0.64], [-2.1, 0.24, 0.7, 0.83, 0.76], [-1.25, 0.2, 0.84, 0.88, 0.82], [-0.7, 0.2, 0.92, 0.89, 0.83], [1, 0.2, 0.95, 0.89, 0.83], [1.85, 0.22, 0.95, 0.87, 0.8], [2.13, 0.3, 0.86, 0.8, 0.74], [2.2, 0.4, 0.74, 0.72, 0.68]], col);
  guscio(c, [[-1, 0.86, 0.92, 0.76, 0.73], [-0.28, 0.86, 1.38, 0.79, 0.6], [0.15, 0.86, 1.46, 0.79, 0.61], [1, 0.88, 1.42, 0.79, 0.6], [1.75, 0.9, 0.98, 0.77, 0.72]], (i, t) => (i > 0 && i < 3 && inAlto(t) ? col : P.vetro));
  ruote(c, 0.31, 0.21, coppie(0.78, -1.38, 1.32));
  fanali(c, 0.6, 0.56, -2.14, 2.17);
  c.scatola(1.5, 0.12, 0.1, P.scuro, { y: 0.32, z: -2.18, senza: '' });
}

export function utilitaria(c: Cantiere, col: Pasta): void {
  guscio(c, [[-1.8, 0.34, 0.68, 0.66, 0.6], [-1.7, 0.24, 0.78, 0.78, 0.72], [-1, 0.2, 0.92, 0.82, 0.77], [1.4, 0.2, 0.98, 0.82, 0.77], [1.76, 0.26, 0.95, 0.78, 0.72], [1.8, 0.4, 0.8, 0.7, 0.66]], col);
  guscio(c, [[-1, 0.9, 0.95, 0.72, 0.68], [-0.3, 0.9, 1.45, 0.74, 0.58], [0.3, 0.9, 1.52, 0.74, 0.6], [1.35, 0.9, 1.46, 0.74, 0.6], [1.72, 0.92, 1, 0.72, 0.68]], (i, t) => (i > 0 && i < 3 && inAlto(t) ? col : P.vetro));
  ruote(c, 0.29, 0.19, coppie(0.71, -1.15, 1.18));
  fanali(c, 0.55, 0.62, -1.75, 1.78, 0.26, 0.16);
}

/** Targa bianca, davanti o dietro. */
function targa(c: Cantiere, y: number, z: number): void {
  c.scatola(0.5, 0.11, 0.02, P.bianco, { y, z, senza: '' });
  c.scatola(0.36, 0.055, 0.026, P.scuro, { y: y + 0.028, z, senza: '' });
}

export function furgone(c: Cantiere, col: Pasta): void {
  guscio(c, [[-2.65, 0.4, 0.8, 0.86, 0.8], [-2.55, 0.3, 1.02, 0.97, 0.9], [-1.85, 0.26, 1.28, 1, 0.94], [-1.15, 0.26, 2.2, 1, 0.86], [-0.8, 0.26, 2.42, 1, 0.88], [2.5, 0.26, 2.45, 1, 0.88], [2.64, 0.34, 2.36, 0.97, 0.84]], (i, t) => (i === 2 && t > 0.09 && t < 0.41 ? P.vetro : col), 0.3);
  for (const k of [-1, 1]) {
    c.scatola(0.02, 0.62, 0.78, P.vetro, { x: k * 0.955, y: 1.34, z: -0.98, senza: '' });
    c.scatola(0.025, 1.9, 0.02, P.scuro, { x: k * 0.975, y: 0.4, z: -0.35, senza: '' });
    c.scatola(0.025, 1.9, 0.02, P.scuro, { x: k * 0.975, y: 0.4, z: 0.85, senza: '' });
    c.scatola(0.16, 0.24, 0.1, P.scuro, { x: k * 1.1, y: 1.35, z: -1.55, senza: '' });
  }
  ruote(c, 0.35, 0.24, coppie(0.86, -1.75, 1.65));
  fanali(c, 0.72, 0.78, -2.6, 2.63, 0.3, 0.2);
  c.scatola(1.9, 0.2, 0.12, P.scuro, { y: 0.36, z: -2.62, senza: '' });
  c.scatola(1.9, 0.18, 0.1, P.scuro, { y: 0.36, z: 2.66, senza: '' });
  // muso: mascherina, tergicristalli, targa
  c.storto([0, 0.74, -2.645], [-0.05, 0, 0], () => {
    for (let i = 0; i < 4; i++) c.scatola(1, 0.045, 0.03, P.scuro, { y: i * 0.075 - 0.12, senza: '' });
  });
  targa(c, 0.43, -2.685);
  // porte posteriori: finestrini, fessure, cerniere, maniglia, luci alte
  for (const k of [-1, 1]) {
    c.scatola(0.62, 0.55, 0.03, P.vetro, { x: k * 0.42, y: 1.48, z: 2.635, senza: '' });
    c.scatola(0.02, 1.72, 0.02, P.scuro, { x: k * 0.86, y: 0.5, z: 2.625, senza: '' });
    for (const y of [0.75, 1.35, 1.95]) c.scatola(0.09, 0.07, 0.04, P.scuro, { x: k * 0.88, y, z: 2.62, senza: '' });
    c.scatola(0.05, 0.16, 0.05, P.scuro, { x: k * 0.98, y: 1.02, z: -0.5, senza: '' });
    c.scatola(0.05, 0.06, 0.18, P.scuro, { x: k * 0.985, y: 1.02, z: -0.2, senza: '' });
    c.scatola(0.03, 0.12, 4.4, P.scuro, { x: k * 1, y: 0.62, z: 0.05, senza: '' });
  }
  c.scatola(0.02, 1.86, 0.02, P.scuro, { y: 0.46, z: 2.635, senza: '' });
  c.scatola(0.16, 0.05, 0.05, P.scuro, { x: 0.13, y: 1.14, z: 2.645, senza: '' });
  c.scatola(0.4, 0.05, 0.03, STOP, { y: 2.3, z: 2.62, senza: '' });
  targa(c, 0.72, 2.65);
  // nervature del tetto
  for (let i = 0; i < 6; i++) c.scatola(1.3, 0.02, 0.09, col, { y: 2.435, z: -0.35 + i * 0.5 });
}

export function autobus(c: Cantiere, col: Pasta, fascia: Pasta): void {
  guscio(c, [[-6, 0.42, 2.9, 1.18, 1.1], [-5.9, 0.34, 3.05, 1.25, 1.18], [-5, 0.32, 3.12, 1.26, 1.2], [5.4, 0.32, 3.12, 1.26, 1.2], [5.95, 0.36, 3, 1.24, 1.15]], (_, t) => ((t > 0.46 && t < 0.54) || t < 0.04 || t > 0.96 ? fascia : col), 0.2, 20);
  for (const k of [-1, 1]) {
    for (let i = 0; i < 7; i++) c.scatola(0.03, 0.95, 1.36, P.vetro, { x: k * 1.235, y: 1.5, z: -3.9 + i * 1.45, senza: '' });
    if (k > 0) for (const z of [-5.25, 0.4]) c.scatola(0.04, 2.1, 1.05, P.vetro, { x: 1.25, y: 0.45, z, senza: '' });
    c.scatola(0.2, 0.5, 0.12, P.scuro, { x: k * 1.42, y: 2, z: -5.95, senza: '' });
  }
  c.scatola(2.25, 1.35, 0.04, P.vetro, { y: 1.35, z: -6, senza: '' });
  c.scatola(1.7, 0.28, 0.04, P.scuro, { y: 2.74, z: -5.97, senza: '' });
  c.scatola(1.9, 0.9, 0.04, P.vetro, { y: 1.65, z: 5.95, senza: '' });
  c.scatola(1.8, 0.22, 2.4, P.grigio, { y: 3.08, z: 0.6 });
  // ante delle porte, paraurti, griglia del motore, tergicristalli, luci laterali
  for (const z of [-5.25, 0.4]) {
    c.scatola(0.045, 2.1, 0.04, P.scuro, { x: 1.255, y: 0.45, z, senza: '' });
    c.scatola(0.046, 0.06, 1.12, fascia, { x: 1.25, y: 2.55, z, senza: '' });
  }
  c.scatola(2.46, 0.26, 0.14, P.scuro, { y: 0.36, z: -5.98, senza: '' });
  c.scatola(2.46, 0.26, 0.14, P.scuro, { y: 0.38, z: 5.95, senza: '' });
  for (let i = 0; i < 6; i++) c.scatola(1.3, 0.05, 0.03, P.scuro, { y: 0.92 + i * 0.09, z: 5.965, senza: '' });
  for (const x of [-0.55, 0.45]) c.storto([x, 1.42, -6.03], [0, 0, 0.9], () => c.scatola(0.025, 0.72, 0.02, P.scuro, { senza: '' }));
  for (const k of [-1, 1]) for (const z of [-2.4, 0, 4.4]) c.scatola(0.03, 0.06, 0.14, pasta('luce', '#8a4a08'), { x: k * 1.262, y: 0.78, z, senza: '' });
  targa(c, 0.6, -6.055);
  targa(c, 0.66, 6.03);
  ruote(c, 0.48, 0.3, coppie(1.1, -3.5, 2.9));
  fanali(c, 0.92, 0.72, -6.0, 5.97, 0.34, 0.2);
}

/** Cabina e telaio di un camion; il cassone lo mette chi chiama. */
function motrice(c: Cantiere, col: Pasta, lungo: number, assi: readonly number[]): void {
  const m = -lungo / 2;
  guscio(c, [[m, 0.75, 1.5, 1.1, 1.05], [m + 0.08, 0.62, 2.4, 1.2, 1.08], [m + 0.35, 0.6, 2.72, 1.22, 1.08], [m + 1.75, 0.6, 2.78, 1.22, 1.1], [m + 1.9, 0.7, 2.7, 1.18, 1.05]], col, 0.25);
  c.scatola(2, 0.85, 0.05, P.vetro, { y: 1.62, z: m + 0.08, senza: '' });
  for (const k of [-1, 1]) {
    c.scatola(0.03, 0.75, 0.85, P.vetro, { x: k * 1.185, y: 1.65, z: m + 0.85, senza: '' });
    c.scatola(0.16, 0.45, 0.1, P.scuro, { x: k * 1.38, y: 1.7, z: m + 0.2, senza: '' });
    c.scatola(0.2, 0.28, lungo - 0.6, P.scuro, { x: k * 0.42, y: 0.72, z: 0.2, senza: '' });
    c.scatola(0.5, 0.45, 1.1, P.acciaio, { x: k * 0.95, y: 0.45, z: m + 2.6, senza: '' });
  }
  c.scatola(2.3, 0.3, 0.2, P.scuro, { y: 0.45, z: m - 0.02, senza: '' });
  fanali(c, 0.92, 0.62, m - 0.1, lungo / 2, 0.36, 0.2);
  ruote(c, 0.5, 0.32, coppie(1.04, ...assi));
}

export function camion(c: Cantiere, col: Pasta, telo: Pasta): void {
  motrice(c, col, 8.4, [-3.1, 1.9, 3.1]);
  c.scatola(2.45, 0.16, 6.1, P.scuro, { y: 1.02, z: 1.12, senza: '' });
  guscio(c, [[-1.9, 1.18, 3.4, 1.2, 1.14], [4.18, 1.18, 3.4, 1.2, 1.14]], telo, 0.2, 20);
}

export function autobotte(c: Cantiere, col: Pasta, cisterna: Pasta): void {
  motrice(c, col, 8.6, [-3.2, 2, 3.2]);
  guscio(c, [[-1.95, 1.25, 2.5, 0.7, 0.7], [-1.8, 1.05, 2.72, 1.1, 1.1], [4.05, 1.05, 2.72, 1.1, 1.1], [4.2, 1.25, 2.5, 0.7, 0.7]], cisterna, 0.8, 20);
  c.scatola(0.5, 0.1, 5.4, P.scuro, { y: 2.72, z: 1.1, senza: '' });
  for (const z of [-0.6, 1.1, 2.8]) c.tornito([[0.24, 0], [0.24, 0.16], [0.01, 0.18]], P.acciaio, 10, { y: 2.8, z });
  c.scatola(2.3, 0.75, 0.9, P.rosso, { y: 0.5, z: 0.1, senza: '' });
  for (const k of [-1, 1]) c.scatola(0.02, 0.42, 3.2, P.rosso, { x: k * 1.11, y: 1.7, z: 1.1, senza: '' });
}

export function pompieri(c: Cantiere): void {
  motrice(c, P.rosso, 9, [-3.3, 1.9, 3.2]);
  c.scatola(2.46, 2.1, 6.2, P.rosso, { y: 0.95, z: 1.3, senza: '' });
  for (const k of [-1, 1]) {
    c.scatola(0.03, 0.22, 6.2, P.bianco, { x: k * 1.24, y: 1.3, z: 1.3, senza: '' });
    for (let i = 0; i < 4; i++) c.scatola(0.04, 1.15, 1.3, P.acciaio, { x: k * 1.24, y: 1.62, z: -0.95 + i * 1.5, senza: '' });
    c.tubo([k * 0.35, 3.2, -1.4], [k * 0.35, 3.2, 4.3], 0.05, P.acciaio, 6);
  }
  for (let z = -1.2; z < 4.2; z += 0.5) c.tubo([-0.35, 3.2, z], [0.35, 3.2, z], 0.03, P.acciaio, 5);
  c.scatola(1.7, 0.16, 0.35, pasta('luce', '#1c4dff'), { y: 2.78, z: -3.75, senza: '' });
  c.tubo([0, 3.05, -1.3], [0, 3.55, -2.6], 0.08, P.scuro, 8, 0.05, true);
}

/** Trattorino che traina i carrelli sul piazzale. */
export function trattorino(c: Cantiere, col: Pasta): void {
  guscio(c, [[-1.6, 0.35, 0.85, 0.7, 0.68], [-1.5, 0.25, 1, 0.78, 0.74], [-0.1, 0.25, 1.05, 0.8, 0.76], [0.1, 0.25, 0.75, 0.8, 0.78], [1.45, 0.25, 0.95, 0.8, 0.76], [1.55, 0.35, 0.8, 0.72, 0.7]], col, 0.3);
  c.scatola(1.1, 0.5, 0.15, P.scuro, { y: 0.85, z: 0.95, senza: '' });
  for (const k of [-1, 1]) for (const z of [-0.15, 1.35]) c.tubo([k * 0.68, 0.8, z], [k * 0.66, 1.95, z], 0.03, P.scuro, 5);
  c.scatola(1.5, 0.06, 1.75, col, { y: 1.95, z: 0.6, senza: '' });
  c.tornito([[0.09, 0], [0.09, 0.12], [0.01, 0.16]], pasta('luce', '#ff8a10'), 8, { y: 2.01, z: 0.6 });
  ruote(c, 0.32, 0.24, coppie(0.68, -1, 1));
  fanali(c, 0.52, 0.62, -1.58, 1.56, 0.18, 0.13);
}

export function carrello(c: Cantiere, pieno: Pasta): void {
  c.scatola(1.5, 0.1, 2.6, P.grigio, { y: 0.5, senza: '' });
  ruote(c, 0.2, 0.12, coppie(0.6, -0.9, 0.9));
  c.tubo([0, 0.45, -1.3], [0, 0.4, -2.1], 0.035, P.scuro, 5);
  c.scatola(1.3, 0.75, 1.1, pieno, { y: 0.6, z: -0.6, senza: '' });
  c.scatola(1.2, 0.55, 1, P.legno, { y: 0.6, z: 0.65, senza: '' });
}

/** Ala o piano di coda: da (x, y, z) alla radice fino alla punta, corde e spessore. */
function ala(c: Cantiere, da: V3, a: V3, cordaDa: number, cordaA: number, spesso: number, col: Pasta, inPiedi = false): void {
  const n = 12;
  const profilo = ([x, y, z]: V3, corda: number): V3[] =>
    Array.from({ length: n }, (_, j) => {
      const t = (j / n) * 2 * Math.PI;
      const s = (1 - Math.cos(t)) / 2;
      // bordo d'attacco tondo, bordo d'uscita sottile
      const alto = Math.sin(t) * spesso * corda * (1.15 - s) * 0.62;
      return inPiedi ? [x + alto, y, z + (s - 0.35) * corda] : [x, y + alto, z + (s - 0.35) * corda];
    });
  const [r, p] = [profilo(da, cordaDa), profilo(a, cordaA)];
  const dritto = inPiedi || a[0] > da[0];
  const giusto = (q: V3[]) => (dritto ? q : [...q].reverse());
  c.loft([giusto(r), giusto(p)], col);
  c.faccia(giusto(p), col);
}

function elica(c: Cantiere, p: V3, r: number, pale: number, col: Pasta): void {
  c.storto(p, [Math.PI / 2, 0, 0], () => c.tornito([[r * 0.13, -0.1], [r * 0.13, 0.05], [r * 0.08, r * 0.16], [0.01, r * 0.22]], P.scuro, 10, { giro: 0 }));
  for (let i = 0; i < pale; i++) {
    const t = (i / pale) * 2 * Math.PI + 0.4;
    c.storto(p, [0, 0, t], () => c.storto([0, r * 0.12, 0], [0, 0.6, 0], () => c.scatola(r * 0.12, r * 0.88, 0.04, col, { senza: '' })));
  }
}

/** Aereo da trasporto a quattro eliche, fermo sul suo piazzale. */
export function aereoCargo(c: Cantiere): void {
  const col = pasta('vernice', '#77808a');
  const chiaro = pasta('vernice', '#8b949c');
  guscio(c, [[-14.6, 1.7, 2.5, 0.4, 0.4], [-14.2, 1.35, 3.1, 0.95, 0.9], [-13, 1, 4.1, 1.65, 1.5], [-11.4, 0.85, 4.95, 2, 1.85], [-10, 0.8, 5.05, 2.1, 2], [3.5, 0.8, 5.05, 2.1, 2], [7, 1.7, 5.05, 1.85, 1.8], [11, 3.1, 5, 1.1, 1.2], [14.8, 4.2, 4.9, 0.3, 0.35]], col, 0.85, 24);
  // cabina di pilotaggio
  for (const k of [-1, 0, 1]) c.storto([k * 0.85, 4.12, -12.45 + Math.abs(k) * 0.25], [-0.62, k * 0.55, 0], () => c.scatola(0.85, 0.75, 0.05, P.vetro, { senza: '' }));
  ala(c, [0, 5.1, -1.4], [20.2, 5.55, -0.9], 5, 2.5, 0.16, chiaro);
  ala(c, [0, 5.1, -1.4], [-20.2, 5.55, -0.9], 5, 2.5, 0.16, chiaro);
  ala(c, [0, 4.9, 12.6], [8, 5, 13.1], 3.4, 1.9, 0.12, chiaro);
  ala(c, [0, 4.9, 12.6], [-8, 5, 13.1], 3.4, 1.9, 0.12, chiaro);
  ala(c, [0, 4.7, 11.6], [0, 11.6, 13.6], 5.2, 2.2, 0.12, col, true);
  for (const x of [-10.2, -5, 5, 10.2]) {
    c.in({ x, y: 0.1 }, () => {
      guscio(c, [[-5.4, 4.45, 5.2, 0.4, 0.4], [-5, 4.2, 5.35, 0.6, 0.55], [-2.4, 4.3, 5.5, 0.62, 0.5], [0.4, 4.8, 5.4, 0.3, 0.3]], col, 0.8, 12);
      elica(c, [0, 4.82, -5.45], 2.05, 4, P.scuro);
      c.scatola(0.5, 0.3, 0.05, P.scuro, { y: 4.35, z: -5.42, senza: '' });
    });
  }
  for (const k of [-1, 1]) {
    c.in({ x: k * 2.15 }, () => guscio(c, [[-3.4, 0.7, 1.4, 0.2, 0.2], [-2.7, 0.45, 2, 0.55, 0.42], [2, 0.45, 2, 0.55, 0.42], [3.1, 0.7, 1.5, 0.2, 0.2]], col, 0.7, 12));
    ruote(c, 0.68, 0.5, [[k * 2.2, -0.9], [k * 2.2, 0.7]]);
    c.scatola(0.03, 0.8, 0.7, P.scuro, { x: k * 2.03, y: 2.9, z: -9.2, senza: '' });
    for (let i = 0; i < 5; i++) c.tubo([k * 2.02, 3.2, -7 + i * 2.6], [k * 2.09, 3.2, -7 + i * 2.6], 0.24, P.vetro, 10, 0.24, true);
  }
  ruote(c, 0.5, 0.35, coppie(0.32, -11.2));
  c.tubo([0, 0.5, -11.2], [0, 1.6, -11.2], 0.12, P.acciaio, 8);
}

/** Monomotore da turismo ad ala alta. */
export function aereoPiccolo(c: Cantiere, col: Pasta, fascia: Pasta): void {
  guscio(c, [[-2.55, 0.95, 1.4, 0.3, 0.3], [-2.4, 0.82, 1.52, 0.46, 0.42], [-1.4, 0.72, 1.6, 0.53, 0.46], [-0.5, 0.7, 1.68, 0.56, 0.5], [0.9, 0.72, 1.7, 0.55, 0.48], [2.2, 0.95, 1.62, 0.34, 0.3], [5, 1.3, 1.55, 0.09, 0.08]], (_, t) => ((t > 0.44 && t < 0.56) || t < 0.06 || t > 0.94 ? fascia : col), 0.62, 18);
  guscio(c, [[-1.2, 1.5, 1.62, 0.46, 0.42], [-0.62, 1.5, 2.2, 0.52, 0.48], [0.8, 1.5, 2.24, 0.52, 0.46], [2, 1.45, 1.64, 0.3, 0.26]], (i, t) => (i > 0 && inAlto(t) ? col : i === 2 ? col : P.vetro), 0.45, 16);
  for (const k of [-1, 1]) {
    ala(c, [0, 2.24, -0.05], [k * 5.5, 2.42, 0.02], 1.62, 1.1, 0.13, col);
    ala(c, [0, 1.5, 4.55], [k * 1.75, 1.52, 4.7], 1.05, 0.65, 0.1, col);
    c.tubo([k * 0.55, 0.85, 0.05], [k * 2.6, 2.28, 0.05], 0.035, col, 6);
    c.tubo([k * 0.4, 0.8, 0.35], [k * 1.15, 0.26, 0.4], 0.04, col, 6);
    c.scatola(1.1, 0.02, 0.2, fascia, { x: k * 4.7, y: 2.47, z: 0.55, senza: '' });
  }
  ala(c, [0, 1.4, 4.4], [0, 2.75, 5.05], 1.5, 0.7, 0.1, fascia, true);
  c.tubo([0, 0.85, -1.9], [0, 0.25, -1.98], 0.04, P.acciaio, 6);
  ruote(c, 0.22, 0.14, [[1.18, 0.4], [-1.18, 0.4], [0.001, -1.98]], P.bianco);
  elica(c, [0, 1.18, -2.58], 0.95, 2, P.scuro);
}

/** Scafo: sezioni a V dalla prua (−Z) alla poppa. `bordo` = altezza del bordo sull'acqua, `pesca` = quanto sta sotto. */
function scafo(c: Cantiere, lungo: number, largo: number, bordo: number, pesca: number, fuori: Pasta, dentro: Pasta, ponte: number): void {
  const n = 14;
  const sezione = (t: number, stretto: number): V3[] => {
    const z = -lungo / 2 + t * lungo;
    const w = (largo / 2) * Math.min(1, (t * 2.6) ** 0.62) * (t > 0.75 ? 1 - (t - 0.75) * 0.35 : 1) * stretto;
    const alto = bordo * (1 + 0.55 * (1 - t) ** 2.4);
    const chiglia = -pesca * Math.min(1, t * 4 + 0.05);
    const avanti = -((1 - t) ** 6) * lungo * 0.06;
    return Array.from({ length: n }, (_, j): V3 => {
      const q = j / (n - 1);
      const s = Math.abs(q * 2 - 1);
      const y = chiglia + (alto - chiglia) * s ** 1.6;
      return [Math.sign(0.5 - q) * w * s ** 0.55, y, z + avanti * s];
    });
  };
  const passi = [0.004, 0.06, 0.14, 0.26, 0.42, 0.6, 0.8, 1];
  // l'anello aperto va da destra a sinistra passando sotto: da fuori si vede il fasciame
  c.loft(passi.map((t) => sezione(t, 1)).map((s) => [...s].reverse()), fuori, false);
  c.loft(passi.map((t) => sezione(t, 0.93)), dentro, false);
  const poppa = sezione(1, 1);
  c.faccia([...poppa].reverse(), fuori);
  c.faccia(poppa.map(([x, y, z]): V3 => [x, y, z - 0.08]), dentro);
  // ponte
  const p = passi.slice(1).map((t) => ({ z: -lungo / 2 + t * lungo, w: (largo / 2) * Math.min(1, (t * 2.6) ** 0.62) * (t > 0.75 ? 1 - (t - 0.75) * 0.35 : 1) * 0.92 }));
  for (let i = 0; i < p.length - 1; i++) c.faccia([[-p[i]!.w, ponte, p[i]!.z], [-p[i + 1]!.w, ponte, p[i + 1]!.z], [p[i + 1]!.w, ponte, p[i + 1]!.z], [p[i]!.w, ponte, p[i]!.z]], dentro);
}

export function gozzo(c: Cantiere, col: Pasta): void {
  scafo(c, 5.6, 1.95, 0.55, 0.35, col, P.legno, 0.12);
  for (const z of [-0.9, 0.5, 1.7]) c.scatola(1.7, 0.06, 0.28, P.legno, { y: 0.42, z, senza: '' });
  c.scatola(0.4, 0.55, 0.35, P.scuro, { y: 0.4, z: 2.85, senza: '' });
}

export function peschereccio(c: Cantiere, col: Pasta): void {
  scafo(c, 13.5, 4.1, 1.25, 0.95, col, pasta('vernice', '#c9c4b4'), 0.55);
  c.scatola(2.5, 2.1, 2.7, P.bianco, { y: 0.55, z: 2.3 });
  c.scatola(2.8, 0.12, 3.2, col, { y: 2.65, z: 2.2, senza: '' });
  c.scatola(2.2, 0.65, 0.05, P.vetro, { y: 1.75, z: 0.95, senza: '' });
  for (const k of [-1, 1]) c.scatola(0.05, 0.6, 1.6, P.vetro, { x: k * 1.26, y: 1.78, z: 2.2, senza: '' });
  c.tubo([0, 2.7, 1.6], [0, 6.6, 1.6], 0.08, P.bianco, 7, 0.05);
  c.tubo([0, 3.2, 1.6], [0, 4.4, 5.6], 0.06, P.bianco, 6);
  c.tubo([0, 6.4, 1.6], [0, 1.9, -6.1], 0.015, P.scuro, 4);
  c.tornito([[0.45, 0], [0.45, 0.8]], P.arancio, 12, { x: -0.9, y: 0.55, z: -1 });
  c.scatola(1.1, 0.7, 0.9, P.verde, { x: 0.7, y: 0.55, z: -1.8 });
  c.scatola(1.5, 0.45, 1.4, pasta('vernice', '#2c6b6a'), { y: 0.55, z: 5.2 });
}

export function vela(c: Cantiere, col: Pasta): void {
  scafo(c, 9.4, 2.9, 0.95, 0.7, col, pasta('vernice', '#d8cdb4'), 0.62);
  guscio(c, [[-1.6, 0.6, 0.8, 0.7, 0.6], [-1, 0.6, 1.25, 0.85, 0.7], [1.6, 0.6, 1.3, 0.85, 0.7], [1.8, 0.6, 0.9, 0.8, 0.7]], P.bianco, 0.4, 12);
  c.tubo([0, 0.7, -0.9], [0, 12.4, -0.9], 0.075, P.acciaio, 7, 0.05);
  c.tubo([0, 1.75, -0.9], [0, 1.65, 3.4], 0.06, P.acciaio, 6);
  c.tubo([0, 1.9, -0.8], [0, 1.82, 3.2], 0.16, pasta('vernice', '#2f4d74'), 7);
  for (const [x, z] of [[0, -4.75], [0, 4.6], [1.4, -0.7], [-1.4, -0.7]] as const) c.tubo([x, 0.95, z], [0, 12.2, -0.9], 0.012, P.acciaio, 3);
}

/** Gommone da soccorso: tubolare a ferro di cavallo, console e motori. */
/** Gommone a chiglia rigida, da soccorso: tubolare grande, posto di guida al centro, due motori. */
export function gommone(c: Cantiere, col: Pasta): void {
  const w = 1.12;
  // il tubolare gira da poppa a prua e torna, si alza davanti e finisce a cono dietro
  const giro: V3[] = [[w, 0.5, 3.42], [w, 0.48, 3.1], [w, 0.46, 2.3], [w, 0.46, 1.2], [w, 0.47, 0.1], [w, 0.5, -0.8]];
  for (let i = 1; i < 14; i++) {
    const t = (i / 14) * Math.PI;
    giro.push([Math.cos(t) * w, 0.5 + Math.sin(t) * 0.24, -0.8 - Math.sin(t) * 2.2]);
  }
  for (let i = 5; i >= 0; i--) giro.push([-w, giro[i]![1], giro[i]![2]]);
  const ultimo = giro.length - 1;
  c.condotto(giro, (i) => (i === 0 || i === ultimo ? 0.1 : 0.29), (i) => (i === 0 || i === ultimo - 1 || i === 9 || i === ultimo - 10 ? P.scuro : col), 14);
  // bottaccio e cima di salvataggio lungo il fianco
  const fuori = (r: number, y: number) => giro.slice(1, -1).map(([x, q, z]): V3 => {
    const avanti = Math.min(0, z + 0.8);
    const l = Math.hypot(x, avanti) || 1;
    return [x + (x / l) * r, q + y, z + (avanti / l) * r];
  });
  c.condotto(fuori(0.3, -0.03), 0.035, P.scuro, 6);
  c.condotto(fuori(0.262, 0.17).flatMap((p, i, tutti): V3[] => {
    const q = tutti[i + 1];
    return q ? [p, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.02, (p[2] + q[2]) / 2]] : [p];
  }), 0.011, P.bianco, 5);
  guscio(c, [[-2.75, 0.42, 0.52, 0.06, 0.1], [-2.1, 0.16, 0.42, 0.4, 0.8], [-0.8, 0.03, 0.34, 0.5, 0.98], [3.15, 0, 0.34, 0.55, 0.98]], (_, t) => (inAlto(t) ? P.gomma : P.grigio), 0.6, 16);
  // posto di guida: consolle, parabrezza, volante, sedile
  guscio(c, [[-0.02, 0.32, 0.92, 0.34, 0.3], [0.12, 0.32, 1.16, 0.38, 0.34], [0.5, 0.32, 1.2, 0.39, 0.36], [0.66, 0.32, 1.02, 0.39, 0.36]], P.bianco, 0.3);
  c.storto([0, 1.16, 0.2], [0.42, 0, 0], () => {
    c.scatola(0.66, 0.36, 0.015, P.vetro, { senza: '' });
    for (const x of [-0.34, 0.34]) c.scatola(0.025, 0.38, 0.03, P.acciaio, { x, senza: '' });
  });
  c.storto([0, 1.08, 0.74], [-0.5, 0, 0], () => {
    const ruota = Array.from({ length: 15 }, (_, i): V3 => [Math.cos((i / 14) * 2 * Math.PI) * 0.17, Math.sin((i / 14) * 2 * Math.PI) * 0.17, 0]);
    c.condotto(ruota, 0.014, P.scuro, 6);
    c.scatola(0.32, 0.03, 0.02, P.scuro, { y: -0.015 });
  });
  c.scatola(0.62, 0.02, 0.3, P.scuro, { y: 1.19, z: 0.38 });
  guscio(c, [[1.3, 0.32, 0.78, 0.33, 0.33], [1.36, 0.32, 0.86, 0.36, 0.36], [2.02, 0.32, 0.86, 0.36, 0.36], [2.08, 0.32, 0.8, 0.33, 0.33]], (_, t) => (inAlto(t) ? P.scuro : P.bianco), 0.35);
  guscio(c, [[2.0, 0.84, 1.24, 0.34, 0.32], [2.1, 0.84, 1.28, 0.35, 0.32]], P.scuro, 0.4);
  // specchio di poppa e motori con piede ed elica
  c.scatola(1.62, 0.62, 0.09, P.bianco, { y: 0.12, z: 3.16, senza: '' });
  for (const x of [-0.42, 0.42]) c.in({ x }, () => {
    guscio(c, [[3.24, 0.82, 1.22, 0.13, 0.12], [3.32, 0.72, 1.36, 0.18, 0.16], [3.7, 0.7, 1.4, 0.19, 0.17], [3.86, 0.76, 1.3, 0.15, 0.13]], (_, t) => (t < 0.05 || t > 0.95 || (t > 0.45 && t < 0.55) ? P.grigio : P.scuro), 0.5, 12);
    guscio(c, [[3.34, 0.12, 0.74, 0.03, 0.08], [3.44, 0.02, 0.74, 0.05, 0.1], [3.66, 0.02, 0.74, 0.05, 0.1], [3.76, 0.14, 0.74, 0.02, 0.07]], P.scuro, 0.7, 10);
    c.tubo([0, 0.14, 3.36], [0, 0.14, 3.8], 0.05, P.scuro, 8, 0.035, true);
    for (let i = 0; i < 3; i++) c.storto([0, 0.14, 3.79], [0, 0.5, (i * 2 * Math.PI) / 3], () => c.scatola(0.06, 0.13, 0.012, P.acciaio, { senza: '' }));
  });
  // roll-bar con fanale e antenna
  const arco = (x: number, dy = 0): V3 => [x, 1.95 + dy, 2.86];
  c.condotto([[-0.82, 0.62, 2.62], [-0.8, 1.72, 2.82], [-0.72, 1.9, 2.85], arco(-0.55), arco(0.55), [0.72, 1.9, 2.85], [0.8, 1.72, 2.82], [0.82, 0.62, 2.62]], 0.032, P.acciaio, 8);
  c.tubo([0, 1.95, 2.86], [0, 2.12, 2.86], 0.05, P.lampada, 8, 0.045, true);
  c.tubo([0.4, 1.95, 2.86], [0.46, 3.1, 3], 0.009, P.bianco, 4, 0.004);
}
