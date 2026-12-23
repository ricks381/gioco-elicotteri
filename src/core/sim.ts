import * as THREE from 'three/webgpu';
import type { IdElicottero } from '../vehicles/dati';
import { ELICOTTERI } from '../vehicles/dati';
import { ultimiErrori } from './errori';
import type { Gioco, Vista } from './gioco';

type Punto = [number, number, number];

/** Interfaccia di prova `window.__sim`: permette agli script di comandare il gioco a tempo fermo. */
export function creaSim(gioco: Gioco) {
  return {
    versione: __VERSIONE__,
    gioco,
    stato: () => {
      const c = gioco.motore.camera.position;
      return {
        vista: gioco.vista,
        parti: gioco.partiVisibili,
        pausa: gioco.inPausa,
        passi: gioco.ciclo.passi,
        webgpu: gioco.motore.webgpu,
        camera: [c.x, c.y, c.z] as Punto,
        misure: gioco.misure(),
        errori: [...ultimiErrori()],
      };
    },
    imposta: (s: { vista?: Vista; ora?: number; parti?: boolean; gira?: boolean; risoluzione?: number; nuvole?: number }) => {
      if (s.gira !== undefined) gioco.giraDaSola(s.gira);
      if (s.risoluzione !== undefined) gioco.motore.risoluzione(s.risoluzione);
      if (s.vista !== undefined) gioco.guarda(s.vista, true);
      if (s.nuvole !== undefined) gioco.nuvole(s.nuvole);
      if (s.ora !== undefined) gioco.ora(s.ora);
      if (s.parti !== undefined) gioco.mostraParti(s.parti);
    },
    pausa: (ferma: boolean) => gioco.pausa(ferma),
    /** Avanza di N passi di fisica senza disegnare. */
    avanza: (passi: number) => gioco.ciclo.esegui(passi),
    /** Fissa la telecamera: posizione e punto guardato, in metri. */
    camera: (posizione: Punto, bersaglio: Punto) => {
      gioco.giraDaSola(false);
      gioco.telecamera(new THREE.Vector3(...posizione), new THREE.Vector3(...bersaglio));
    },
    /** Ruota (o fa scorrere) un gruppo di parti di un certo angolo. */
    muovi: (id: IdElicottero, nomeGruppo: string, gradi: number, massimo = 45) => {
      const g = ELICOTTERI[id].parti.find((x) => x.nome === nomeGruppo);
      if (!g) throw new Error(`Gruppo sconosciuto: ${nomeGruppo}`);
      gioco.elicotteri.get(id)!.muovi(g, gradi, massimo);
    },
    /** Come toccare il nome di una parte: la telecamera ci va e la parte si muove. */
    provaParte: (id: IdElicottero, nomeGruppo: string) => {
      const g = ELICOTTERI[id].parti.find((x) => x.nome === nomeGruppo);
      if (!g) throw new Error(`Gruppo sconosciuto: ${nomeGruppo}`);
      gioco.provaParte(id, g);
    },
    disegna: () => gioco.disegna(),
    /** Disegna un fotogramma e lo restituisce come immagine JPEG (indirizzo data:). */
    foto: async (qualita = 0.9): Promise<string> => {
      gioco.disegna();
      const { renderer, fuoriSchermo: im } = gioco.motore;
      if (!im) return renderer.domElement.toDataURL('image/jpeg', qualita);
      const px = await renderer.readRenderTargetPixelsAsync(im, 0, 0, im.width, im.height);
      const tela = document.createElement('canvas');
      tela.width = im.width;
      tela.height = im.height;
      // le righe lette dalla GPU sono allineate a 256 byte
      const riga = Math.ceil((im.width * 4) / 256) * 256;
      const dati = new Uint8ClampedArray(im.width * im.height * 4);
      const passo = px.length >= riga * (im.height - 1) + im.width * 4 ? riga : im.width * 4;
      for (let y = 0; y < im.height; y++) dati.set(px.subarray(y * passo, y * passo + im.width * 4), y * im.width * 4);
      tela.getContext('2d')!.putImageData(new ImageData(dati, im.width, im.height), 0, 0);
      return tela.toDataURL('image/jpeg', qualita);
    },
  };
}

declare global {
  interface Window {
    __sim?: ReturnType<typeof creaSim>;
  }
}
