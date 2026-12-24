import { CONFIG } from '../config';
import { AZIONI, type IdAzione } from './azioni';
import type { Coppia } from './curve';
import { Lettore } from './lettore';
import { Pressioni, premuto, type Cerchio } from './pressioni';
import { caricaGuidate, caricaScelte, salvaGuidate, salvaScelte, schemaVolo, type ScelteController } from './scelte';
import { dove, FISSI, TASTI, type Lato, type Schema, type Tasto, type Uso } from './schemi';
import { Tastiera, type Situazione } from './tastiera';

export type Fonte = 'dita' | 'tastiera' | 'controller';

const LATI = ['sinistra', 'destra'] as const;
const GRILLETTI = ['LT', 'RT'] as const;
const lungo = (c: Coppia): number => Math.hypot(c.x, c.y);

/**
 * Centro unico dei comandi. Sa quale mezzo si sta usando e quale schermata è viva, e trasforma tasti e levette in azioni.
 * Il resto del gioco chiede solo azioni: `scatta` per quelle che succedono una volta, `quanto` e `levetta` per quelle che durano.
 */
export class Ingressi {
  readonly scelte: ScelteController = caricaScelte();
  readonly guidate = caricaGuidate();
  readonly lettore = new Lettore(this.scelte, this.guidate);
  readonly tastiera = new Tastiera();
  /** Ultimo mezzo usato: con tastiera e controller i comandi a schermo spariscono. */
  fonte: Fonte = 'dita';
  situazione: Situazione = 'niente';
  /** Dita appoggiate sullo schermo in questo momento. */
  dita = 0;
  /** Ultima volta che il controller è stato toccato, in millisecondi. */
  ultimoUso = -Infinity;
  /** Schema di volo che vale adesso. */
  schema: Schema = schemaVolo(this.scelte);

  /** Collegamenti con il resto del gioco. */
  doveSono: () => Situazione = () => 'niente';
  scatta: (a: IdAzione, da: Fonte) => void = () => {};
  /** Secondi di "tieni premuto" diversi dal solito per un'azione, se serve in questo momento. */
  tempoLungo: (a: IdAzione) => number | null = () => null;
  alloScollegamento: () => void = () => {};
  alCollegamento: () => void = () => {};
  /** Il controller è cambiato di mano, o sono cambiate le sue scelte: suggerimenti e disegni vanno rifatti. */
  readonly alCambio = new Set<(f: Fonte) => void>();
  /** Riceve per primo ogni tasto appena premuto: se risponde sì, quel tasto non fa altro finché non viene rilasciato. */
  intercetta: ((t: Tasto) => boolean) | null = null;
  /** Levetta prestata alla ruota delle azioni: per il volo è ferma. */
  sospesa: Lato | null = null;

  private readonly pressioni = new Pressioni();
  private readonly giu = new Set<Tasto>();
  private guardaAttorno = false;
  private zooma = false;

  usa(f: Fonte): void {
    if (this.fonte === f) return;
    this.fonte = f;
    this.avvisaTutti();
  }

  private avvisaTutti(): void {
    for (const f of this.alCambio) f(this.fonte);
  }

  /** Salva le scelte senza cambiare lo schema (i cursori). */
  salva(): void {
    salvaScelte(this.scelte);
  }

  /** Il prossimo controller non standard rifà la procedura guidata. */
  dimenticaGuida(): void {
    const id = this.lettore.pad?.id;
    if (id === undefined) return;
    delete this.guidate[id];
    salvaGuidate(this.guidate);
  }

  /** Lo schema del controller è cambiato: si salva e vale subito. */
  cambiate(): void {
    this.schema = schemaVolo(this.scelte);
    this.salva();
    this.blocca();
    this.avvisaTutti();
  }

  /** Cerchio da riempire tenendo premuto. La ruota e lo zoom non ne hanno bisogno: partono quasi subito. */
  get cerchio(): Cerchio | null {
    return this.pressioni.cerchio;
  }

  /** Nome e disposizione del controller in uso, se c'è. */
  get collegato(): boolean {
    return this.lettore.pad !== null;
  }

  /** Tasti premuti adesso, da scrivere accanto a un problema: "RT 0,35". */
  get premuti(): string {
    const p = this.lettore.pad;
    return p ? TASTI.filter((t) => p.grezzi[t] > 0).map((t) => `${t} ${p.grezzi[t].toFixed(2).replace('.', ',')}`).join(', ') : '';
  }

  /** Chi gioca può avere in mano il controller? In volo basta che sia collegato (magari è partito con un dito); nei menu dev'essere l'ultimo mezzo usato. */
  get inUso(): boolean {
    if (!this.collegato || this.dita > 0) return false;
    return this.fonte === 'controller' || (this.situazione !== 'menu' && this.situazione !== 'vetrina');
  }

  private get qui(): Schema | null {
    const d = this.situazione;
    return d === 'volo' ? this.schema : d === 'niente' ? null : FISSI[d];
  }

  private tempo(a: IdAzione): number {
    const base = this.tempoLungo(a) ?? CONFIG.controller.tempi[a] ?? CONFIG.controller.breve;
    return base > CONFIG.controller.breve ? Math.max(CONFIG.controller.breve + 0.05, base * this.scelte.tieni) : base;
  }

  /** Se è cambiata la schermata, ciò che era premuto apparteneva a quella di prima. */
  private guardaDove(): Situazione {
    const ora = this.doveSono();
    if (ora !== this.situazione) {
      this.situazione = ora;
      this.interrompi();
    }
    return ora;
  }

  /** Da chiamare a ogni fotogramma, prima della fisica. */
  passo(dt: number): void {
    const c = this.lettore;
    const era = c.pad !== null;
    const p = c.leggi();
    if (c.mosso) this.ultimoUso = performance.now();
    this.guardaDove();
    if (!p) {
      this.pressioni.scorda();
      this.giu.clear();
      this.guardaAttorno = this.zooma = false;
      if (era && this.fonte === 'controller') {
        this.usa('dita');
        this.alloScollegamento();
      }
      return;
    }
    if (!era) this.alCollegamento();
    // una levetta già spinta conta come uso solo se nessun dito è sullo schermo: chi tocca vuole le dita
    if (c.mosso || (this.dita === 0 && LATI.some((l) => lungo(p.levette[l]) > CONFIG.controller.uso))) this.usa('controller');
    for (const t of TASTI) {
      if (!premuto(p.tasti[t])) this.giu.delete(t);
      else if (!this.giu.has(t)) {
        this.giu.add(t);
        if (this.intercetta?.(t)) this.blocca({ tasti: [t] });
      }
    }
    const s = this.qui;
    if (!s) return this.pressioni.scorda();
    this.presta(s);
    const scattate = this.pressioni.passo(dt, (t) => (this.guardaAttorno && (GRILLETTI as readonly Tasto[]).includes(t) ? 0 : p.tasti[t]), s.tasti, (a) => this.tempo(a));
    for (const a of scattate) {
      // la prima azione può aver aperto un'altra schermata: le altre erano per quella di prima
      if (this.doveSono() !== this.situazione) break;
      this.scatta(a, 'controller');
    }
    const zooma = this.quanto('zoom') > 0;
    if (this.zooma && !zooma) this.bloccaLevetta('guarda');
    this.zooma = zooma;
  }

  /** Schema Simulatore: finché si tiene lo sguardo, levetta e grilletti sono della telecamera. Poi tornano al volo solo dopo essere tornati al centro. */
  private presta(s: Schema): void {
    const d = this.situazione === 'volo' ? dove(s.tasti, 'sguardo') : null;
    const ora = d !== null && this.lettore.pad!.tasti[d.tasto] > 0;
    if (this.guardaAttorno && !ora) {
      this.blocca({ tasti: GRILLETTI });
      this.bloccaLevetta('inclina');
    }
    this.guardaAttorno = ora;
  }

  private lato(uso: Uso): Lato | null {
    const s = this.qui;
    return (s && LATI.find((l) => s.levette[l] === uso)) ?? null;
  }

  private bloccaLevetta(uso: Uso): void {
    const l = this.lato(uso);
    if (l) this.blocca({ levette: [l] });
  }

  /** Quanto vale un'azione che dura: 0 = no, 1 = del tutto. */
  quanto(a: IdAzione): number {
    return Math.max(this.fonte === 'controller' ? (this.pressioni.tenute.get(a) ?? 0) : 0, this.tastiera.tiene(a) ? 1 : 0);
  }

  /** L'azione sta su un grilletto, quindi è proporzionale? */
  analogica(a: IdAzione): boolean {
    const s = this.qui;
    const t = s && dove(s.tasti, a)?.tasto;
    return this.fonte === 'controller' && (t === 'LT' || t === 'RT');
  }

  /** Spinta della levetta che fa quest'azione: da -1 a 1, destra e su positivi, 0 esatto al centro. */
  levetta(uso: Uso): Coppia {
    const l = this.lato(uso);
    const p = this.lettore.pad;
    if (!l || !p || this.fonte !== 'controller' || l === this.sospesa || (uso === 'inclina' && this.guardaAttorno)) return { x: 0, y: 0 };
    return p.levette[l];
  }

  /** Dove si vuole guardare in volo, e quanto avvicinarsi. */
  sguardo(): Coppia & { zoom: number } {
    const p = this.lettore.pad;
    const l = this.lato('inclina');
    if (this.guardaAttorno && p && l) return { ...(l === this.sospesa ? { x: 0, y: 0 } : p.levette[l]), zoom: p.tasti.RT - p.tasti.LT };
    const g = this.levetta('guarda');
    const z = dove(this.schema.tasti, 'zoom');
    // col tasto dello zoom giù la levetta non gira più la telecamera
    if (z && this.pressioni.giu(z.tasto) && this.situazione === 'volo') return { x: 0, y: 0, zoom: this.zooma ? g.y : 0 };
    return { ...g, zoom: 0 };
  }

  /** Ciò che è premuto adesso non fa più nulla finché non viene rilasciato. Senza indicazioni vale per tutto. */
  blocca(solo?: { tasti?: readonly Tasto[]; levette?: readonly Lato[] }): void {
    this.lettore.blocca(solo);
    this.pressioni.scorda(solo ? (solo.tasti ?? []) : TASTI);
  }

  /** Cambio di schermata, notifica, app in secondo piano: si riparte da fermi. */
  interrompi(): void {
    this.blocca();
    this.tastiera.azzera();
    this.guardaAttorno = this.zooma = false;
  }

  /** Un tasto della tastiera. Restituisce true se è del gioco. */
  daTastiera(codice: string, giu: boolean): boolean {
    const ora = this.guardaDove();
    const v = this.tastiera.tasto(codice, giu, ora);
    if (!v) return false;
    if (!giu) return true;
    const { tipo } = AZIONI[v.a];
    // in volo solo i tasti che pilotano mettono via le leve a schermo
    if (ora !== 'volo' || ['inclina', 'sali', 'scendi', 'ruotaSinistra', 'ruotaDestra'].includes(v.a)) this.usa('tastiera');
    if ((tipo === 'pressione' && v.a !== 'gancio') || v.a === 'ruota') this.scatta(v.a, 'tastiera');
    return true;
  }

  /** Se il gioco non sta girando (per esempio sulla schermata d'errore) il controller si legge lo stesso. */
  riserva(fermo: () => boolean, passo: (dt: number) => void): void {
    let prima = 0;
    const gira = (t: number) => {
      requestAnimationFrame(gira);
      if (!document.hidden && fermo()) passo(Math.min(0.1, (t - prima) / 1000));
      prima = t;
    };
    requestAnimationFrame(gira);
  }
}
