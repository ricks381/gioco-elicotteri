import { CONFIG } from '../config';
import type { Comandi } from '../physics/controllo';
import { avvicina, limita, mescola } from '../physics/numeri';
import type { Volo } from '../physics/volo';
import type { Impostazioni } from './impostazioni';

export interface Assi {
  /** Leva sinistra: ruota (destra positiva) e sali (su positivo). */
  gira: number;
  su: number;
  /** Leva destra. */
  destra: number;
  avanti: number;
}

export type Fonte = 'dita' | 'tastiera' | 'gamepad';
export type Azione = 'hovering' | 'telecamera' | 'pausa' | 'pannello';
/** Comandi della corda che valgono finché si tengono premuti. */
export type Tenuto = 'gancio' | 'cala' | 'recupera';

const fermi = (): Assi => ({ gira: 0, su: 0, destra: 0, avanti: 0 });

/** Curva progressiva: vicino al centro i movimenti sono molto fini, a fondo corsa si arriva sempre a 1. */
export function curva(x: number, sensibilita = 1, morta: number = CONFIG.comandi.zonaMorta): number {
  const m = limita(Math.abs(x) * Math.max(1, sensibilita), 0, 1);
  if (m <= morta) return 0;
  const t = (m - morta) / (1 - morta);
  const cubo = limita(CONFIG.comandi.progressiva + (1 - sensibilita) * 0.6, 0, 0.92);
  return Math.sign(x) * mescola(t, t ** 3, cubo);
}

const TASTI: Record<string, [keyof Assi, number]> = {
  KeyW: ['su', 1], KeyS: ['su', -1], KeyA: ['gira', -1], KeyD: ['gira', 1],
  ArrowUp: ['avanti', 1], ArrowDown: ['avanti', -1], ArrowLeft: ['destra', -1], ArrowRight: ['destra', 1],
};
const AZIONI: Record<string, Azione> = { KeyH: 'hovering', KeyC: 'telecamera', KeyP: 'pausa', Escape: 'pausa', KeyM: 'pannello' };
const TENUTI: Record<string, Tenuto> = { KeyG: 'gancio', KeyF: 'cala', KeyR: 'recupera' };
/** Pulsanti della disposizione standard dei gamepad. */
const PULSANTI: Record<number, Azione> = { 0: 'hovering', 3: 'telecamera', 2: 'pannello', 9: 'pausa' };
const PULSANTI_TENUTI: Record<number, Tenuto> = { 1: 'gancio', 13: 'cala', 12: 'recupera' };

/** Raccoglie dita, tastiera e gamepad e li traduce nei comandi dell'elicottero. */
export class Pilota {
  /** Assi delle leve a schermo, già da -1 a 1 ma senza curva. */
  readonly dita = fermi();
  /** Ultimo mezzo usato: con tastiera e gamepad le leve a schermo spariscono. */
  fonte: Fonte = 'dita';
  alCambioFonte: ((f: Fonte) => void) | null = null;
  azione: ((a: Azione) => void) | null = null;
  private readonly premuti = new Set<string>();
  private readonly tastiera = fermi();
  private pulsanti: boolean[] = [];
  private readonly tastiTenuti = new Set<Tenuto>();
  private readonly pulsantiTenuti = new Set<Tenuto>();
  /** La leva sinistra comanda direttamente il collettivo solo con le dita e in modalità realistica. */
  private collettivoADito = false;

  constructor(private readonly impostazioni: Impostazioni) {}

  /** La leva sinistra resta dove viene lasciata? */
  levaResta(volo: Volo): boolean {
    return volo.controllo.modalita === 'realistica' && !volo.comandi.hovering;
  }

  usa(f: Fonte): void {
    if (this.fonte === f) return;
    this.fonte = f;
    this.alCambioFonte?.(f);
  }

  /** Un comando della corda è tenuto premuto da tastiera o gamepad? */
  tiene(t: Tenuto): boolean {
    return this.tastiTenuti.has(t) || this.pulsantiTenuti.has(t);
  }

  /** Restituisce true se il tasto è del gioco. */
  tasto(codice: string, giu: boolean): boolean {
    if (TASTI[codice]) {
      if (giu) {
        this.premuti.add(codice);
        this.usa('tastiera');
      } else this.premuti.delete(codice);
      return true;
    }
    const t = TENUTI[codice];
    if (t) {
      if (giu) this.tastiTenuti.add(t);
      else this.tastiTenuti.delete(t);
      return true;
    }
    const a = AZIONI[codice];
    if (!a) return false;
    if (giu) this.azione?.(a);
    return true;
  }

  /** Tutte le leve al centro (interruzioni, cambio di elicottero). Il collettivo resta dov'è, come su un elicottero vero. */
  azzera(volo?: Volo): void {
    this.premuti.clear();
    this.tastiTenuti.clear();
    Object.assign(this.dita, fermi());
    Object.assign(this.tastiera, fermi());
    if (volo) Object.assign(volo.comandi, { su: 0, gira: 0, avanti: 0, destra: 0 });
  }

  /** Accende o spegne l'hovering. Uscendo, la leva sinistra riparte dal passo che i rotori hanno adesso. */
  hovering(volo: Volo, attivo = !volo.comandi.hovering): boolean {
    volo.comandi.hovering = attivo;
    if (volo.controllo.modalita === 'realistica') {
      volo.comandi.collettivo = limita(volo.letture.passo, 0, 1);
      // la leva cambia significato: finché non la si riprende non comanda nulla
      this.dita.su = 0;
    }
    return attivo;
  }

  private leggiGamepad(): Assi | null {
    const pad = navigator.getGamepads?.().find((g) => g?.connected && g.axes.length >= 4);
    if (!pad) return null;
    const [gira, su, destra, avanti] = pad.axes as [number, number, number, number];
    const ora = pad.buttons.map((b) => b.pressed);
    for (const [i, a] of Object.entries(PULSANTI)) if (ora[Number(i)] && !this.pulsanti[Number(i)]) this.usa('gamepad'), this.azione?.(a);
    this.pulsantiTenuti.clear();
    for (const [i, t] of Object.entries(PULSANTI_TENUTI)) if (ora[Number(i)]) this.pulsantiTenuti.add(t);
    this.pulsanti = ora;
    const assi = { gira, su: -su, destra, avanti: -avanti };
    if (Object.values(assi).some((v) => Math.abs(v) > 0.2)) this.usa('gamepad');
    return assi;
  }

  /** Da chiamare a ogni fotogramma, prima della fisica. */
  aggiorna(dt: number, volo: Volo): void {
    const i = this.impostazioni;
    // i tasti sono tutto o niente: la leva simulata si muove in un quarto di secondo
    for (const asse of ['gira', 'su', 'destra', 'avanti'] as const) {
      let verso = 0;
      for (const p of this.premuti) if (TASTI[p]![0] === asse) verso += TASTI[p]![1];
      this.tastiera[asse] = avvicina(this.tastiera[asse], verso, dt * (verso === 0 ? 6 : 3.5));
    }
    const pad = this.leggiGamepad();
    const a = this.fonte === 'dita' ? this.dita : this.fonte === 'tastiera' ? this.tastiera : (pad ?? fermi());
    const morta = this.fonte === 'gamepad' ? CONFIG.comandi.zonaMortaGamepad : CONFIG.comandi.zonaMorta;
    const segno = (inverti: boolean) => (inverti ? -1 : 1);

    // la leva destra è un cerchio: la curva agisce sulla distanza dal centro, la direzione resta quella del dito
    const lungo = Math.hypot(a.destra, a.avanti);
    const forza = lungo > 0 ? curva(Math.min(1, lungo), i.sensibilita, morta) / lungo : 0;
    const k: Comandi = volo.comandi;
    k.destra = a.destra * forza;
    k.avanti = a.avanti * forza * segno(i.invertiAvanti);
    // sulla leva sinistra i due assi sono separati: chi sale non deve ruotare per sbaglio
    k.gira = curva(a.gira, i.sensibilita, Math.max(morta, CONFIG.comandi.zonaMortaRotazione));
    const su = a.su * segno(i.invertiSali);
    if (this.levaResta(volo)) {
      k.su = 0;
      if (this.fonte === 'dita') {
        if (this.collettivoADito) k.collettivo = limita((su + 1) / 2, 0, 1);
      } else k.collettivo = limita(k.collettivo + curva(su, i.sensibilita, morta) * CONFIG.comandi.collettivoAlSecondo * dt, 0, 1);
    } else k.su = curva(su, i.sensibilita, morta);
  }

  /** La leva sinistra a schermo è stata presa o lasciata. */
  prende(attivo: boolean): void {
    this.collettivoADito = attivo;
  }
}
