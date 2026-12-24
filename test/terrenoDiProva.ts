import { caso, gradino, mescola } from '../src/physics/numeri';
import { Rilievo } from '../src/world/rilievo';

/** Terreno finto per i test: un campo piatto al centro, colline attorno, montagne in fondo, due spiazzi. */
const C = { seme: 11, lato: 5120, celle: 1024, raggioCampo: 330, altezzaDolci: 70, altezzaColline: 260, altezzaMontagne: 1500 };
export const SPIANATE = [
  { nome: 'Collina', x: -640, z: -760, raggio: 26, raccordo: 130 },
  { nome: 'Valle', x: 980, z: 620, raggio: 32, raccordo: 150 },
];

/** Rumore a gradiente in due dimensioni, tra circa -1 e 1, sempre uguale per lo stesso seme. */
function rumore2(x: number, z: number, seme: number): number {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = x - i;
  const w = z - j;
  const g = (a: number, b: number) => {
    const t = caso(i + a + (j + b) * 7919, seme) * Math.PI * 2;
    return Math.cos(t) * (u - a) + Math.sin(t) * (w - b);
  };
  const su = u * u * u * (u * (u * 6 - 15) + 10);
  const sw = w * w * w * (w * (w * 6 - 15) + 10);
  return 1.5 * mescola(mescola(g(0, 0), g(1, 0), su), mescola(g(0, 1), g(1, 1), su), sw);
}

function strati(x: number, z: number, quanti: number, seme: number, crinali = false): number {
  let somma = 0;
  let peso = 0.5;
  let f = 1;
  for (let i = 0; i < quanti; i++) {
    const n = rumore2(x * f, z * f, seme + i * 17);
    somma += peso * (crinali ? (1 - Math.abs(n)) ** 2 : n);
    peso *= 0.5;
    f *= 2.03;
  }
  return somma;
}

const quote: number[] = [];

function formula(x: number, z: number): number {
  const c = C;
  const d = Math.hypot(x / 1.3, z);
  const fuori = gradino(d, c.raggioCampo, c.raggioCampo * 3.2);
  let h = 0;
  if (fuori > 0) {
    const dolci = strati(x / 520, z / 520, 4, C.seme) * c.altezzaDolci;
    const crinali = strati(x / 1500 + 3.7, z / 1500 - 1.3, 5, C.seme + 100, true);
    const lontano = gradino(d, 1700, 7500);
    h = fuori * (dolci + (crinali - 0.42) * mescola(c.altezzaColline, c.altezzaMontagne, lontano) + lontano * 120);
    // le conche non scendono troppo sotto il campo
    if (h < -8) h = -8 - 12 * (1 - Math.exp((h + 8) / 30));
  }
  for (let i = 0; i < quote.length; i++) {
    const s = SPIANATE[i]!;
    const r = Math.hypot(x - s.x, z - s.z);
    if (r < s.raccordo) h = mescola(quote[i]!, h, gradino(r, s.raggio, s.raccordo));
  }
  return h;
}

for (const s of SPIANATE) quote.push(formula(s.x, s.z));

/** Le quote sono sempre le stesse: si calcolano una volta per file di test. */
let griglia: Float32Array | null = null;

export function terrenoDiProva(): Rilievo {
  const n = C.celle + 1;
  if (!griglia) {
    griglia = new Float32Array(n * n);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) griglia[r * n + c] = formula((c * C.lato) / C.celle - C.lato / 2, (r * C.lato) / C.celle - C.lato / 2);
  }
  return new Rilievo(C.lato, C.celle, griglia);
}
