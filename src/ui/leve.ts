import type { Impostazioni, Posto } from '../core/impostazioni';
import { Leva } from '../core/leva';
import type { Telecamere } from '../core/telecamere';
import type { Ingressi } from '../input/ingressi';
import type { Pilota } from '../input/pilota';
import { CONFIG } from '../config';
import { angolo } from '../physics/numeri';
import type { Volo } from '../physics/volo';
import { el } from './dom';

/** Gradi (in radianti) che due dita devono girare prima che l'orizzonte delle foto si inclini. */
const SOGLIA_TORSIONE = (8 * Math.PI) / 180;

export type NomeLeva = 'sinistra' | 'destra';
export type NomeComando = NomeLeva | 'hovering' | 'gancio';

/** Posto di un comando in punti dello schermo, tenendo conto delle scelte dell'utente e dello scambio per mancini. */
export function posto(nome: NomeComando, i: Impostazioni): { x: number; y: number } {
  const c = CONFIG.comandi;
  const [l, a] = [innerWidth, innerHeight];
  const destra = nome === 'destra' || nome === 'gancio';
  const leva = destra ? { x: 1 - c.posto.x, y: c.posto.y } : c.posto;
  let p: Posto = i.posti[nome] ?? leva;
  const pulsante = nome === 'hovering' || nome === 'gancio';
  if (pulsante && !i.posti[nome]) {
    // sopra la sua leva, ovunque sia stata messa: Hovering a sinistra, Gancio a destra
    const s = i.posti[destra ? 'destra' : 'sinistra'] ?? leva;
    p = { x: s.x, y: s.y - (96 * i.grandezza + 80) / a };
  }
  const x = i.mancino ? 1 - p.x : p.x;
  const bordo = pulsante ? 92 : 100;
  // sopra il pulsante Gancio ci sono le due frecce della corda
  const cima = nome === 'gancio' ? 190 : 60;
  const q = { x: Math.min(l - bordo, Math.max(bordo, x * l)), y: Math.min(a - 60, Math.max(cima, p.y * a)) };
  // i pulsanti non coprono mai velocità, quota e corda, che stanno ai due lati del centro: ci si fermano accanto
  const n = c.numeri;
  const alto = nome === 'gancio' ? 112 : 34;
  if (pulsante && q.y + 34 > a * n.cima - n.sopra && q.y - alto < a * n.cima + n.sotto) {
    const lato = Math.sign(q.x - l / 2) || (destra === i.mancino ? -1 : 1);
    const fuori = l / 2 + lato * (n.larghi + 86);
    if (Math.abs(q.x - l / 2) < n.larghi + 86) q.x = Math.min(l - bordo, Math.max(bordo, fuori));
  }
  return q;
}

interface LevaViva {
  nome: NomeLeva;
  leva: Leva;
  corpo: HTMLElement;
  pomello: HTMLElement;
  casa: { x: number; y: number };
}

/** Superficie di tocco a tutto schermo: due leve che nascono sotto i pollici; il resto muove la telecamera. */
export class Leve {
  readonly superficie = el('div', 'tocco');
  /** Un dito ha toccato fuori dai pulsanti. */
  alTocco: (() => void) | null = null;
  /** Le dita muovono solo la telecamera (modalità foto). */
  soloSguardo = false;
  /** Se c'è, il dito che di solito gira la telecamera muove altro (il faro). Frazioni dello schermo. */
  trascina: ((dx: number, dy: number) => void) | null = null;
  /** Quanto hanno girato le due dita nelle foto: l'orizzonte si inclina solo dopo una rotazione voluta. */
  private torsione = 0;
  private readonly leve: [LevaViva, LevaViva];
  private readonly sguardo = new Map<number, { x: number; y: number }>();
  private volo: Volo | null = null;
  private telecamere: Telecamere | null = null;

  constructor(private readonly pilota: Pilota, private readonly ingressi: Ingressi, private readonly impostazioni: Impostazioni) {
    const crea = (nome: NomeLeva): LevaViva => {
      const pomello = el('i', 'pomello');
      const corpo = el('div', `leva ${nome}`, pomello);
      corpo.setAttribute('aria-hidden', 'true');
      this.superficie.append(corpo);
      return { nome, leva: new Leva(), corpo, pomello, casa: { x: 0, y: 0 } };
    };
    this.leve = [crea('sinistra'), crea('destra')];
    const s = this.superficie;
    s.addEventListener('pointerdown', (e) => this.giu(e));
    s.addEventListener('pointermove', (e) => this.muove(e));
    for (const tipo of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) s.addEventListener(tipo, (e) => this.su(e.pointerId));
    // niente scorrimento, zoom, lente o menu da pressione lunga
    for (const tipo of ['touchstart', 'touchmove', 'touchend']) s.addEventListener(tipo, (e) => e.cancelable && e.preventDefault(), { passive: false });
    this.disponi();
  }

  collega(volo: Volo | null, telecamere: Telecamere | null): void {
    this.volo = volo;
    this.telecamere = telecamere;
    this.lasciaTutto();
    this.pilota.azzera();
  }

  /** Rilegge posti e dimensioni (impostazioni cambiate, schermo ruotato). */
  disponi(): void {
    const g = this.impostazioni.grandezza;
    this.superficie.style.setProperty('--grandezza', String(g));
    for (const l of this.leve) {
      l.casa = posto(l.nome, this.impostazioni);
      l.leva.corsa = { x: CONFIG.comandi.corsa * g, y: CONFIG.comandi.corsa * g };
      if (l.leva.dito === null) Object.assign(l.leva.base, l.casa);
    }
    this.disegna();
  }

  lasciaTutto(): void {
    for (const l of this.leve) l.leva.lascia();
    this.pilota.prende(false);
    Object.assign(this.pilota.dita, { gira: 0, su: 0, destra: 0, avanti: 0 });
    this.sguardo.clear();
    this.telecamere?.tieni(false);
    this.disegna();
  }

  private levaSotto(x: number, y: number): LevaViva | null {
    const { dentro, su } = CONFIG.comandi.zona;
    const g = this.impostazioni.grandezza;
    const vicine = this.leve
      .filter((l) => l.leva.dito === null && Math.abs(x - l.casa.x) < dentro * g && y > l.casa.y - su * g)
      .sort((a, b) => Math.abs(x - a.casa.x) - Math.abs(x - b.casa.x));
    return vicine[0] ?? null;
  }

  private giu(e: PointerEvent): void {
    e.preventDefault();
    this.alTocco?.();
    if (!this.volo) return;
    this.superficie.setPointerCapture(e.pointerId);
    const l = this.ingressi.fonte === 'dita' && !this.soloSguardo ? this.levaSotto(e.clientX, e.clientY) : null;
    if (l) {
      if (l.nome === 'sinistra') this.pilota.prende(true);
      l.leva.appoggia(e.pointerId, e.clientX, e.clientY);
      this.leggi();
    } else if (this.sguardo.size < 2) {
      this.sguardo.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.torsione = 0;
      this.telecamere?.tieni(true);
    }
  }

  private muove(e: PointerEvent): void {
    const l = this.leve.find((x) => x.leva.dito === e.pointerId);
    if (l) {
      l.leva.muovi(e.clientX, e.clientY);
      this.leggi();
      return;
    }
    const p = this.sguardo.get(e.pointerId);
    if (!p || !this.telecamere) return;
    const dx = (e.clientX - p.x) / innerHeight;
    const dy = (e.clientY - p.y) / innerHeight;
    const altro = [...this.sguardo].find(([id]) => id !== e.pointerId)?.[1];
    if (altro) {
      const lungo = (x: number, y: number) => Math.max(20, Math.hypot(x - altro.x, y - altro.y));
      this.telecamere.pizzica(lungo(e.clientX, e.clientY) / lungo(p.x, p.y), dx / 2, dy / 2);
      if (this.soloSguardo) {
        const giro = angolo(Math.atan2(e.clientY - altro.y, e.clientX - altro.x) - Math.atan2(p.y - altro.y, p.x - altro.x));
        this.torsione += giro;
        if (Math.abs(this.torsione) > SOGLIA_TORSIONE) this.telecamere.inclina(giro);
      }
    } else if (this.trascina) this.trascina(dx, dy);
    else this.telecamere.trascina(dx, dy);
    p.x = e.clientX;
    p.y = e.clientY;
  }

  private su(dito: number): void {
    const l = this.leve.find((x) => x.leva.dito === dito);
    if (l) {
      l.leva.lascia();
      this.leggi();
      if (l.nome === 'sinistra') this.pilota.prende(false);
      return;
    }
    if (this.sguardo.delete(dito) && !this.sguardo.size) {
      this.telecamere?.tieni(false);
      if (this.soloSguardo) this.telecamere?.raddrizza();
    }
  }

  private leggi(): void {
    const [s, d] = this.leve;
    Object.assign(this.pilota.dita, { gira: s.leva.valore.x, su: s.leva.valore.y, destra: d.leva.valore.x, avanti: d.leva.valore.y });
  }

  /** A ogni fotogramma: la leva sinistra mostra il collettivo vero quando nessuno la tiene. */
  aggiorna(): void {
    const v = this.volo;
    if (v) {
      const s = this.leve[0].leva;
      const resta = this.pilota.levaResta(v);
      if (resta !== s.resta) {
        s.resta = resta;
        s.corsa.y = (resta ? CONFIG.comandi.corsaCollettivo : CONFIG.comandi.corsa) * this.impostazioni.grandezza;
        this.leve[0].corpo.classList.toggle('collettivo', resta);
        // il dito tiene ancora la leva: la base si sposta perché il valore non salti
        s.valore.y = resta ? this.leggiCollettivo(v) : 0;
        if (s.dito !== null) this.su(s.dito);
      }
      if (resta && s.dito === null) s.valore.y = this.leggiCollettivo(v);
    }
    this.disegna();
  }

  private leggiCollettivo(v: Volo): number {
    return (v.comandi.collettivo * 2 - 1) * (this.impostazioni.invertiSali ? -1 : 1);
  }

  private disegna(): void {
    for (const { leva, corpo, pomello, casa } of this.leve) {
      const { x, y } = leva.dito === null ? casa : leva.base;
      corpo.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      corpo.classList.toggle('presa', leva.dito !== null);
      pomello.style.transform = `translate(${(leva.valore.x * leva.corsa.x).toFixed(1)}px, ${(-leva.valore.y * leva.corsa.y).toFixed(1)}px)`;
    }
  }
}
