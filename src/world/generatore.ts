import type { MappeSuolo } from './suolo';

/** Apre i file del terreno su un altro processore, mentre si scaricano i modelli. */
const io = globalThis as unknown as { onmessage: ((e: MessageEvent<Richiesta>) => void) | null; postMessage(m: Mondo, trasferisci: Transferable[]): void };

export interface Richiesta {
  altezze: ArrayBuffer;
  suolo: ArrayBuffer;
  alberi: ArrayBuffer;
  celle: number;
  passo: number;
  lontano: { celle: number; passo: number };
  /** Lato in celle dei riquadri più piccoli e numero di livelli del disegno. */
  foglia: number;
  livelli: number;
}

/** Alberi e cespugli, già in ordine per quadrati di 320 metri. */
export interface Alberi {
  /** x, quota, z, altezza della pianta. */
  posti: Float32Array;
  tipi: Uint8Array;
}

export interface Mondo {
  griglia: Float32Array;
  lontana: Float32Array;
  /** Inclinazione in x e z del terreno, da 0 a 255. */
  pendenze: Uint8Array;
  lontanePendenze: Uint8Array;
  suolo: MappeSuolo;
  alberi: Alberi;
  /** Per ogni livello, quota minima e massima di ogni riquadro. */
  estremi: Float32Array[];
}

const apri = async (b: ArrayBuffer): Promise<ArrayBuffer> => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();

/** Ricostruisce le quote dagli scarti con i vicini (vedi `differenze` in `tools/mondo/attrezzi.py`). */
function quote(alti: Uint8Array, bassi: Uint8Array, n: number, scala: number, zero: number): Float32Array {
  const esce = new Float32Array(n * n);
  const q = new Int32Array(n * n);
  for (let r = 0, k = 0; r < n; r++) {
    for (let c = 0; c < n; c++, k++) {
      const v = (alti[k]! << 8) | bassi[k]!;
      const p = r && c ? q[k - 1]! + q[k - n]! - q[k - n - 1]! : c ? q[k - 1]! : r ? q[k - n]! : 0;
      q[k] = p + ((v >> 1) ^ -(v & 1));
      esce[k] = (q[k]! - zero) * scala;
    }
  }
  return esce;
}

function inclina(h: Float32Array, n: number, passo: number): Uint8Array {
  const esce = new Uint8Array(n * n * 2);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const [a, b] = [Math.max(0, c - 1), Math.min(n - 1, c + 1)];
      const [d, e] = [Math.max(0, r - 1), Math.min(n - 1, r + 1)];
      const dx = (h[r * n + b]! - h[r * n + a]!) / ((b - a) * passo);
      const dz = (h[e * n + c]! - h[d * n + c]!) / ((e - d) * passo);
      const l = Math.sqrt(dx * dx + 1 + dz * dz);
      const k = (r * n + c) * 2;
      esce[k] = (-dx / l) * 127 + 128;
      esce[k + 1] = (-dz / l) * 127 + 128;
    }
  }
  return esce;
}

/** Quota minima e massima di ogni riquadro, dal livello più fine al più grosso. */
function estremi(h: Float32Array, celle: number, foglia: number, livelli: number): Float32Array[] {
  const n = celle + 1;
  let lato = celle / foglia;
  const primo = new Float32Array(lato * lato * 2);
  for (let r = 0; r < lato; r++) {
    for (let c = 0; c < lato; c++) {
      let [min, max] = [Infinity, -Infinity];
      for (let i = 0; i <= foglia; i++) {
        for (let j = 0, k = (r * foglia + i) * n + c * foglia; j <= foglia; j++, k++) {
          const v = h[k]!;
          if (v < min) min = v;
          if (v > max) max = v;
        }
      }
      primo.set([min, max], (r * lato + c) * 2);
    }
  }
  const esce = [primo];
  for (let i = 1; i < livelli; i++) {
    const sotto = esce[i - 1]!;
    const meta = lato / 2;
    const v = new Float32Array(meta * meta * 2);
    for (let r = 0; r < meta; r++) {
      for (let c = 0; c < meta; c++) {
        const figli = [r * 2 * lato + c * 2, r * 2 * lato + c * 2 + 1, (r * 2 + 1) * lato + c * 2, (r * 2 + 1) * lato + c * 2 + 1];
        v.set([Math.min(...figli.map((f) => sotto[f * 2]!)), Math.max(...figli.map((f) => sotto[f * 2 + 1]!))], (r * meta + c) * 2);
      }
    }
    esce.push(v);
    lato = meta;
  }
  return esce;
}

function mappe(b: Uint8Array, n: number): MappeSuolo {
  const t = n * n;
  const pezzo = (i: number) => b.subarray(i * t, (i + 1) * t);
  const [a0, a1, a2, a3, a4, vie, sterrate] = [0, 1, 2, 3, 4, 5, 6].map(pezzo) as [Uint8Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array];
  const duri = new Uint8Array(t * 4);
  const strade = new Uint8Array(t * 2);
  const colture = new Uint8Array(t);
  for (let k = 0; k < t; k++) {
    duri[k * 4] = (a0[k]! >> 4) * 17;
    duri[k * 4 + 1] = (a0[k]! & 15) * 17;
    duri[k * 4 + 2] = (a1[k]! >> 4) * 17;
    duri[k * 4 + 3] = (a1[k]! & 15) * 17;
    strade[k * 2] = vie[k]!;
    strade[k * 2 + 1] = (a4[k]! >> 4) * 17;
    colture[k] = ((a4[k]! & 15) << 4) | sterrate[k]!;
  }
  // neve, terra e bosco cambiano piano: basta un nodo ogni due
  const m = (n - 1) / 2 + 1;
  const verdi = new Uint8Array(m * m * 4);
  for (let r = 0; r < m; r++) {
    for (let c = 0; c < m; c++) {
      let [s0, s1, s2, s3, quanti] = [0, 0, 0, 0, 0];
      for (let i = -1; i <= 1; i++) {
        for (let j = -1; j <= 1; j++) {
          const [rr, cc] = [r * 2 + i, c * 2 + j];
          if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
          const peso = (2 - Math.abs(i)) * (2 - Math.abs(j));
          const k = rr * n + cc;
          s0 += (a2[k]! >> 4) * peso;
          s1 += (a2[k]! & 15) * peso;
          s2 += (a3[k]! >> 4) * peso;
          s3 += (a3[k]! & 15) * peso;
          quanti += peso;
        }
      }
      verdi.set([(s0 / quanti) * 17, (s1 / quanti) * 17, (s2 / quanti) * 17, (s3 / quanti) * 17], (r * m + c) * 4);
    }
  }
  return { n, duri, verdi, mezzi: m, vie: strade, colture };
}

async function lavora(d: Richiesta): Promise<void> {
  const [alt, suolo, alb] = (await Promise.all([d.altezze, d.suolo, d.alberi].map(apri))).map((b) => new Uint8Array(b)) as [Uint8Array, Uint8Array, Uint8Array];
  const n = d.celle + 1;
  const m = d.lontano.celle + 1;
  const [t, u] = [n * n, m * m];
  const griglia = quote(alt.subarray(0, t), alt.subarray(t, 2 * t), n, 0.025, 4800);
  const lontana = quote(alt.subarray(2 * t, 2 * t + u), alt.subarray(2 * t + u), m, 0.1, 10000);
  const quanti = alb.length / 6;
  const [ax, az] = [new Uint16Array(alb.buffer, 0, quanti), new Uint16Array(alb.buffer, quanti * 2, quanti)];
  const posti = new Float32Array(quanti * 4);
  const mezzo = (d.celle * d.passo) / 2;
  for (let i = 0; i < quanti; i++) {
    const [x, z] = [ax[i]! / 6 - mezzo, az[i]! / 6 - mezzo];
    const [c, r] = [Math.floor((x + mezzo) / d.passo), Math.floor((z + mezzo) / d.passo)];
    const [a, b, k] = [(x + mezzo) / d.passo - c, (z + mezzo) / d.passo - r, r * n + c];
    // sul punto più basso attorno al tronco, così le radici non restano per aria
    const y = Math.min(griglia[k]! * (1 - a) + griglia[k + 1]! * a, griglia[k + n]! * (1 - a) + griglia[k + n + 1]! * a, (griglia[k]! * (1 - a) + griglia[k + 1]! * a) * (1 - b) + (griglia[k + n]! * (1 - a) + griglia[k + n + 1]! * a) * b);
    const media = (griglia[k]! * (1 - a) + griglia[k + 1]! * a) * (1 - b) + (griglia[k + n]! * (1 - a) + griglia[k + n + 1]! * a) * b;
    posti.set([x, media - Math.min(0.8, (media - y) * 0.2) - 0.05, z, alb[quanti * 4 + i]! / 10], i * 4);
  }
  const esce: Mondo = {
    griglia,
    lontana,
    pendenze: inclina(griglia, n, d.passo),
    lontanePendenze: inclina(lontana, m, d.lontano.passo),
    suolo: mappe(suolo, n),
    alberi: { posti, tipi: alb.slice(quanti * 5) },
    estremi: estremi(griglia, d.celle, d.foglia, d.livelli),
  };
  const s = esce.suolo;
  io.postMessage(esce, [esce.griglia, esce.lontana, esce.pendenze, esce.lontanePendenze, s.duri, s.verdi, s.vie, s.colture, posti, esce.alberi.tipi, ...esce.estremi].map((a) => a.buffer));
}

// un errore dentro una promessa non arriverebbe a chi ha chiesto il lavoro
io.onmessage = ({ data }) => void lavora(data).catch((e: unknown) => setTimeout(() => {
  throw e;
}));
