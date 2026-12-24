import { C } from './canali';
import { Caso, Filtro, satura, seno, stringi, UnPolo } from './attrezzi';
import { BLOCCO } from './elicottero';

/** Suoni che durano finché dura ciò che li fa: motorini, corda sotto sforzo, ruote, sabbia e pioggia sulla fusoliera, spruzzi, fruscio della radio. */
export class Continui {
  private fasi = new Float64Array(4);
  private readonly olio: UnPolo;
  private readonly goccia: UnPolo;
  private readonly rotola: Filtro;
  private readonly corda: readonly Filtro[];
  private prossimo = 0;
  private strappo = 0;
  private quale = 0;
  private readonly sabbia: Filtro;
  private readonly sassi: Filtro;
  private readonly lamiera: readonly [Filtro, Filtro];
  private readonly acqua: readonly [Filtro, Filtro];
  private readonly radio: readonly [Filtro, Filtro];
  private readonly parole: UnPolo;
  private sillaba = 0;
  private voce = 0;
  private dente = 0;
  private giunto = 0;

  constructor(private readonly campioni: number, private readonly caso: Caso) {
    this.olio = new UnPolo(campioni, 1500);
    this.goccia = new UnPolo(campioni, 2600);
    this.rotola = new Filtro(campioni, 140, 0.8);
    this.corda = [new Filtro(campioni, 690, 26), new Filtro(campioni, 930, 30), new Filtro(campioni, 1310, 30)];
    this.sabbia = new Filtro(campioni, 4200, 0.6);
    this.sassi = new Filtro(campioni, 2400, 2.5);
    this.lamiera = [new Filtro(campioni, 640, 3.5), new Filtro(campioni, 1480, 4)];
    this.acqua = [new Filtro(campioni, 1500, 0.5), new Filtro(campioni, 1700, 0.5)];
    this.radio = [new Filtro(campioni, 1700, 0.8), new Filtro(campioni, 900, 2.2)];
    this.parole = new UnPolo(campioni, 26);
  }

  /** `volo` = elicottero e cose attorno; `avvisi` = la radio. */
  rendi(volo: readonly [Float32Array, Float32Array], avvisi: readonly [Float32Array, Float32Array], da: number, s: Float32Array): void {
    const { campioni, caso, fasi } = this;
    const motorino = s[C.motorino]!;
    const gira = Math.abs(s[C.verricello]!);
    const tiro = stringi(s[C.tiro]!, 0, 1.4);
    const cigola = s[C.cigola]!;
    const rotola = s[C.rotola]!;
    const { 0: vs, 1: vd } = volo;
    const fine = da + BLOCCO;

    if (motorino > 2) {
      // motore idraulico: nota, denti degli ingranaggi e olio in pressione
      const g = 0.075 * Math.min(1, motorino / 60);
      for (let i = da; i < fine; i++) {
        fasi[0] = (fasi[0]! + motorino / campioni) % 1;
        fasi[1] = (fasi[1]! + (motorino * 6.3) / campioni) % 1;
        const y = this.olio.passa(satura(2.6 * seno(fasi[0]!)) + 0.55 * seno(fasi[0]! * 3) + 0.3 * seno(fasi[0]! * 4) + 0.35 * seno(fasi[1]!) + 0.3 * caso.bianco()) * g;
        vs[i]! += y;
        vd[i]! += y;
      }
    }
    if (gira > 0.02) {
      // tamburo del verricello: sotto carico la nota scende e si fa ruvida; i denti ticchettano
      const v = Math.min(1, gira / 2);
      const nota = (120 + 210 * v) * (1 - 0.16 * Math.min(1, tiro));
      const g = Math.min(1, gira * 4) * (0.05 + 0.045 * tiro);
      for (let i = da; i < fine; i++) {
        fasi[2] = (fasi[2]! + nota / campioni) % 1;
        fasi[3] = (fasi[3]! + (nota * 9.1) / campioni) % 1;
        this.dente += (11 + 16 * v) / campioni;
        if (this.dente > 1) this.dente -= 1;
        const tic = this.dente < 0.06 ? 1 - this.dente / 0.06 : 0;
        const y = (satura((1.6 + 2.5 * tiro) * seno(fasi[2]!)) * 0.8 + 0.16 * seno(fasi[3]!) + tic * caso.bianco() * 0.9) * g;
        vs[i]! += y * 0.95;
        vd[i]! += y * 1.05;
      }
    }
    if (cigola > 0.01 || Math.abs(this.corda[this.quale]!.banda) > 1e-4) {
      // le fibre scivolano a strappi: ogni strappo fa suonare il cavo con una nota sua
      for (let i = da; i < fine; i++) {
        this.prossimo -= 1 / campioni;
        if (this.prossimo < 0 && cigola > 0.01) {
          this.strappo = (0.4 + 0.6 * Math.abs(caso.bianco())) * cigola;
          this.quale = Math.floor(caso.tra(0, 2.999));
          this.corda[this.quale]!.regola([690, 930, 1310][this.quale]! * caso.tra(0.9, 1.12), 28);
          // ogni tanto una raffica di strappi vicini: è il cigolio
          this.prossimo = caso.bianco() > -0.55 ? caso.tra(0.006, 0.02) : caso.tra(0.16, 0.7) / (0.35 + cigola);
        }
        const x = this.strappo * caso.bianco();
        this.strappo *= 1 - 340 / campioni;
        let y = 0;
        for (const f of this.corda) y += f.passa(x).banda;
        y *= 4;
        vs[i]! += y;
        vd[i]! += y * 0.8;
      }
    }
    if (rotola > 0.15) {
      const v = Math.min(1, rotola / 22);
      this.rotola.regola(190 + 260 * v, 0.7);
      const g = Math.min(1, rotola / 3) * (0.16 + 0.3 * v);
      for (let i = da; i < fine; i++) {
        // le giunture del cemento, ogni 5 metri
        this.giunto += rotola / 5 / campioni;
        if (this.giunto > 1) this.giunto -= 1;
        const y = this.rotola.passa(caso.bianco() * (1 + (this.giunto < 0.03 ? 5 : 0))).basso * g;
        vs[i]! += y;
        vd[i]! += y;
      }
    }
    const sabbia = s[C.sabbia]!;
    if (sabbia > 0.004) {
      const quante = (60 + 1500 * sabbia) / campioni;
      const g = 0.16 * sabbia ** 0.7;
      for (let i = da; i < fine; i++) {
        const b = caso.bianco();
        const granello = Math.abs(caso.bianco()) < quante ? b * 9 : 0;
        const soffio = this.sabbia.passa(b).banda;
        const y = this.sassi.passa(granello).banda;
        vs[i]! += (soffio * 0.5 + y) * g;
        vd[i]! += (soffio * 0.5 + y * 0.6 + granello * 0.05) * g;
      }
    }
    const gocce = s[C.gocce]!;
    if (gocce > 0.004) {
      // gocce sulla lamiera: tante, piccole, ognuna fa vibrare il pannello
      const quante = (40 + 420 * gocce) / campioni;
      const g = 0.2 * gocce ** 0.6;
      for (let i = da; i < fine; i++) {
        const b = caso.bianco();
        const x = this.goccia.passa(Math.abs(caso.bianco()) < quante ? b * 26 : b * 0.05);
        const a = this.lamiera[0].passa(x).banda;
        const c = this.lamiera[1].passa(x).banda;
        vs[i]! += (a + c * 0.5) * g;
        vd[i]! += (a * 0.7 + c * 0.75) * g;
      }
    }
    const spruzzi = s[C.spruzzi]!;
    if (spruzzi > 0.004) {
      this.acqua[0].regola(1100 + 1300 * spruzzi, 0.45);
      this.acqua[1].regola(1300 + 1500 * spruzzi, 0.45);
      const g = 0.2 * spruzzi;
      for (let i = da; i < fine; i++) {
        vs[i]! += this.acqua[0].passa(caso.bianco()).banda * g;
        vd[i]! += this.acqua[1].passa(caso.bianco()).banda * g;
      }
    }
    const radio = s[C.radio]!;
    if (radio > 0.004) {
      for (let i = da; i < fine; i++) {
        // il fruscio sale e scende col ritmo di chi parla, senza fingere una voce
        this.sillaba -= 1 / campioni;
        if (this.sillaba < 0) {
          this.sillaba = caso.tra(0.09, 0.24);
          this.voce = caso.bianco() > -0.62 ? caso.tra(0.35, 1) : 0.05;
          this.radio[1].regola(caso.tra(520, 1500), 2.4);
        }
        const e = this.parole.passa(this.voce);
        const b = caso.bianco();
        const y = satura(this.radio[0].passa(b).banda * 0.35 + this.radio[1].passa(b).banda * 1.7 * e) * 0.13 * radio;
        avvisi[0][i]! += y;
        avvisi[1][i]! += y;
      }
    }
  }
}
