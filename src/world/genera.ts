import { scarica } from '../core/errori';
import type { Generato } from './generatore';
import type { MappaSuolo } from './mappaSuolo';
import { Rilievo } from './rilievo';

/** Terreno e mappa del suolo, calcolati senza bloccare lo schermo. */
export async function generaTerreno(): Promise<{ rilievo: Rilievo; mappa: MappaSuolo }> {
  const operaio = new Worker(new URL('./generatore.ts', import.meta.url), { type: 'module' });
  try {
    const { griglia, mappa } = await scarica(
      'il terreno',
      new Promise<Generato>((fatto, rotto) => {
        operaio.onmessage = (e: MessageEvent<Generato>) => fatto(e.data);
        operaio.onerror = (e) => rotto(new Error(e.message || 'calcolo del terreno interrotto'));
        operaio.postMessage(0);
      }),
    );
    return { rilievo: new Rilievo(griglia), mappa };
  } finally {
    operaio.terminate();
  }
}
