import { CONFIG } from '../config';
import { salvaFoto } from '../core/album';
import { registraErrore } from '../core/errori';
import type { Gioco } from '../core/gioco';
import type { IdAzione } from '../input/azioni';
import { curvaCoppia } from '../input/curve';
import type { Ingressi } from '../input/ingressi';
import { avviso } from './avviso';
import { condividi, nomeCondividi } from './condivisione';
import { el, tasto } from './dom';
import { suona } from '../audio/motore';

export interface SchermoFoto {
  /** Un'azione della modalità foto da controller o tastiera. */
  scatta(a: IdAzione): void;
  /** A ogni fotogramma: la telecamera segue levette e tasti. */
  segui(dt: number): void;
}

/** Telecamera libera a gioco fermo. Con le dita la foto passa subito al menu di condivisione; col controller resta nel gioco, da condividere poi con un tocco. */
export function mostraFoto(gioco: Gioco, ingressi: Ingressi, uscita: () => void): SchermoFoto {
  const aiuto = el('p', 'nota', 'Un dito gira, due dita spostano e inclinano, allarga le dita per avvicinarti');
  const scatta = conAzione(tasto('Scatta', 'primario', () => void prendi(false)), 'fotoScatta');
  const barra = el('div', 'scatto', aiuto, scatta, conAzione(tasto('Nascondi', '', () => nascondi(true)), 'fotoNascondi'), conAzione(tasto('Esci', '', chiudi), 'fotoEsci'));
  document.body.append(barra);
  let occupato = false;

  function conAzione(b: HTMLButtonElement, a: IdAzione): HTMLButtonElement {
    b.dataset.azione = a;
    return b;
  }

  const nuda = () => document.body.classList.contains('foto-nuda');
  function nascondi(si: boolean): void {
    document.body.classList.toggle('foto-nuda', si);
    if (si && ingressi.fonte === 'dita') avviso(['Tocca lo schermo per rivedere i pulsanti'], 1.6);
  }
  // senza pulsanti si continua a inquadrare: solo un tocco breve e fermo li riporta
  let giu: { x: number; y: number; t: number } | null = null;
  const tocca = (e: PointerEvent) => (giu = e.isPrimary ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null);
  const alza = (e: PointerEvent) => {
    if (nuda() && giu && e.isPrimary && e.timeStamp - giu.t < 300 && Math.hypot(e.clientX - giu.x, e.clientY - giu.y) < 10) nascondi(false);
  };
  document.addEventListener('pointerdown', tocca, true);
  document.addEventListener('pointerup', alza, true);

  function chiudi(): void {
    document.removeEventListener('pointerdown', tocca, true);
    document.removeEventListener('pointerup', alza, true);
    nascondi(false);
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

  async function prendi(nelGioco: boolean): Promise<void> {
    if (occupato) return;
    occupato = scatta.disabled = true;
    suona('tocco');
    try {
      const b = await immagine();
      if (!nelGioco) return anteprima(b);
      await salvaFoto(b);
      const lampo = el('div', 'otturatore');
      document.body.append(lampo);
      setTimeout(() => lampo.remove(), 400);
      suona('bene');
      avviso(['Foto salvata. La ritrovi in “Le mie foto”, dal menu o dalla pausa: da lì la condividi con un tocco'], 3.5);
    } catch (e) {
      registraErrore(e);
      avviso(['Lo scatto non è riuscito: riprova']);
    } finally {
      occupato = scatta.disabled = false;
    }
  }

  function anteprima(b: Blob): void {
    const indirizzo = URL.createObjectURL(b);
    const im = el('img');
    im.src = indirizzo;
    im.alt = 'La foto appena scattata';
    const togli = () => {
      URL.revokeObjectURL(indirizzo);
      pagina.remove();
    };
    const altra = tasto('Un’altra foto', '', togli);
    altra.dataset.indietro = '';
    // la condivisione deve partire da un tocco: per questo prima si vede l'anteprima
    const pagina = el('section', 'anteprima', im, el('div', '', tasto(nomeCondividi(), 'primario', () => void condividi(b)), altra));
    document.body.append(pagina);
  }

  return {
    scatta: (a) => {
      if (a === 'fotoScatta') void prendi(true);
      else if (a === 'fotoNascondi') nascondi(!nuda());
      else if (a === 'fotoEsci') chiudi();
    },
    segui: (dt) => {
      const t = gioco.sessione?.telecamere;
      if (!t) return;
      const c = ingressi;
      const somma = (a: 'fotoMuovi' | 'fotoGuarda') => {
        const l = curvaCoppia(c.levetta(a), 1);
        const k = c.tastiera.verso(a);
        return { x: l.x + k.x, y: l.y + k.y };
      };
      const muovi = somma('fotoMuovi');
      const guarda = somma('fotoGuarda');
      const { telecamera, invertiGuardaLati, invertiGuardaSu } = c.scelte;
      t.sposta(muovi.x, muovi.y, c.quanto('fotoSale') - c.quanto('fotoScende'), dt);
      t.guarda(guarda.x * telecamera * (invertiGuardaLati ? -1 : 1), guarda.y * telecamera * (invertiGuardaSu ? -1 : 1), dt);
      t.avvicina(c.quanto('fotoAvvicina') - c.quanto('fotoAllontana'), dt);
      t.inclina((c.quanto('fotoInclinaSinistra') - c.quanto('fotoInclinaDestra')) * ((CONFIG.controller.foto.inclina * Math.PI) / 180) * dt);
    },
  };
}
