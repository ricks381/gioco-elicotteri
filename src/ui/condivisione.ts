import { registraErrore } from '../core/errori';
import { avviso } from './avviso';
import { el } from './dom';

const comeFile = (b: Blob, data = new Date()) => new File([b], `elicottero-${data.toISOString().slice(0, 19).replaceAll(':', '-')}.jpg`, { type: 'image/jpeg' });

export const nomeCondividi = (): string => (navigator.canShare?.({ files: [comeFile(new Blob(['x']))] }) ? 'Condividi' : 'Scarica');

export const condividi = (b: Blob, data?: Date): Promise<boolean> => condividiFile(comeFile(b, data), 'Condividi');

/** Passa un file al menu di condivisione di iPadOS. Safari lo permette solo dopo un tocco vero dello schermo. Dice se è uscito dal gioco. */
export async function condividiFile(file: File, nomeTasto: string): Promise<boolean> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      const { name } = e as Error;
      if (name === 'NotAllowedError') avviso([`Per condividere Safari vuole un dito: tocca ${nomeTasto} sullo schermo`], 6);
      else if (name !== 'AbortError') registraErrore(e);
    }
    return false;
  }
  const indirizzo = URL.createObjectURL(file);
  const a = el('a');
  a.href = indirizzo;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(indirizzo), 10_000);
  return true;
}
