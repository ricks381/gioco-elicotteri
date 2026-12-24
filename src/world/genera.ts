import { CONFIG } from '../config';
import { scarica } from '../core/errori';
import type { Mondo, Richiesta } from './generatore';
import { LUOGHI } from './luoghi';
import { Rilievo } from './rilievo';
import { Suolo } from './suolo';

export interface MondoAperto extends Mondo {
  rilievo: Rilievo;
  terra: Suolo;
}

/** File del mondo da contare nella barra di caricamento. */
export const FILE_MONDO = ['mondo/altezze.bin', 'mondo/suolo.bin', 'mondo/alberi.bin'] as const;

/** Scarica un file tenendo il conto dei byte arrivati. */
export async function prendi(file: string, letto: (byte: number) => void): Promise<ArrayBuffer> {
  const r = await fetch(`${import.meta.env.BASE_URL}${file}`);
  if (!r.ok || !r.body) throw new Error(`${file}: risposta ${r.status}`);
  const pezzi: Uint8Array<ArrayBuffer>[] = [];
  let quanti = 0;
  for (const lettore = r.body.getReader(); ; ) {
    const { done, value } = await lettore.read();
    if (done) break;
    pezzi.push(value);
    letto((quanti += value.length));
  }
  return new Blob(pezzi).arrayBuffer();
}

/** Scarica e apre il terreno senza bloccare lo schermo. */
export async function apriMondo(letto: (file: number) => (byte: number) => void): Promise<MondoAperto> {
  const [altezze, suolo, alberi] = (await scarica('il terreno', Promise.all(FILE_MONDO.map((f, i) => prendi(f, letto(i)))))) as [ArrayBuffer, ArrayBuffer, ArrayBuffer];
  const operaio = new Worker(new URL('./generatore.ts', import.meta.url), { type: 'module' });
  try {
    const { lato, celle, lontano } = LUOGHI;
    const { foglia, livelli } = CONFIG.terreno;
    const chiedo: Richiesta = { altezze, suolo, alberi, celle, passo: lato / celle, lontano: { celle: lontano.celle, passo: lontano.lato / lontano.celle }, foglia, livelli };
    const m = await scarica(
      'il terreno',
      new Promise<Mondo>((fatto, rotto) => {
        operaio.onmessage = (e: MessageEvent<Mondo>) => fatto(e.data);
        operaio.onerror = (e) => rotto(new Error(e.message || 'lettura del terreno interrotta'));
        operaio.postMessage(chiedo, [altezze, suolo, alberi]);
      }),
    );
    const rilievo = new Rilievo(lato, celle, m.griglia, new Rilievo(lontano.lato, lontano.celle, m.lontana));
    return { ...m, rilievo, terra: new Suolo(rilievo, m.suolo) };
  } finally {
    operaio.terminate();
  }
}
