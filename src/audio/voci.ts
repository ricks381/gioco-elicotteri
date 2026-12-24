import { Caso, Filtro, satura, seno, stringi } from './attrezzi';
import type { Volume } from './canali';

/**
 * Un pezzo di suono breve: una nota o un soffio, con quando comincia, quanto ci mette a salire, quanto tiene e quanto ci mette a spegnersi.
 * Pulsanti, avvisi, urti, gabbiani e campane sono elenchi di questi pezzi (`ricette.ts`).
 */
export interface Pezzo {
  /** Presente = soffio filtrato, con questa strettezza; assente = nota. */
  soffio?: number;
  /** Frequenza all'inizio e, se scivola, alla fine e in quanti secondi. */
  nota: number;
  verso?: number;
  in?: number;
  forza: number;
  /** Secondi: attesa prima di cominciare, salita, tenuta, spegnimento. */
  da?: number;
  sale?: number;
  tiene?: number;
  muore: number;
  /** Quanta seconda e terza armonica: 0 = nota pura. */
  pieno?: number;
  /** Tremolio: volte al secondo e quanto. */
  trema?: readonly [number, number];
}

export type Uscita = Exclude<Volume, 'generale'>;

class Nota {
  libera = true;
  uscita: Uscita = 'avvisi';
  private p!: Pezzo;
  private t = 0;
  private fase = 0;
  private e = 0;
  private forza = 0;
  private s = 1;
  private d = 1;
  private readonly filtro: Filtro;

  constructor(private readonly campioni: number, private readonly caso: Caso) {
    this.filtro = new Filtro(campioni);
  }

  comincia(p: Pezzo, uscita: Uscita, quanto: number, lato: number): void {
    this.p = p;
    this.uscita = uscita;
    this.forza = p.forza * quanto;
    this.t = -(p.da ?? 0);
    this.fase = 0;
    this.e = 0;
    const a = (stringi(lato, -1, 1) * 0.8 + 1) * 0.25 * Math.PI;
    this.s = Math.cos(a) * Math.SQRT2;
    this.d = Math.sin(a) * Math.SQRT2;
    this.filtro.regola(p.nota, p.soffio ?? 1);
    this.libera = false;
  }

  /** Quanto si sente adesso: serve a scegliere chi togliere se sono troppe. */
  get peso(): number {
    return this.t < 0 ? this.forza : this.e * this.forza;
  }

  rendi(sinistra: Float32Array, destra: Float32Array, quanti: number): void {
    const { p, campioni } = this;
    const dt = 1 / campioni;
    const sale = p.sale ?? 0.0015;
    const tiene = p.tiene ?? 0;
    const cala = Math.exp(-dt / (p.muore * 0.2));
    const [quante, quanta] = p.trema ?? [0, 0];
    for (let i = 0; i < quanti; i++, this.t += dt) {
      if (this.t < 0) continue;
      if (this.t < sale) this.e = this.t / sale;
      else if (this.t < sale + tiene) this.e = 1;
      else this.e *= cala;
      const k = p.verso === undefined ? 0 : Math.min(1, this.t / (p.in ?? sale + tiene + p.muore));
      const nota = p.verso === undefined ? p.nota : p.nota * (p.verso / p.nota) ** k;
      let y: number;
      if (p.soffio !== undefined) {
        if (p.verso !== undefined && (i & 15) === 0) this.filtro.regola(nota, p.soffio);
        y = this.filtro.passa(this.caso.bianco()).banda;
      } else {
        this.fase += nota * dt * (1 + quanta * (quante ? seno(this.t * quante) : 0));
        y = seno(this.fase);
        if (p.pieno) y = satura(y * (1 + 3 * p.pieno) + p.pieno * 0.6 * seno(this.fase * 2));
      }
      y *= this.e * this.forza;
      sinistra[i]! += y * this.s;
      destra[i]! += y * this.d;
    }
    if (this.t > sale + tiene && this.e < 0.0004) this.libera = true;
  }
}

/** Le note che suonano adesso: un numero fisso, preparate prima. */
export class Coro {
  private readonly note: Nota[];

  constructor(campioni: number, caso: Caso, quante = 48) {
    this.note = Array.from({ length: quante }, () => new Nota(campioni, caso));
  }

  suona(pezzi: readonly Pezzo[], uscita: Uscita, quanto = 1, lato = 0): void {
    for (const p of pezzi) {
      let n = this.note.find((x) => x.libera);
      if (!n) {
        n = this.note.reduce((a, b) => (b.peso < a.peso ? b : a));
        // tutte occupate: una nota debole non toglie il posto a chi si sente
        if (n.peso > p.forza * quanto) continue;
      }
      n.comincia(p, uscita, quanto, lato);
    }
  }

  rendi(uscite: Readonly<Record<Uscita, readonly [Float32Array, Float32Array]>>, quanti: number): void {
    for (const n of this.note) if (!n.libera) n.rendi(uscite[n.uscita][0], uscite[n.uscita][1], quanti);
  }
}
