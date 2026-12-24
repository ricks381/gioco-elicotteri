import { Banco } from '../../src/audio/banco';
import { C, type Canale, filaVuota, type Strato, STRATI, type Volume } from '../../src/audio/canali';
import { CONTINUI_DA_SENTIRE as CONTINUI, LUOGHI_DA_SENTIRE as LUOGHI, passaggio, type Valori } from '../../src/audio/esempi';
import { type Suono, SUONI } from '../../src/audio/ricette';

export interface Scena {
  secondi: number;
  valori: Valori;
  /** Valori che cambiano nel tempo. */
  nel?: (t: number) => Valori;
  strati?: readonly Strato[];
  volumi?: Partial<Record<Volume, number>>;
  /** Suoni brevi: a che secondo, quale, quanto forte. */
  colpi?: readonly (readonly [number, Suono, number?])[];
}

export const FS = 48_000;
const VOLO: Valori = { vivo: 1, giri: 1, turbina: 1, sforzo: 0.55, spinta: 1, pedali: 0.4, distanza: 26, doppler: 1, eco: 7 };
const SH: Valori = { ...VOLO, tipo: 0, dietro: 0 };
const CH: Valori = { ...VOLO, tipo: 1, dietro: 0 };
const dolce = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));

/** Accensione e spegnimento come li fa la turbina del gioco: 25 secondi e poi 30. */
const accensione = (t: number): Valori => {
  if (t < 28) {
    const giri = Math.min(1, dolce(t, 4, 26) ** 1.8);
    return { starter: t < 1 ? t : t < 18 ? 1 : dolce(20 - t, 0, 2), turbina: Math.min(1, dolce(t, 1.5, 15) ** 0.9), giri, spinta: 0.3 * giri, sforzo: 0.25 };
  }
  const giu = t - 28;
  return { starter: 0, turbina: Math.exp(-giu / 4), giri: Math.max(0, 1 - giu / 24) ** 1.6, spinta: 0.1, sforzo: 0 };
};

const coppie = (nome: string, f: (base: Valori) => Omit<Scena, 'secondi'> & { secondi?: number }): Record<string, Scena> => ({
  [`seahawk-${nome}`]: { secondi: 6, ...f(SH) },
  [`chinook-${nome}`]: { secondi: 6, ...f(CH) },
});

const SOLI = Object.fromEntries(STRATI.flatMap((s) => Object.entries(coppie(`solo-${s}`, (v) => ({ valori: { ...v, aria: s === 'vento' ? 60 : 0 }, strati: [s] })))));

export const SCENE: Record<string, Scena> = {
  ...coppie('fermo', (v) => ({ valori: v })),
  ...coppie('sforzo', (v) => ({ valori: { ...v, sforzo: 1.05, spinta: 1.45 } })),
  ...coppie('veloce', (v) => ({ valori: { ...v, sforzo: 0.75, aria: 65, distanza: 30 } })),
  ...coppie('virata', (v) => ({ valori: { ...v, schiocco: 1, spinta: 1.3, aria: 35, sforzo: 0.7 } })),
  ...coppie('cabina', (v) => ({ valori: { ...v, dentro: 1, distanza: 3, aria: 45 } })),
  ...coppie('cabina-aperta', (v) => ({ valori: { ...v, dentro: 1, aperto: 1, distanza: 3, aria: 20 } })),
  ...coppie('100m', (v) => ({ valori: { ...v, distanza: 100 } })),
  ...coppie('500m', (v) => ({ valori: { ...v, distanza: 500 } })),
  ...coppie('1500m', (v) => ({ valori: { ...v, distanza: 1500 } })),
  ...coppie('passaggio', (v) => ({ secondi: 20, valori: { ...v, aria: 55 }, nel: passaggio })),
  ...coppie('accensione', (v) => ({ secondi: 54, valori: { ...v, giri: 0, turbina: 0, spinta: 0, sforzo: 0 }, nel: accensione })),
  ...SOLI,
  'chinook-da-davanti': { secondi: 6, valori: { ...CH, dietro: 11.7, fronte: 1 } },

  // --- luoghi, senza elicottero
  ...Object.fromEntries(Object.entries(LUOGHI).map(([n, [, valori]]) => [n, { secondi: ({ paese: 24, riva: 20, tempesta: 20 } as Record<string, number>)[n] ?? 12, valori }])),

  // --- cose che continuano
  portellone: { secondi: 4, valori: { distanza: 20 }, nel: (t) => ({ motorino: t < 3 ? 120 : 0 }) },
  verricello: { secondi: 8, valori: { distanza: 20 }, nel: (t) => ({ verricello: t < 7 ? 1.5 : 0, tiro: t > 3.5 ? 1 : 0 }) },
  corda: { secondi: 8, valori: CONTINUI.corda[1] },
  rullaggio: { secondi: 6, valori: {}, nel: (t) => ({ rotola: Math.min(14, t * 4) }) },
  sabbia: { secondi: 6, valori: CONTINUI.sabbia[1] },
  gocce: { secondi: 6, valori: CONTINUI.gocce[1] },
  spruzzi: { secondi: 6, valori: CONTINUI.spruzzi[1] },
  radio: { secondi: 4, valori: {}, nel: (t) => ({ radio: t > 0.1 && t < 3.4 ? 1 : 0 }), colpi: [[0.02, 'radioApre'], [3.4, 'radioChiude']] },

  /** Il caso peggiore: tutto insieme, tutto al massimo. Non deve mai superare il tetto. */
  tutto: {
    secondi: 12,
    valori: { ...CH, distanza: 6, sforzo: 1.2, spinta: 1.6, schiocco: 1, aria: 70, vortice: 1, soffio: 1, sabbia: 1, gocce: 1, spruzzi: 1, cigola: 1, verricello: 2, tiro: 1.3, motorino: 120, rotola: 20, radio: 1, riva: 1, largo: 1, onde: 3.2, vento: 20, pioggia: 1, gabbiani: 1, paese: 1, notte: 1, porto: 1, bosco: 1, torrente: 1, fischia: 1 },
    volumi: { generale: 1, elicottero: 1, ambiente: 1, avvisi: 1 },
    colpi: [[1, 'schianto', 1], [2, 'metallo', 1], [2.02, 'legno', 1], [3, 'terreno'], [3.5, 'sovraccarico'], [4, 'giriBassi'], [5, 'tuono', 1], [6, 'tesa', 1], [7, 'spruzzo', 1], [8, 'grave']],
  },
};
for (const s of SUONI) SCENE[`colpo-${s}`] = { secondi: ['campana', 'tuono', 'sirena', 'schianto'].includes(s) ? 5 : 2, valori: {}, colpi: [[0.1, s, 1]] };

/** Registra una scena fuori dal tempo reale, con gli stessi calcoli che girano sull'iPad. */
export function registra({ secondi, valori, nel, strati, volumi, colpi = [] }: Scena, fs = FS): { sinistra: Float32Array; destra: Float32Array; frena: number; tempo: number } {
  const b = new Banco(fs, 7);
  if (strati) b.strati(Object.fromEntries(strati.map((s) => [s, 1])));
  for (const [v, q] of Object.entries(volumi ?? { generale: 1, elicottero: 1, ambiente: 1, avvisi: 1 })) b.volume(v as Volume, q, true);
  const n = Math.floor((secondi * fs) / 128) * 128;
  const sinistra = new Float32Array(n);
  const destra = new Float32Array(n);
  const [bs, bd] = [new Float32Array(128), new Float32Array(128)];
  const fila = filaVuota();
  const attesa = [...colpi];
  let frena = 1;
  const inizio = performance.now();
  for (let i = 0; i < n; i += 128) {
    // il gioco parla 60 volte al secondo
    if (i % 768 === 0) {
      for (const [k, v] of Object.entries({ ...valori, ...nel?.(i / fs) })) fila[C[k as Canale]] = v;
      b.imposta(fila);
    }
    while (attesa[0] && attesa[0][0] * fs <= i) {
      const [, nome, quanto] = attesa.shift()!;
      b.suona(nome, quanto);
    }
    b.rendi(bs, bd, 128);
    frena = Math.min(frena, b.limitatore.guadagno);
    sinistra.set(bs, i);
    destra.set(bd, i);
  }
  return { sinistra, destra, frena, tempo: (performance.now() - inizio) / 1000 / secondi };
}

/** Ciò che il gioco ha mandato davvero ai suoni, con il fotogramma in cui l'ha mandato (60 al secondo). */
export type Mandato = [number, number[] | { suona: Suono; quanto: number; lato: number } | { volumi: Partial<Record<Volume, number>> } | { strati: Partial<Record<Strato, number>> }];

/** Rifà fuori dal tempo reale il suono di un volo registrato. */
export function riproduci(mandati: readonly Mandato[], fs = FS): { sinistra: Float32Array; destra: Float32Array; frena: number } {
  const b = new Banco(fs, 7);
  const n = Math.floor(((mandati.at(-1)![0] / 60) * fs) / 128) * 128;
  const [sinistra, destra] = [new Float32Array(n), new Float32Array(n)];
  const [bs, bd] = [new Float32Array(128), new Float32Array(128)];
  let [k, frena] = [0, 1];
  for (let i = 0; i < n; i += 128) {
    for (; k < mandati.length && (mandati[k]![0] / 60) * fs <= i; k++) {
      const m = mandati[k]![1];
      if (Array.isArray(m)) b.imposta(m);
      else if ('suona' in m) b.suona(m.suona, m.quanto, m.lato);
      else if ('volumi' in m) for (const [v, q] of Object.entries(m.volumi)) b.volume(v as Volume, q);
      else b.strati(m.strati);
    }
    b.rendi(bs, bd, 128);
    frena = Math.min(frena, b.limitatore.guadagno);
    sinistra.set(bs, i);
    destra.set(bd, i);
  }
  return { sinistra, destra, frena };
}
