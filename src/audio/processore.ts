import { Banco } from './banco';
import type { Strato, Volume } from './canali';
import type { Suono } from './ricette';

/** Messaggi dal gioco al thread dell'audio. Una fila di numeri semplice = i canali di `canali.ts`. */
export type Messaggio =
  | Float32Array
  | { suona: Suono; quanto: number; lato: number }
  | { volumi: Partial<Record<Volume, number>> }
  | { strati: Partial<Record<Strato, number>> };

declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(nome: string, classe: new () => AudioWorkletProcessor): void;

/** Il banco dei suoni dentro il thread dell'audio: non aspetta mai il disegno, perciò non fa scatti quando il gioco rallenta. */
class Processore extends AudioWorkletProcessor {
  private readonly banco = new Banco(sampleRate, 1 + Math.floor(Math.random() * 1e6));

  constructor() {
    super();
    this.port.onmessage = ({ data }: MessageEvent<Messaggio>) => {
      if (data instanceof Float32Array) this.banco.imposta(data);
      else if ('suona' in data) this.banco.suona(data.suona, data.quanto, data.lato);
      else if ('volumi' in data) for (const [k, v] of Object.entries(data.volumi)) this.banco.volume(k as Volume, v);
      else this.banco.strati(data.strati);
    };
  }

  process(_: unknown, [uscita]: Float32Array[][]): boolean {
    const [s, d] = uscita!;
    if (s) this.banco.rendi(s, d ?? s, s.length);
    return true;
  }
}
registerProcessor('banco', Processore);
