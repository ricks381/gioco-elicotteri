import type { Gioco } from '../core/gioco';
import { registraErrore } from '../core/errori';
import { el, tasto } from './dom';
import { suona } from './suoni';

/** Telecamera libera a gioco fermo: scatta senza interfaccia e passa l'immagine al menu di condivisione di iPadOS. */
export function mostraFoto(gioco: Gioco, uscita: () => void): void {
  const aiuto = el('p', 'nota', 'Un dito gira, due dita spostano, allarga le dita per avvicinarti');
  const scatta = tasto('Scatta', 'primario', () => void prendi());
  const barra = el('div', 'scatto', aiuto, scatta, tasto('Esci', '', chiudi));
  document.body.append(barra);

  function chiudi(): void {
    barra.remove();
    uscita();
  }

  /** L'immagine va letta appena disegnata, nello stesso fotogramma. */
  function immagine(): Promise<Blob> {
    const { motore } = gioco;
    const prima = motore.renderer.getPixelRatio();
    motore.risoluzione(Math.max(2, prima));
    return new Promise((bene, male) => {
      const dopo = gioco.dopoIlDisegno;
      gioco.dopoIlDisegno = (dt) => {
        gioco.dopoIlDisegno = dopo;
        motore.renderer.domElement.toBlob((b) => (b ? bene(b) : male(new Error('immagine vuota'))), 'image/jpeg', 0.93);
        motore.risoluzione(prima);
        dopo?.(dt);
      };
    });
  }

  async function prendi(): Promise<void> {
    scatta.disabled = true;
    suona('tocco');
    try {
      anteprima(await immagine());
    } catch (e) {
      registraErrore(e);
      aiuto.textContent = 'Lo scatto non è riuscito: riprova';
    } finally {
      scatta.disabled = false;
    }
  }

  function anteprima(b: Blob): void {
    const file = new File([b], `elicottero-${new Date().toISOString().slice(0, 19).replaceAll(':', '-')}.jpg`, { type: 'image/jpeg' });
    const indirizzo = URL.createObjectURL(b);
    const im = el('img');
    im.src = indirizzo;
    im.alt = 'La foto appena scattata';
    const togli = () => {
      URL.revokeObjectURL(indirizzo);
      pagina.remove();
    };
    // la condivisione deve partire da un tocco: per questo prima si vede l'anteprima
    const condividi = async () => {
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
        } catch (e) {
          if ((e as Error).name !== 'AbortError') registraErrore(e);
        }
        return;
      }
      const a = el('a');
      a.href = indirizzo;
      a.download = file.name;
      a.click();
    };
    const pagina = el('section', 'anteprima', im, el('div', '', tasto(navigator.canShare?.({ files: [file] }) ? 'Condividi' : 'Scarica', 'primario', () => void condividi()), tasto('Un’altra foto', '', togli)));
    document.body.append(pagina);
  }
}
