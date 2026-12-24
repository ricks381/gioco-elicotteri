import { CONFIG } from '../config';
import { grilletto, levetta, type Coppia } from './curve';
import { TASTI, type Lato, type Tasto } from './schemi';

/** Dove si trova un comando in un controller che non segue la disposizione standard. */
export type Sorgente = { tasto: number } | { asse: number; riposo: number; pieno: number } | { asse: number; valore: number };
export type MappaGuidata = Partial<Record<Tasto | 'LSx' | 'LSy' | 'RSx' | 'RSy', Sorgente>>;

/** Stato di un controller in un fotogramma, con i tasti già al loro posto. */
export interface Pad {
  id: string;
  indice: number;
  standard: boolean;
  /** Nome della disposizione dichiarato dal browser. */
  disposizione: string;
  /** Corsa di ogni tasto da 0 a 1, senza zona morta. */
  grezzi: Record<Tasto, number>;
  /** Levette senza zona morta: destra e su positivi. */
  levetteGrezze: Record<Lato, Coppia>;
  /** Tasti e levette dopo zona morta e blocchi: è ciò che usa il gioco. */
  tasti: Record<Tasto, number>;
  levette: Record<Lato, Coppia>;
  /** Assi e tasti così come li dà il browser, per la procedura guidata e la pagina di prova. */
  assi: readonly number[];
  pulsanti: readonly number[];
}

interface Morte {
  mortaLevette: number;
  mortaGrilletti: number;
}

const FERMO: Coppia = { x: 0, y: 0 };
const LATI = ['sinistra', 'destra'] as const;
/** Solo i veri controller hanno due levette e abbastanza tasti: telecomandi e tastiere speciali no. */
const pareController = (g: Gamepad): boolean => g.axes.length >= 4 && g.buttons.length >= 10;

/** Letta adesso, non all'ultimo fotogramma: cambia ogni volta che un controller manda qualcosa. Vuota = nessun controller. */
export function impronta(): string {
  try {
    return [...(navigator.getGamepads?.() ?? [])].map((g) => (g?.connected ? [g.index, g.timestamp, ...g.buttons.map((b) => b.value), ...g.axes].join() : '')).join('');
  } catch {
    return '';
  }
}

/** Legge i controller a ogni fotogramma. Non conserva mai l'oggetto del browser: solo numeri. */
export class Lettore {
  /** Controller in uso: con più di uno vale l'ultimo toccato. */
  pad: Pad | null = null;
  /** Il giocatore lo sta usando in questo fotogramma (anche con tasti ancora bloccati). */
  mosso = false;
  /** Controller sconosciuto che aspetta la procedura guidata. */
  daGuidare: { id: string; indice: number } | null = null;
  private indice: number | null = null;
  private prima = new Map<number, string>();
  private readonly tastiBloccati = new Set<Tasto>();
  private readonly levetteBloccate = new Set<Lato>();

  constructor(private readonly morte: Morte, private readonly guidate: Record<string, MappaGuidata> = {}) {}

  leggi(): Pad | null {
    let tutti: Gamepad[] = [];
    try {
      tutti = [...(navigator.getGamepads?.() ?? [])].filter((g): g is Gamepad => !!g?.connected && (g.mapping === 'standard' || pareController(g)));
    } catch {
      // il browser può vietare la lettura: si resta con dita e tastiera
    }
    this.mosso = false;
    for (const g of tutti) {
      // confronto a gradini: il tremolio di una levetta ferma non deve far sembrare usato un controller appoggiato sul tavolo
      const impronta = [...g.buttons.map((b) => (b.pressed || b.value > 0.5 ? 1 : 0)), ...g.axes.map((a) => (Math.abs(a) > CONFIG.controller.uso ? Math.sign(a) : 0))].join('');
      const era = this.prima.get(g.index);
      const usato = era !== undefined ? impronta !== era : g.buttons.some((b) => b.pressed);
      this.prima.set(g.index, impronta);
      if (!usato && this.indice !== null) continue;
      if (this.indice !== g.index) {
        this.indice = g.index;
        this.pad = null;
      }
      if (usato) this.mosso = true;
    }
    for (const i of this.prima.keys()) if (!tutti.some((g) => g.index === i)) this.prima.delete(i);
    let g = tutti.find((x) => x.index === this.indice);
    if (!g && tutti.length) {
      // quello in uso si è spento ma ce n'è un altro: si aspetta che venga toccato
      this.indice = null;
      g = undefined;
    }
    if (!g) {
      if (!tutti.length) this.indice = null;
      this.daGuidare = null;
      return (this.pad = null);
    }
    const nuovo = !this.pad;
    const guida = g.mapping === 'standard' ? undefined : this.guidate[g.id];
    this.daGuidare = g.mapping !== 'standard' && !guida ? { id: g.id, indice: g.index } : null;
    this.pad = this.traduci(g, guida);
    // il tasto che ha svegliato il controller non fa altro
    if (nuovo) this.blocca();
    return this.pad;
  }

  private traduci(g: Gamepad, guida?: MappaGuidata): Pad {
    const pulsanti = g.buttons.map((b) => (b.value > 0 ? b.value : b.pressed ? 1 : 0));
    const assi = [...g.axes];
    const leggi = (s: Sorgente | undefined): number => {
      if (!s) return 0;
      if ('tasto' in s) return pulsanti[s.tasto] ?? 0;
      if ('valore' in s) return Math.abs((assi[s.asse] ?? 9) - s.valore) < 0.1 ? 1 : 0;
      return ((assi[s.asse] ?? s.riposo) - s.riposo) / (s.pieno - s.riposo);
    };
    const grezzi = Object.fromEntries(TASTI.map((t, i) => [t, Math.min(1, Math.max(0, guida ? leggi(guida[t]) : (pulsanti[i] ?? 0)))])) as Record<Tasto, number>;
    const verso = (k: 'LSx' | 'LSy' | 'RSx' | 'RSy', i: number, segno: number) => Math.min(1, Math.max(-1, guida ? leggi(guida[k]) : (assi[i] ?? 0) * segno)) + 0;
    const levetteGrezze = { sinistra: { x: verso('LSx', 0, 1), y: verso('LSy', 1, -1) }, destra: { x: verso('RSx', 2, 1), y: verso('RSy', 3, -1) } };
    const pad: Pad = { id: g.id, indice: g.index, standard: g.mapping === 'standard', disposizione: g.mapping, grezzi, levetteGrezze, assi, pulsanti, tasti: { ...grezzi }, levette: { ...levetteGrezze } };
    for (const t of TASTI) {
      const analogico = t === 'LT' || t === 'RT';
      const v = analogico ? grilletto(grezzi[t], this.morte.mortaGrilletti) : grezzi[t] > 0.5 ? 1 : 0;
      if (v === 0) this.tastiBloccati.delete(t);
      pad.tasti[t] = this.tastiBloccati.has(t) ? 0 : v;
    }
    for (const l of LATI) {
      const v = levetta(levetteGrezze[l].x, levetteGrezze[l].y, this.morte.mortaLevette);
      if (v.x === 0 && v.y === 0) this.levetteBloccate.delete(l);
      pad.levette[l] = this.levetteBloccate.has(l) ? { ...FERMO } : v;
    }
    return pad;
  }

  /** Ciò che è premuto adesso non fa più nulla finché non viene rilasciato: dopo un'interruzione, una pausa o un cambio di schermata. */
  blocca(solo?: { tasti?: readonly Tasto[]; levette?: readonly Lato[] }): void {
    const p = this.pad;
    for (const t of solo ? (solo.tasti ?? []) : TASTI) {
      this.tastiBloccati.add(t);
      if (p) p.tasti[t] = 0;
    }
    for (const l of solo ? (solo.levette ?? []) : LATI) {
      this.levetteBloccate.add(l);
      if (p) p.levette[l] = { ...FERMO };
    }
  }

  impara(id: string, mappa: MappaGuidata): void {
    this.guidate[id] = mappa;
  }
}
