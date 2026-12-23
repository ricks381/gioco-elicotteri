import * as THREE from 'three/webgpu';
import type { IdCarico } from '../loads/dati';
import type { IdElicottero } from '../vehicles/dati';
import { ELICOTTERI } from '../vehicles/dati';
import { ultimiErrori } from './errori';
import type { Gioco, Vista } from './gioco';
import type { Comandi, Modalita } from '../physics/controllo';
import type { Telecamera } from './telecamere';

type Punto = [number, number, number];

function statoVolo(gioco: Gioco) {
  const s = gioco.sessione;
  if (!s) return null;
  const v = s.volo;
  const { x, y, z } = v.adesso.posizione;
  const l = v.letture;
  return {
    elicottero: s.attivo,
    posizione: [x, y, z] as Punto,
    velocita: l.velocita.toArray(),
    prua: l.prua,
    altezza: l.altezza,
    giri: v.giri,
    potenza: l.potenza,
    motore: v.motore.stato,
    posato: v.controllo.posato,
    distrutto: v.distrutto,
    carburante: v.carburante,
    telecamera: s.telecamere.tipo,
    corda: {
      lunghezza: s.operazioni.corda.lunghezza,
      tensione: s.operazioni.corda.tensione,
      carico: s.operazioni.corda.carico?.nome ?? null,
      vicino: s.operazioni.corda.vicino?.nome ?? null,
      altezza: s.operazioni.corda.altezza,
      troppo: s.operazioni.corda.troppo,
      inclinazione: s.operazioni.corda.inclinazione,
      gancio: s.operazioni.attrezzo.punta.toArray(),
      tesa: s.operazioni.attrezzo.filo.tesa,
      peggio: s.operazioni.corda.allungamento,
    },
    carichi: Object.fromEntries(s.operazioni.oggetti.map((o) => [o.pezzo.id, { posizione: o.carico.adesso.posizione.toArray(), fermo: o.carico.fermo, vivo: o.pezzo.vivo, salute: o.carico.salute }])),
    comandi: { ...v.comandi },
    congelato: gioco.congelato,
  };
}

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
        volo: statoVolo(gioco),
      };
    },
    imposta: (s: { vista?: Vista; ora?: number; parti?: boolean; gira?: boolean; risoluzione?: number; nuvole?: number }) => {
      if (s.gira !== undefined) gioco.giraDaSola(s.gira);
      if (s.risoluzione !== undefined) {
        gioco.risoluzioneAutomatica = false;
        gioco.motore.risoluzione(s.risoluzione);
      }
      if (s.vista !== undefined) gioco.guarda(s.vista, true);
      if (s.nuvole !== undefined) gioco.nuvole(s.nuvole);
      if (s.ora !== undefined) gioco.ora(s.ora);
      if (s.parti !== undefined) gioco.mostraParti(s.parti);
    },
    /** Comincia un volo. Con `altezza` maggiore di zero si parte già in aria. */
    vola: async (id: IdElicottero, dove?: { x: number; z: number; altezza?: number; prua?: number }) => {
      await gioco.vola(id, dove && { altezza: 0, prua: 0, ...dove });
    },
    /** Tiene fermi i comandi dati, al posto delle dita. */
    comandi: (c: Partial<Comandi>, modalita?: Modalita) => {
      const v = gioco.sessione!.volo;
      gioco.leggiComandi = null;
      if (modalita) v.controllo.modalita = modalita;
      Object.assign(v.comandi, c);
    },
    /** Impianti dell'elicottero attivo (o indicato): portellone (o rampa), porta e pieghe da 0 a 1, subito; luci e faro accesi o spenti. */
    impianti: (c: { portellone?: number; porta?: number; pieghe?: number; luci?: boolean; faro?: boolean }, id: IdElicottero = gioco.sessione?.attivo ?? 'seahawk') => {
      const e = gioco.elicotteri.get(id)!;
      const { portellone, porta, pieghe, luci, faro } = c;
      if (portellone !== undefined) e.impianti.portellone.subito(portellone);
      if (porta !== undefined) e.impianti.porta.subito(porta);
      if (pieghe !== undefined) e.impianti.pieghe.subito(pieghe);
      if (luci !== undefined) e.impianti.luci = luci;
      if (faro !== undefined) e.impianti.faro = faro;
    },
    /** Corda e carichi del volo in corso: `verricello` = portellone aperto e addetto già alla soglia; `cala` metri subito, `muovi` tiene premuto (1 cala, -1 recupera), `appendi` un oggetto già in volo, `metti` un oggetto in un punto. */
    corda: (c: { verricello?: boolean; cala?: number; muovi?: number; aggancia?: boolean; sgancia?: boolean; appendi?: IdCarico; metti?: { id: IdCarico; x: number; z: number; prua?: number } }) => {
      const o = gioco.sessione!.operazioni;
      if (c.metti) o.oggetti.find((k) => k.pezzo.id === c.metti!.id)!.carico.metti(c.metti, undefined, c.metti.prua ?? 0);
      if (c.verricello) {
        const r = o.soccorso!;
        r.vuole = r.attivo = true;
        r.addetto = r.addettoPrima = 3;
        gioco.sessione!.elicottero.impianti.portellone.subito(1);
      }
      if (c.appendi) o.appendiSubito(c.appendi, c.cala ?? 12);
      else if (c.cala !== undefined) o.calaSubito(c.cala);
      if (c.muovi !== undefined) o.muovi(c.muovi);
      if (c.sgancia) o.sgancia();
      return c.aggancia ? o.aggancia() : true;
    },
    inquadra: (t: Telecamera) => gioco.inquadra(t),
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
    /** Fa passare dei secondi di gioco a fotogrammi interi (comandi delle dita compresi), disegnando al massimo l'ultimo. */
    vivi: (secondi: number, { fps = 60, disegna = true } = {}) => {
      for (let i = Math.round(secondi * fps); i > 0; i--) gioco.avanza(1000 / fps, disegna && i === 1);
    },
    /** Aggiorna animazioni e telecamera senza disegnare. */
    prepara: () => gioco.applica(),
    /** Torna alla vetrina. */
    finisci: () => gioco.atterra(),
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
