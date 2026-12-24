import { CONFIG } from '../config';
import { Ambiente } from './ambiente';
import { Caso } from './attrezzi';
import { C, CANALI, filaVuota, NOMI_CANALI, QUANTI, type Strato, STRATI, type Volume, VOLUMI } from './canali';
import { Continui } from './continui';
import { BLOCCO, SuonoElicottero } from './elicottero';
import { Limitatore } from './limitatore';
import { RICETTE, type Suono } from './ricette';
import { Coro } from './voci';

const MASSIMO = 2048;
const coppia = (): [Float32Array, Float32Array] => [new Float32Array(MASSIMO), new Float32Array(MASSIMO)];

/** Il banco dei suoni: riceve i numeri del gioco e ne fa due canali pronti per gli altoparlanti. Non sa nulla del browser. */
export class Banco {
  /** Quanto sta lavorando il limitatore: 1 = niente. Serve ai controlli. */
  readonly limitatore: Limitatore;
  private readonly meta = filaVuota();
  private readonly s = filaVuota();
  private readonly passo = new Float32Array(QUANTI);
  private readonly caso: Caso;
  private readonly coro: Coro;
  private readonly elicotteri: readonly [SuonoElicottero, SuonoElicottero];
  private readonly continui: Continui;
  private readonly ambiente: Ambiente;
  private readonly uscite = { elicottero: coppia(), ambiente: coppia(), avvisi: coppia() };
  private readonly volumi: Record<Volume, { v: number; meta: number }>;
  private fase = 0;
  /** Quale elicottero suona, e la dissolvenza con cui si passa all'altro. */
  private tipo = 0;
  private passaggio = 1;
  /** Quanto si sentono gli avvisi adesso: mentre parlano, il resto si abbassa un poco. */
  private avviso = 0;
  /** Al primo messaggio i valori si prendono subito, senza scivolarci dentro. */
  private nuovo = true;

  constructor(private readonly campioni: number, seme = 1) {
    this.caso = new Caso((seme * 0x9e3779b9) | 1);
    this.coro = new Coro(campioni, this.caso);
    this.elicotteri = [new SuonoElicottero(campioni, CONFIG.suoni.seahawk, this.caso), new SuonoElicottero(campioni, CONFIG.suoni.ch47, this.caso)];
    this.continui = new Continui(campioni, this.caso);
    this.ambiente = new Ambiente(campioni, this.caso, this.coro);
    this.limitatore = new Limitatore(campioni, CONFIG.suoni.tetto);
    this.volumi = Object.fromEntries(VOLUMI.map((n) => [n, { v: 1, meta: 1 }])) as Record<Volume, { v: number; meta: number }>;
    NOMI_CANALI.forEach((n, i) => (this.passo[i] = CANALI[n] ? 1 - Math.exp(-BLOCCO / campioni / CANALI[n]) : 1));
  }

  /** Nuovi valori dal gioco, nell'ordine di `CANALI`. */
  imposta(fila: ArrayLike<number>, subito = false): void {
    for (let i = 0; i < QUANTI; i++) this.meta[i] = Number.isFinite(fila[i]) ? fila[i]! : 0;
    this.fase = this.meta[C.fase]!;
    if (subito || this.nuovo) {
      this.s.set(this.meta);
      this.tipo = this.meta[C.tipo]!;
    }
    this.nuovo = false;
  }

  /** Volume di uno dei quattro gruppi: 0 = muto, 1 = pieno. L'orecchio sente in proporzione, perciò si eleva al quadrato. */
  volume(quale: Volume, quanto: number, subito = false): void {
    const v = this.volumi[quale];
    v.meta = Math.max(0, quanto) ** 2;
    if (subito) v.v = v.meta;
  }

  /** Quali strati dell'elicottero si sentono (serve alla pagina di prova). */
  strati(quali: Readonly<Partial<Record<Strato, number>>>): void {
    STRATI.forEach((n, i) => {
      for (const e of this.elicotteri) e.strati[i] = quali[n] ?? 0;
    });
  }

  suona(nome: Suono, quanto = 1, lato = 0): void {
    const r = RICETTE[nome];
    this.coro.suona(r.pezzi(this.caso), r.uscita, quanto, lato);
  }

  /** Riempie `quanti` campioni, multiplo di 16. */
  rendi(sinistra: Float32Array, destra: Float32Array, quanti: number): void {
    const { uscite, s, meta, passo } = this;
    for (const [a, b] of [uscite.elicottero, uscite.ambiente, uscite.avvisi]) {
      a.fill(0, 0, quanti);
      b.fill(0, 0, quanti);
    }
    for (let da = 0; da < quanti; da += BLOCCO) {
      for (let i = 0; i < QUANTI; i++) s[i]! += (meta[i]! - s[i]!) * passo[i]!;
      // cambio di elicottero: il primo sfuma, poi l'altro parte già con i suoi valori
      if (this.tipo !== meta[C.tipo]) {
        this.passaggio -= BLOCCO / this.campioni / 0.12;
        if (this.passaggio <= 0) {
          this.tipo = meta[C.tipo]!;
          for (let i = C.tipo; i <= C.eco; i++) s[i] = meta[i]!;
        }
      } else if (this.passaggio < 1) this.passaggio = Math.min(1, Math.max(0, this.passaggio) + BLOCCO / this.campioni / 0.2);
      // tra un messaggio e l'altro la fase vera va avanti da sola
      const e = this.elicotteri[this.tipo > 0.5 ? 1 : 0];
      this.fase += (e.voce.rotori[0]!.giri / 60) * s[C.giri]! * (BLOCCO / this.campioni);
      e.rendi(uscite.elicottero[0], uscite.elicottero[1], da, s, this.fase);
      this.continui.rendi(uscite.elicottero, uscite.avvisi, da, s);
      this.ambiente.rendi(uscite.ambiente, da, s);
    }
    this.coro.rendi(uscite, quanti);
    const { generale, elicottero, ambiente, avvisi } = this.volumi;
    const k = 1 - Math.exp(-1 / (this.campioni * 0.03));
    const sale = 1 - Math.exp(-1 / (this.campioni * 0.015));
    const scende = 1 - Math.exp(-1 / (this.campioni * 0.35));
    const vivoMeta = meta[C.vivo]!;
    const suo = elicottero.meta * vivoMeta * Math.max(0, this.passaggio);
    for (let i = 0; i < quanti; i++) {
      generale.v += (generale.meta - generale.v) * k;
      elicottero.v += (suo - elicottero.v) * k;
      ambiente.v += (ambiente.meta * (0.45 + 0.55 * vivoMeta) - ambiente.v) * k;
      avvisi.v += (avvisi.meta - avvisi.v) * k;
      const m = CONFIG.suoni.livello * generale.v;
      const forte = Math.abs(uscite.avvisi[0][i]!) * avvisi.v;
      this.avviso += (forte - this.avviso) * (forte > this.avviso ? sale : scende);
      const lascia = elicottero.v / (1 + CONFIG.suoni.spazioAgliAvvisi * this.avviso);
      sinistra[i] = (uscite.elicottero[0][i]! * lascia + uscite.ambiente[0][i]! * ambiente.v + uscite.avvisi[0][i]! * avvisi.v) * m;
      destra[i] = (uscite.elicottero[1][i]! * lascia + uscite.ambiente[1][i]! * ambiente.v + uscite.avvisi[1][i]! * avvisi.v) * m;
    }
    this.limitatore.passa(sinistra, destra, quanti);
  }
}
