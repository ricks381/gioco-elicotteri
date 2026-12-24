import { Cantiere, dado, pasta, type Pasta, type V3 } from './cantiere';
import { AUTO } from './aeroporto';
import { facciata, finestrature, lampione, P, palazzina, piazzolaH } from './edifici';
import { TRICOLORE } from './fuorimano';
import { LUOGHI } from './luoghi';
import type { Luce } from './luci';
import { camion, furgone, trattorino } from './mezzi';
import type { Rilievo } from './rilievo';
import { fitta } from './strade';

const Y = LUOGHI.porto.y;
/** Filo della banchina e quota del suo piano. */
const FILO = -556;
const PIANO = Y + 0.12;
const CONTAINER = ['#8e3324', '#2d5476', '#4d6b4a', '#b8862c', '#6f7579', '#7a4a2c', '#b0b4b3', '#264d4a'].map((c) => pasta('lamiera', c));

/** Container da 20 o 40 piedi, con porte e angolari. */
export function container(c: Cantiere, lungo: number, col: Pasta): void {
  c.scatola(2.44, 2.59, lungo, col, { senza: 's' });
  for (const x of [-1.2, 1.2]) for (const z of [-1, 1]) c.scatola(0.14, 2.62, 0.14, P.lamieraScura, { x: x * 0.985, z: z * (lungo / 2 - 0.05) });
  for (const x of [-0.75, -0.3, 0.3, 0.75]) c.tubo([x, 0.15, lungo / 2 + 0.05], [x, 2.45, lungo / 2 + 0.05], 0.025, P.acciaio, 4);
}

/** Gru di banchina a cavalletto: gambe, braccio sull'acqua, cabina, cavi e telaio per i container. */
function gru(c: Cantiere, luci: Luce[], col: Pasta, carrello: number): void {
  const [g, l, a] = [7, 9, 25];
  for (const x of [-g, g]) {
    for (const z of [-l, l]) {
      c.scatola(1.1, a, 1.1, col, { x, y: 1.2, z, urto: true });
      c.scatola(1.7, 1.2, 3, P.scuro, { x, z });
    }
    c.scatola(0.9, 1.1, l * 2, col, { x, y: 6, senza: '' });
    c.scatola(1, 1.3, l * 2, col, { x, y: a - 0.4, senza: '' });
    c.tubo([x, 7, -l], [x, a - 1, l], 0.28, col, 6);
  }
  for (const z of [-l, l]) {
    c.scatola(g * 2, 1.2, 0.9, col, { y: a - 0.4, z, senza: '' });
    c.scatola(g * 2, 0.9, 0.8, col, { y: 12, z, senza: '' });
  }
  // braccio: due travi verso il mare e verso il piazzale
  const [m, t] = [-44, 22];
  for (const z of [-2.4, 2.4]) {
    c.scatola(t - m, 1.7, 0.7, col, { x: (t + m) / 2, y: a + 1, z, senza: '' });
    c.tubo([0, a + 14, z * 0.6], [m + 3, a + 2.7, z], 0.14, col, 5);
    c.tubo([0, a + 14, z * 0.6], [t - 2, a + 2.7, z], 0.14, col, 5);
    for (const x of [-4, 4]) c.tubo([x, a + 2, z], [0, a + 14, z * 0.6], 0.3, col, 6);
  }
  for (let x = m; x <= t; x += 6) c.scatola(0.4, 0.5, 5, col, { x, y: a + 1.2, senza: '' });
  c.scatola(9, 3.4, 5.4, P.bianco, { x: 14, y: a + 2.7, senza: '' });
  c.scatola(5, 0.6, 5.4, P.scuro, { x: carrello, y: a + 0.4, senza: '' });
  // cabina del gruista con i vetri inclinati
  c.scatola(2.6, 2.4, 2.4, P.bianco, { x: carrello + 4, y: a - 2.1, senza: '' });
  c.scatola(0.06, 1.7, 2.1, P.vetro, { x: carrello + 2.67, y: a - 1.9, senza: '' });
  // cavi e telaio
  const giu = 13;
  for (const x of [-1, 1]) for (const z of [-2, 2]) c.tubo([carrello + x, a + 0.4, z], [carrello + x * 0.9, giu + 0.5, z], 0.035, P.scuro, 3);
  c.scatola(2.4, 0.4, 6, P.giallo, { x: carrello, y: giu, senza: '' });
  c.urto(t - m, 3.5, 6, { x: (t + m) / 2, y: a + 0.4 });
  for (const x of [m, t]) {
    const q = c.punto(x, a + 3, 0);
    luci.push({ x: q.x, y: q.y, z: q.z, colore: '#ff2a1a', grande: 1, lampeggia: 2, giorno: true });
  }
  for (const z of [-l, l]) {
    const q = c.punto(-g - 0.8, a - 0.8, z);
    luci.push({ x: q.x, y: q.y, z: q.z, colore: '#fff0cc', grande: 1.8 });
  }
}

/** Capannone basso con tetto in lamiera e portoni. */
export function magazzino(c: Cantiere, l: number, a: number, p: number, muro: Pasta, tetto: Pasta, caso: () => number): void {
  c.scatola(l, a, p, muro, { senza: 'sa', urto: true });
  c.scatola(l + 0.1, 1, p + 0.1, P.cemento, { senza: 's' });
  c.in({ y: a }, () => c.capanna(l, p, p * 0.14, 0.5, tetto, muro));
  c.urto(l, p * 0.1, p * 0.6, { y: a });
  for (const lato of ['s', 'n'] as const) facciata(c, l, p, lato, (largo) => {
    const n = Math.floor(largo / 9);
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 9;
      c.scatola(4.4, 4.2, 0.12, P.lamieraScura, { x, z: 0.03, senza: 's' });
      c.scatola(4.9, 0.3, 0.3, P.giallo, { x, y: 4.2, z: 0.1, senza: '' });
    }
    finestrature(c, largo, [a - 1.3], 3, 2, 0.8, P.scuro, caso);
  });
}

/** Porto: banchina, gru, container, magazzini, moli, scogliera che ripara e fanali. */
export function porto(luci: Luce[], rilievo: Rilievo): { muri: Cantiere; terra: Cantiere } {
  const caso = dado(404);
  const quota = (x: number, z: number) => rilievo.altezza(x, z);
  const c = new Cantiere();
  const terra = new Cantiere();
  const scuro = pasta('cemento', '#7d7a72');
  const alghe = pasta('cemento', '#4a4c3c');

  // --- banchina: muro a picco sull'acqua e piano in cemento
  c.scatola(1.4, 9.4, 352, scuro, { x: FILO + 0.7, y: -7, z: 900, senza: 's' });
  c.scatola(1.45, 1.9, 352.1, alghe, { x: FILO + 0.7, y: -1.3, z: 900, senza: 'sa' });
  c.urto(24, 9.5, 352, { x: FILO + 12, y: PIANO - 9.5, z: 900 });
  for (let x = FILO + 0.7; x < -505; x += 17) for (let z = 724; z < 1076; z += 16) {
    const k = 0.92 + caso() * 0.12;
    terra.lastra(x, z, Math.min(x + 17, -505), Math.min(z + 16, 1076), PIANO, { strato: P.cemento.strato, rgb: [P.cemento.rgb[0] * k, P.cemento.rgb[1] * k, P.cemento.rgb[2] * k] });
  }
  for (let z = 732; z < 1070; z += 60) terra.lastra(-505, z, -434.5, Math.min(z + 60, 1070), PIANO - 0.03, P.asfaltoVecchio);
  terra.lastra(FILO + 1.6, 726, FILO + 1.9, 1074, PIANO + 0.015, P.segnoGiallo);
  for (const x of [FILO + 4, FILO + 18]) c.scatola(0.12, 0.05, 230, P.acciaio, { x, y: PIANO, z: 850 });
  for (let z = 735; z < 1075; z += 14) {
    c.tornito([[0.24, 0], [0.18, 0.35], [0.33, 0.45], [0.3, 0.6], [0.01, 0.65]], P.scuro, 9, { x: FILO + 1, y: PIANO, z });
    c.scatola(0.45, 1.8, 0.9, P.gomma, { x: FILO - 0.2, y: 0.2, z: z + 7, senza: '' });
  }

  // --- due gru e il deposito dei container
  c.in({ x: FILO + 11, y: PIANO, z: 800 }, () => gru(c, luci, pasta('vernice', '#2b5f8f'), -24), true);
  c.in({ x: FILO + 11, y: PIANO, z: 882 }, () => gru(c, luci, pasta('vernice', '#b9541f'), -9), true);
  for (let i = 0; i < 6; i++) for (let j = 0; j < 7; j++) {
    const lungo = j % 3 === 1 ? 12.19 : 6.06;
    const [x, z] = [-520 + i * 2.9 + (i > 2 ? 9 : 0), 748 + j * 14.4];
    const alto = Math.floor(caso() * 3.7);
    c.in({ x, y: PIANO, z }, () => {
      for (let k = 0; k < alto; k++) c.in({ y: k * 2.6, x: (caso() - 0.5) * 0.1, giro: caso() < 0.5 ? 0 : Math.PI }, () => container(c, lungo, CONTAINER[Math.floor(caso() * CONTAINER.length)]!));
      if (alto) c.urto(2.44, alto * 2.6, lungo);
    });
  }
  // --- magazzini, uffici della capitaneria, mercato del pesce
  c.in({ x: -404, y: 2.4, z: 815, giro: Math.PI / 2 }, () => magazzino(c, 48, 7, 24, pasta('intonaco', '#c9a77f'), pasta('lamiera', '#7b4a38'), caso), true);
  c.in({ x: -404, y: 2.4, z: 872, giro: Math.PI / 2 }, () => magazzino(c, 48, 7, 24, pasta('intonaco', '#d8cfb8'), pasta('lamiera', '#5c6a6c'), caso), true);
  c.in({ x: -450, y: 2.4, z: 1052 }, () => {
    palazzina(c, 20, 9.8, 11, pasta('intonaco', '#d98f6a'), P.bianco, caso, 3, { s: 2, n: -3 });
    c.scatola(4.5, 4, 4.5, P.bianco, { x: -4, y: 9.6, urto: true });
    for (const lato of ['s', 'n', 'e', 'o'] as const) c.in({ x: -4, y: 9.6 }, () => facciata(c, 4.5, 4.5, lato, () => c.scatola(4.2, 1.5, 0.06, P.vetro, { y: 1.7, senza: '' })));
    c.scatola(5.2, 0.3, 5.2, P.cemento, { x: -4, y: 13.6, senza: '' });
    c.tubo([-4, 13.9, 0], [-4, 19, 0], 0.07, P.bianco, 5, 0.03);
    c.bandiera([-3.96, 18.1, 0], TRICOLORE, 1.3);
  }, true);

  // --- molo commerciale verso il largo
  c.scatola(118, 11.5, 20, scuro, { x: FILO - 58, y: -9, z: 748, urto: true, senza: 's' });
  c.scatola(118.1, 1.9, 20.1, alghe, { x: FILO - 58, y: -1.3, z: 748, senza: 'sa' });
  terra.lastra(FILO - 117, 738, FILO + 1, 758, PIANO - 0.005, P.cemento);
  for (let x = FILO - 112; x < FILO - 4; x += 16) for (const k of [-1, 1]) {
    c.tornito([[0.24, 0], [0.18, 0.35], [0.33, 0.45], [0.01, 0.6]], P.scuro, 8, { x, y: PIANO, z: 748 + k * 9.2 });
    c.scatola(0.9, 1.8, 0.4, P.gomma, { x: x + 8, y: 0.2, z: 748 + k * 10.2, senza: '' });
  }
  for (let x = FILO - 100; x < FILO; x += 32) lampione(c, luci, x, 739.5, 0, 8, PIANO);
  for (const [i, x] of [-24, -34, -60, -92].entries()) c.in({ x: FILO + x, y: PIANO, z: 752, giro: Math.PI / 2 }, () => (container(c, i % 2 ? 12.19 : 6.06, CONTAINER[(i * 3) % 8]!), c.urto(2.44, 2.6, i % 2 ? 12.19 : 6.06)));

  // --- pontili di legno per le barche piccole
  for (const z of PONTILI) {
    for (let i = 0; i < 28; i++) c.scatola(1.92, 0.1, 2.6, P.legno, { x: FILO - 1 - i * 1.98, y: 1, z, senza: '' });
    c.urto(56, 0.25, 2.6, { x: FILO - 28, y: 0.86, z });
    for (let i = 0; i < 9; i++) for (const k of [-1.2, 1.2]) c.tubo([FILO - 2 - i * 6.6, -7.5, z + k], [FILO - 2 - i * 6.6, 1.9, z + k], 0.15, P.legnoScuro, 6, 0.14, true);
    c.scatola(3, 0.14, 2.4, P.legno, { x: FILO + 0.8, y: 1.6, z, senza: '' });
    luci.push({ x: FILO - 55, y: 2.2, z, colore: '#ffd9a0', grande: 0.9 });
  }

  // --- piazzola per gli elicotteri
  const h = LUOGHI.porto.piazzola;
  terra.in({ x: h.x, y: PIANO - 0.02, z: h.z }, () => piazzolaH(terra, luci, 14, 0.02, P.piazzola, 12));

  // --- scogliera: corpo inclinato e massi buttati alla rinfusa
  const asse = fitta([[FILO + 6, 1088], [-600, 1112], [-680, 1110], [-752, 1070], [-792, 1000], [-800, 925]], 6);
  const pietra = pasta('cemento', '#6d685e');
  const anelli = asse.map(([x, z], i): V3[] => {
    const [a, b] = [asse[Math.max(0, i - 1)]!, asse[Math.min(asse.length - 1, i + 1)]!];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [nx, nz] = [-(b[1] - a[1]) / d, (b[0] - a[0]) / d];
    const fondo = Math.min(quota(x, z), 0) - 1;
    const largo = (3.4 - fondo) * 1.35;
    const fine = i > asse.length - 4 ? 0.75 : 1;
    return ([[3.2 + largo, fondo], [3.2 + largo * 0.52, fondo * 0.45 + 1], [3.2, 3], [-3.2, 3], [-3.2 - largo * 0.52, fondo * 0.45 + 1], [-3.2 - largo, fondo]] as const).map(([k, y]): V3 => [x + nx * k * fine + (caso() - 0.5), y + (Math.abs(k) > 3.3 ? (caso() - 0.5) * 1.2 : 0), z + nz * k * fine + (caso() - 0.5)]);
  });
  c.loft(anelli.map((a) => [...a].reverse()), (_, j) => (j === 2 ? P.cementoScuro : pietra), false);
  c.faccia([...anelli.at(-1)!].reverse(), pietra);
  for (let i = 0; i < asse.length - 1; i += 2) {
    const [a, b] = [asse[i]!, asse[Math.min(asse.length - 1, i + 2)]!];
    c.urto(Math.hypot(b[0] - a[0], b[1] - a[1]) + 1, 6, 9, { x: (a[0] + b[0]) / 2, y: -3, z: (a[1] + b[1]) / 2, giro: Math.atan2(-(b[1] - a[1]), b[0] - a[0]) });
  }
  for (const [x, z] of asse) for (let k = 0; k < 11; k++) {
    const lato = caso() < 0.5 ? -1 : 1;
    const via = 4 + caso() * 9;
    const t = caso() * 6.28;
    // più fuori si sta, più il masso è in basso
    const y = 2.7 - (via - 4) * 0.72 + (caso() - 0.5);
    const r = 1 + caso() * 1.5;
    const i = asse.findIndex((q) => q[0] === x && q[1] === z);
    const [a, b] = [asse[Math.max(0, i - 1)]!, asse[Math.min(asse.length - 1, i + 1)]!];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    c.masso([x - ((b[1] - a[1]) / d) * via * lato + Math.cos(t) * 2, y, z + ((b[0] - a[0]) / d) * via * lato + Math.sin(t) * 2], r, caso() * 6.28);
  }
  // fanali d'ingresso: rosso a sinistra entrando, verde a destra
  for (const [x, z, col, luce] of [[-800, 925, P.verde, '#4dff7a'], [FILO - 113, 748, P.rosso, '#ff2a1a']] as const) {
    c.in({ x, y: x < -700 ? 2.9 : PIANO, z }, () => {
      c.tornito([[1.3, -0.5], [1.3, 0.6], [0.9, 0.7], [0.7, 5], [1.1, 5.2], [1.1, 5.4]], col === P.verde ? pasta('vernice', '#1f7a45') : P.rosso, 14);
      c.tornito([[0.45, 5.4], [0.45, 6.3], [0.6, 6.35], [0.01, 6.9]], P.bianco, 10);
      c.urtoTondo(1.2, 6.5);
    }, true);
    luci.push({ x, y: (x < -700 ? 2.9 : PIANO) + 5.9, z, colore: luce, grande: 2.2, lampeggia: 1.3, giorno: true });
  }

  // --- lampioni e mezzi di servizio
  for (let z = 750; z < 1070; z += 40) lampione(c, luci, -436.5, z, -Math.PI / 2, 8, 2.5);
  for (const z of [940, 1000, 1060]) lampione(c, luci, FILO + 22, z, Math.PI / 2, 8, PIANO);
  c.in({ x: -452, y: 2.52, z: 905, giro: 0.1 }, () => (camion(c, pasta('vernice', '#c9ccce'), pasta('vernice', '#34597d')), c.urto(2.5, 3.4, 8.4)), true);
  c.in({ x: -447, y: 2.52, z: 925, giro: 0.1 }, () => (furgone(c, AUTO[4]!), c.urto(2, 2.4, 5.3)), true);
  c.in({ x: -495, y: PIANO, z: 868, giro: 1.4 }, () => (trattorino(c, P.arancio), c.urto(1.6, 1.9, 3.2)), true);
  // roba da pescatori sulla banchina: rotoli di cima e pile di cassette del pesce
  for (let i = 0; i < 12; i++) c.in({ x: FILO + 5 + caso() * 5, y: PIANO, z: 950 + caso() * 110, giro: caso() * 3 }, () => {
    if (caso() < 0.5) {
      const tinta = pasta('intonaco', caso() < 0.5 ? '#3f6f8c' : '#b9b3a2');
      const [pile, alte] = [1 + Math.floor(caso() * 3), 2 + Math.floor(caso() * 4)];
      for (let p = 0; p < pile; p++) for (let k = 0; k < Math.max(1, alte - p); k++) {
        const d = { x: p * 0.52 + (caso() - 0.5) * 0.04, z: (caso() - 0.5) * 0.06 };
        c.scatola(0.44, 0.17, 0.76, tinta, { ...d, y: k * 0.2 });
        c.scatola(0.48, 0.03, 0.8, tinta, { ...d, y: k * 0.2 + 0.17 });
      }
    } else {
      // giri di cima uno sull'altro, con il buco in mezzo
      const giri = 3 + Math.floor(caso() * 3);
      const r = 0.42 + caso() * 0.16;
      const fuori = Array.from({ length: giri }, (_, k) => [[r, k * 0.1], [r + 0.05, k * 0.1 + 0.05]] as const).flat();
      const cima = giri * 0.1;
      c.tornito([...fuori, [r, cima], [r * 0.72, cima + 0.03], [r * 0.5, cima], [r * 0.48, 0.02], [0.01, 0.02]], pasta('intonaco', caso() < 0.6 ? '#a08c62' : '#6f7265'), 14);
    }
  });
  return { muri: c, terra };
}

export const PONTILI = [968, 1003, 1038] as const;
/** Dove comincia l'acqua davanti alla banchina. */
export const BANCHINA = FILO;
