import { creaMappaSuolo, type MappaSuolo } from './mappaSuolo';
import { Rilievo } from './rilievo';

/** Calcola il terreno su un altro processore, mentre si scaricano i modelli. */
const io = globalThis as unknown as { onmessage: (() => void) | null; postMessage(m: Generato, trasferisci: Transferable[]): void };

export interface Generato {
  griglia: Float32Array;
  mappa: MappaSuolo;
}

io.onmessage = () => {
  const rilievo = new Rilievo();
  const mappa = creaMappaSuolo(rilievo);
  io.postMessage({ griglia: rilievo.griglia, mappa }, [rilievo.griglia.buffer, mappa.dati.buffer, mappa.colture.buffer]);
};
