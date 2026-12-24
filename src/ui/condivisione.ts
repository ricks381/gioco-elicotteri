import { registraErrore } from '../core/errori';
import { avviso } from './avviso';
import { el } from './dom';

const comeFile = (b: Blob, data = new Date()) => new File([b], `elicottero-${data.toISOString().slice(0, 19).replaceAll(':', '-')}.jpg`, { type: 'image/jpeg' });

export const nomeCondividi = (): string => (navigator.canShare?.({ files: [comeFile(new Blob(['x']))] }) ? 'Condividi' : 'Scarica');

/** Passa la foto al menu di condivisione di iPadOS. Safari lo permette solo dopo un tocco vero dello schermo. */
export async function condividi(b: Blob, data?: Date): Promise<void> {
  const file = comeFile(b, data);
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      const { name } = e as Error;
      if (name === 'NotAllowedError') avviso(['Per condividere Safari vuole un dito: tocca Condividi sullo schermo'], 6);
      else if (name !== 'AbortError') registraErrore(e);
    }
    return;
  }
  const indirizzo = URL.createObjectURL(file);
  const a = el('a');
  a.href = indirizzo;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(indirizzo), 10_000);
}
