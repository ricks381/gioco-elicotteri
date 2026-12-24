import { CONFIG } from '../config';
import { C } from './canali';
import { Caso, Filtro, seno, stringi, UnPolo } from './attrezzi';
import { BLOCCO } from './elicottero';
import { RICETTE } from './ricette';
import type { Coro } from './voci';

type Coppia = readonly [Float32Array, Float32Array];

/** Oltre questa frequenza pioggia, schiuma e foglie si spengono: è il fruscio acuto che dopo dieci minuti stanca. */
const ARIA = 6500;

/** Un'onda che arriva a riva: cresce, si rompe, si ritira. Ne girano tre, sfalsate, da lati diversi. */
class Frangente {
  private t: number;
  private dura = 8;
  private alta = 1;
  private lato = 0;
  private readonly basso: Filtro;
  private readonly schiuma: Filtro;
  private g = 0;
  private gs = 0;

  constructor(private readonly campioni: number, private readonly caso: Caso, inizio: number) {
    this.t = inizio;
    this.basso = new Filtro(campioni, 260, 0.6);
    this.schiuma = new Filtro(campioni, 2200, 0.5);
  }

  regola(onde: number): void {
    this.t += BLOCCO / this.campioni / this.dura;
    if (this.t > 1) {
      this.t = 0;
      this.dura = this.caso.tra(6.5, 11);
      this.alta = this.caso.tra(0.55, 1);
      this.lato = this.caso.tra(-0.75, 0.75);
    }
    // cresce fino a 0,38, lì si rompe, poi la schiuma scivola indietro
    const t = this.t;
    const cresce = stringi(t / 0.38, 0, 1) ** 2.4;
    const muore = t < 0.38 ? 1 : Math.exp(-(t - 0.38) * 5.2);
    this.g = cresce * muore * this.alta * (0.4 + 0.5 * onde);
    this.gs = (t < 0.33 ? 0 : stringi((t - 0.33) / 0.06, 0, 1) * Math.exp(-Math.max(0, t - 0.39) * 4)) * this.alta * (0.3 + 0.35 * onde) + this.g * 0.12;
    this.basso.regola(180 + 420 * cresce * muore, 0.6);
    this.schiuma.regola(1500 + 1900 * muore * cresce, 0.45);
  }

  passo(): number {
    const b = this.caso.bianco();
    return this.basso.passa(b).basso * this.g * 1.1 + this.schiuma.passa(b).banda * this.gs;
  }

  get sinistra(): number {
    return 1 - this.lato * 0.6;
  }

  get destra(): number {
    return 1 + this.lato * 0.6;
  }
}

/** Ciò che si sente attorno, elicottero a parte: mare, gabbiani, vento, paese, pioggia, notte. */
export class Ambiente {
  private readonly onde: readonly Frangente[];
  private readonly mare: readonly [UnPolo, UnPolo];
  private readonly sciabordio: UnPolo;
  private readonly vento: readonly [Filtro, Filtro];
  private readonly fischio: readonly [Filtro, Filtro];
  private readonly foglie: Filtro;
  private readonly raffica: UnPolo;
  private readonly giro: UnPolo;
  private readonly pioggia: readonly [Filtro, Filtro];
  private readonly gocce: Filtro;
  private readonly gente: readonly [Filtro, Filtro];
  private readonly chiacchiere: UnPolo;
  private readonly acqua: readonly [Filtro, Filtro];
  private readonly gorgoglio: UnPolo;
  private readonly grilli = Float64Array.from([0, 0.21, 0.52, 0.77]);
  private readonly cri = new Float64Array(4);
  private readonly attese = { gabbiano: 1.5, campana: 9, tuono: 6, sirena: 14 };
  private readonly orecchie: readonly [Filtro, Filtro];

  constructor(private readonly campioni: number, private readonly caso: Caso, private readonly coro: Coro) {
    this.onde = [0.1, 0.45, 0.8].map((t) => new Frangente(campioni, caso, t));
    this.mare = [new UnPolo(campioni, 210), new UnPolo(campioni, 210)];
    this.sciabordio = new UnPolo(campioni, 0.6);
    this.vento = [new Filtro(campioni, 300, 0.6), new Filtro(campioni, 300, 0.6)];
    this.fischio = [new Filtro(campioni, 620, 9), new Filtro(campioni, 840, 11)];
    this.foglie = new Filtro(campioni, 3200, 0.5);
    this.raffica = new UnPolo(campioni, 0.35);
    this.giro = new UnPolo(campioni, 0.5);
    this.pioggia = [new Filtro(campioni, 2900, 0.4), new Filtro(campioni, 3300, 0.4)];
    this.gocce = new Filtro(campioni, 1900, 2);
    this.gente = [new Filtro(campioni, 480, 1.3), new Filtro(campioni, 1150, 1.6)];
    this.chiacchiere = new UnPolo(campioni, 3.5);
    this.acqua = [new Filtro(campioni, 900, 0.7), new Filtro(campioni, 1500, 1.1)];
    this.gorgoglio = new UnPolo(campioni, 9);
    this.orecchie = [new Filtro(campioni, ARIA, 0.6), new Filtro(campioni, ARIA, 0.6)];
  }

  /** Versi e rintocchi che capitano ogni tanto. */
  private capita(chi: keyof Ambiente['attese'], quanto: number, ogni: readonly [number, number], lato: number): void {
    if (quanto < 0.03) return;
    this.attese[chi] -= BLOCCO / this.campioni;
    if (this.attese[chi] > 0) return;
    this.attese[chi] = this.caso.tra(ogni[0], ogni[1]);
    this.coro.suona(RICETTE[chi].pezzi(this.caso), 'ambiente', quanto, lato);
  }

  rendi([us, ud]: Coppia, da: number, s: Float32Array): void {
    const { campioni, caso } = this;
    const c = CONFIG.suoni.ambiente;
    const onde = stringi(s[C.onde]!, 0, 3.5);
    const riva = s[C.riva]! * c.riva;
    const largo = s[C.largo]! * c.largo * (0.35 + 0.4 * onde);
    const vento = s[C.vento]!;
    const pioggia = s[C.pioggia]! * c.pioggia;
    const paese = s[C.paese]! * c.paese;
    const porto = s[C.porto]!;
    const bosco = s[C.bosco]! * c.bosco * stringi(vento / 9, 0.12, 1.4);
    const torrente = s[C.torrente]! * c.torrente;
    const notte = s[C.notte]! * c.notte;

    this.capita('gabbiano', s[C.gabbiani]! * c.gabbiani, [1.8, 7], stringi(s[C.latoGabbiani]! + caso.bianco() * 0.4, -1, 1));
    this.capita('campana', s[C.paese]! * c.campana, [24, 60], -0.3);
    this.capita('tuono', stringi((s[C.pioggia]! - 0.6) * 2.5, 0, 1) * c.tuono, [22, 60], caso.bianco() * 0.7);
    this.capita('sirena', porto * c.sirena, [50, 120], 0.4);

    for (const o of this.onde) o.regola(onde);
    const raffica = 1 + this.raffica.y * 70;
    const forza = c.vento * Math.min(1.5, (Math.max(0, vento * raffica) / 14) ** 1.5);
    const nota = 160 + vento * 24 * raffica;
    for (const f of this.vento) f.regola(nota, 0.65);
    const giro = this.giro.y * 60;
    const gFischio = s[C.fischia]! * c.fischio * Math.min(1.3, (Math.max(0, vento * raffica) / 13) ** 2);
    this.fischio[0].regola(560 * (1 + 0.25 * giro) * raffica ** 0.4, 10);
    this.fischio[1].regola(835 * (1 - 0.2 * giro) * raffica ** 0.4, 12);
    // in cabina con le porte chiuse il mondo resta fuori
    const chiuso = s[C.dentro]! * (1 - s[C.aperto]!);
    for (const f of this.orecchie) f.regola(ARIA * (1 - chiuso) ** 2 + 500, 0.6);
    const g = 1 - 0.65 * chiuso;

    for (let i = da; i < da + BLOCCO; i++) {
      const b = caso.bianco();
      const q = caso.bianco();
      this.raffica.passa(caso.bianco());
      this.giro.passa(q);
      let xs = 0;
      let xd = 0;
      if (riva > 0.002) for (const o of this.onde) {
        const y = o.passo() * riva;
        xs += y * o.sinistra;
        xd += y * o.destra;
      }
      if (largo > 0.002) {
        const e = 1 + this.sciabordio.passa(caso.bianco()) * 60;
        xs += this.mare[0].passa(b) * largo * 2.4 * e;
        xd += this.mare[1].passa(q) * largo * 2.4 * (2 - e);
      }
      if (forza > 0.0005) {
        const a = this.vento[0].passa(b);
        const d = this.vento[1].passa(q);
        xs += (a.basso + a.banda * 0.3) * forza;
        xd += (d.basso + d.banda * 0.3) * forza;
      }
      if (gFischio > 0.0005) {
        xs += this.fischio[0].passa(q).banda * gFischio;
        xd += this.fischio[1].passa(b).banda * gFischio;
      }
      if (bosco > 0.001) {
        const y = this.foglie.passa(b).banda * bosco * raffica;
        xs += y;
        xd += y * 0.8;
      }
      if (pioggia > 0.001) {
        const goccia = this.gocce.passa(Math.abs(q) < 0.004 ? b * 8 : 0).banda * 0.6;
        xs += (this.pioggia[0].passa(b).banda + goccia) * pioggia;
        xd += (this.pioggia[1].passa(q).banda + goccia * 0.5) * pioggia;
      }
      if (paese > 0.001) {
        // brusio di piazza: due bande di voce che salgono e scendono
        const e = stringi(0.6 + this.chiacchiere.passa(caso.bianco()) * 26, 0, 1.6);
        const y = (this.gente[0].passa(b).banda * e + this.gente[1].passa(q).banda * (1.3 - e * 0.6) * 0.6) * paese;
        xs += y;
        xd += y * 0.75;
      }
      if (torrente > 0.001) {
        const e = stringi(0.7 + this.gorgoglio.passa(caso.bianco()) * 22, 0.1, 1.8);
        const y = (this.acqua[0].passa(b).banda + this.acqua[1].passa(q).banda * e) * torrente;
        xs += y;
        xd += y * 0.85;
      }
      if (notte > 0.001) {
        for (let k = 0; k < 4; k++) {
          // ogni grillo: tre strofinate, poi silenzio
          this.grilli[k]! += (0.95 + k * 0.17) / campioni;
          if (this.grilli[k]! > 1) this.grilli[k]! -= 1;
          const p = this.grilli[k]! * 7;
          if (p > 3) continue;
          const u = p - Math.floor(p);
          this.cri[k]! = (this.cri[k]! + (4100 + k * 260) / campioni) % 1;
          const y = seno(this.cri[k]!) * Math.sin(Math.PI * stringi(u * 1.5, 0, 1)) ** 2 * notte * (0.4 + 0.2 * k);
          xs += y * (k & 1 ? 1 : 0.35);
          xd += y * (k & 1 ? 0.35 : 1);
        }
      }
      us[i]! += this.orecchie[0].passa(xs).basso * g;
      ud[i]! += this.orecchie[1].passa(xd).basso * g;
    }
  }
}
