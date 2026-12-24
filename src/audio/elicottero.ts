import { CONFIG } from '../config';
import { C } from './canali';
import { Caso, DUE_PI, Filtro, ondina, Ritardo, satura, seno, stringi, Timbro, UnPolo } from './attrezzi';

/** Ogni quanti campioni si ricalcolano filtri e volumi. */
export const BLOCCO = 16;

export type Voce = (typeof CONFIG.suoni)['seahawk' | 'ch47'];
type VoceRotore = Voce['rotori'][number];

/** Passaggi di pala al secondo a regime: 17,2 il Seahawk, 11,25 per ognuno dei due rotori il Chinook. */
export const colpiAlSecondo = (giri: number, pale: number): number => (giri / 60) * pale;

/**
 * I colpi delle pale. A ogni passaggio di pala un impulso breve con l'energia tra 80 e 400 Hz: il ritmo (17 o 11 al secondo)
 * si sente anche dove una nota così bassa non esiste, come negli altoparlanti dell'iPad. Sopra, un soffio che scende di tono e lo schiocco.
 */
export class Rotore {
  /** Passaggi di pala contati finora: la parte decimale è la strada verso il prossimo. */
  fase: number;
  /** Quanto è forte il colpo in questo istante: ci "respirano" sopra motori e aria. */
  battito = 0;
  private t = 1;
  private lama = 0;
  private forza = 1;
  private ritardo = 0.016;
  private readonly soffio: Filtro;
  private readonly corpo: Filtro;
  // valori del blocco
  private passi = 0;
  private veloce = 1;
  private giu = 0;
  private lento = 0;
  private g = { tonfo: 0, botta: 0, secco: 0, soffio: 0 };

  // copie semplici: nel ciclo più stretto non si aprono elenchi
  private readonly n: { tonfo: number; botta: number; secco: number; corpo: number };

  constructor(private readonly campioni: number, private readonly v: VoceRotore, private readonly pale: number, private readonly caso: Caso) {
    this.n = { tonfo: v.tonfo[0], botta: v.botta[0], secco: v.secco[0], corpo: v.corpo[2] };
    this.fase = v.sfasa;
    this.dolce = 1 - Math.exp(-1 / (campioni * 0.001));
    this.soffio = new Filtro(campioni, 900, 0.9);
    this.corpo = new Filtro(campioni, v.corpo[0], v.corpo[1]);
  }

  /** `giri` 1 = regime, `spinta` 1 = in volo a peso normale, `schiocco` 0-1, `duro` scossoni 0-1. */
  regola(giri: number, spinta: number, schiocco: number, vortice: number, doppler: number, meta: number | null): void {
    const { v } = this;
    this.passi = (colpiAlSecondo(v.giri, this.pale) * giri * doppler) / this.campioni;
    this.veloce = (doppler * (0.62 + 0.38 * stringi(giri, 0, 1.1))) / this.campioni;
    // a pale lente la fase segue quella che si vede: ogni soffio arriva quando passa la pala
    if (meta !== null) {
      const scarto = meta * this.pale + v.sfasa - this.fase;
      this.fase += (scarto - Math.round(scarto / this.pale) * this.pale) * 0.03;
    }
    // la forza dell'aria cresce molto in fretta con la velocità delle pale
    const ritmo = stringi(giri, 0, 1.1) ** 3.2;
    const peso = 0.34 + 0.66 * stringi(spinta, 0, 1.7);
    this.g.tonfo = v.tonfo[1] * ritmo * peso;
    this.g.botta = v.botta[1] * ritmo * (0.25 + 0.75 * peso * peso);
    this.g.secco = v.secco[1] * ritmo * stringi(v.sempre + schiocco, 0, 1.15);
    this.g.soffio = v.soffio[2] * stringi(giri, 0, 1.1) ** 1.7 * (0.45 + 0.4 * peso + 0.5 * schiocco + 0.5 * vortice);
    this.lento = stringi(1.35 - giri * 1.5, 0, 1) * stringi(giri * 6, 0.04, 1) * 0.55;
    this.soffioLento = v.soffio[2] * 1.6;
    this.scuote = 0.07 + 0.35 * vortice + 0.1 * schiocco;
    const [da, a] = v.soffio;
    this.giu = Math.exp(-this.t / 0.014);
    this.soffio.regola((a + (da - a) * this.giu) * (0.35 + 0.65 * giri) * doppler, 0.85);
  }
  private scuote = 0.07;
  private readonly dolce: number;
  private soffioLento = 0;

  passo(): number {
    const { v, g, n } = this;
    const prima = Math.floor(this.fase);
    this.fase += this.passi;
    this.t += this.veloce;
    if (Math.floor(this.fase) !== prima) {
      // ogni pala è un po' diversa dalle altre, e nessun colpo è uguale al precedente
      this.lama = (this.lama + 1) % this.pale;
      this.forza = v.lame[this.lama]! * (1 + this.caso.bianco() * this.scuote);
      this.ritardo = 0.016 + this.caso.bianco() * 0.0009;
      this.t = 0;
    }
    const t = this.t - this.ritardo;
    const rumore = this.caso.bianco();
    let y = 0;
    if (t < 0.02) {
      y = ondina(t, n.tonfo) * g.tonfo - ondina(t - 0.0035, n.botta) * g.botta;
      if (g.secco > 0.001) {
        const f = n.secco;
        y += (ondina(t - 0.001, f) - 0.8 * ondina(t - 0.001 - v.doppio, f * 1.12)) * g.secco;
      }
      y *= this.forza;
    } else if (g.secco > 0.001 && t < 0.03) y = -0.8 * ondina(t - 0.001 - v.doppio, n.secco * 1.12) * g.secco * this.forza;
    // inviluppo del soffio: sale di colpo, poi muore
    const u = t + 0.004;
    const e = u < 0 ? 0 : u < 0.004 ? u / 0.004 : Math.exp(-(u - 0.004) / v.dura);
    // un millesimo di dolcezza: senza, ogni pala nuova farebbe un clic
    this.battito += (e - this.battito) * this.dolce;
    const f = this.fase - Math.floor(this.fase);
    const passa = this.lento > 0 ? Math.exp(-(((f - 0.5) / 0.17) ** 2)) * this.lento : 0;
    const aria = this.soffio.passa(rumore);
    y += (aria.banda + 0.35 * aria.basso) * (this.battito * g.soffio * this.forza + passa * this.soffioLento);
    return y + this.corpo.passa(y).banda * n.corpo;
  }
}

/** Tutti gli strati di un elicottero, dall'accensione allo spegnimento, sentiti da dove sta chi ascolta. */
export class SuonoElicottero {
  /** Volume di ogni strato, nell'ordine di `STRATI`. */
  readonly strati = new Float32Array([1, 1, 1, 1, 1]);
  private readonly rotori: Rotore[];
  private readonly timbro: Timbro | null;
  /** Nota e forza, una dopo l'altra. */
  private readonly fischi: Float32Array;
  private readonly ingranaggi: Float32Array;
  private readonly note: Float64Array;
  private readonly denti: Float64Array;
  private coda = 0;
  private tremolo = 0;
  private corrente = 0;
  private readonly rombo: Filtro;
  private readonly fiato: Filtro;
  private readonly fruscio: readonly [Filtro, Filtro];
  private readonly terra: readonly [Filtro, Filtro];
  private readonly scarico: UnPolo;
  private readonly lentezza: UnPolo;
  private readonly folata: UnPolo;
  private readonly orecchie: readonly [Filtro, Filtro, Filtro, Filtro];
  private readonly cabina: Filtro;
  private readonly aria: Ritardo;
  private readonly riflesso: UnPolo;
  private vampa = 0;
  private spento = true;
  private scintilla = 0;
  private readonly scatto: Filtro;

  constructor(private readonly campioni: number, readonly voce: Voce, private readonly caso: Caso) {
    this.rotori = voce.rotori.map((r) => new Rotore(campioni, r, voce.pale, caso));
    this.timbro = voce.coda ? new Timbro(voce.coda.armoniche) : null;
    this.fischi = new Float32Array(voce.turbina.note.flat());
    this.ingranaggi = new Float32Array(voce.trasmissione.flat());
    this.note = new Float64Array(voce.turbina.note.length * 2);
    this.denti = new Float64Array(voce.trasmissione.length);
    this.rombo = new Filtro(campioni, voce.turbina.rombo[0], 0.8);
    this.fiato = new Filtro(campioni, 3600, 1.6);
    this.fruscio = [new Filtro(campioni, 400, 0.6), new Filtro(campioni, 400, 0.6)];
    this.terra = [new Filtro(campioni, 700, 0.6), new Filtro(campioni, 700, 0.6)];
    this.scarico = new UnPolo(campioni, 160);
    this.lentezza = new UnPolo(campioni, 3);
    this.folata = new UnPolo(campioni, 1.4);
    this.orecchie = [new Filtro(campioni, 18_000, 0.75), new Filtro(campioni, 18_000, 0.6), new Filtro(campioni, 18_000, 0.75), new Filtro(campioni, 18_000, 0.6)];
    this.cabina = new Filtro(campioni, voce.cabina[0], voce.cabina[1]);
    this.aria = new Ritardo(Math.ceil(campioni * 0.05));
    this.riflesso = new UnPolo(campioni, 2600);
    this.scatto = new Filtro(campioni, 2700, 5);
  }

  /** Aggiunge `BLOCCO` campioni a sinistra e destra. `s` sono i canali già ammorbiditi, `fase` quella vera del rotore. */
  rendi(sinistra: Float32Array, destra: Float32Array, da: number, s: Float32Array, fase: number): void {
    const { voce, campioni, caso, strati } = this;
    const c = CONFIG.suoni;
    const giri = s[C.giri]!;
    const ng = s[C.turbina]!;
    const starter = s[C.starter]!;
    if (giri < 0.002 && ng < 0.004 && starter < 0.002 && s[C.aria]! < 1) return void (this.spento = true);
    const sforzo = stringi(s[C.sforzo]!, 0, 1.3);
    const dentro = s[C.dentro]!;
    const aperto = s[C.aperto]!;
    const doppler = s[C.doppler]!;
    const distanza = Math.max(1, s[C.distanza]!);
    const vortice = s[C.vortice]!;

    // --- quanto arriva: vicino cresce poco, lontano cala con la distanza; gli acuti si perdono per strada
    const vicino = c.vicino / (c.vicino * 0.42 + distanza * 0.58);
    const fuori = 1 - dentro;
    const g = vicino * fuori + dentro * (0.5 + 0.34 * aperto);
    const acuti = 19_000 / (1 + (distanza / c.acutiMetri) ** 1.25);
    const muro = c.cabina.chiusa + (c.cabina.aperta - c.cabina.chiusa) * aperto * aperto;
    const taglio = Math.exp(Math.log(acuti) * fuori + Math.log(Math.min(muro, acuti)) * dentro);
    for (const o of this.orecchie) o.regola(taglio, o === this.orecchie[0] || o === this.orecchie[2] ? 0.75 : 0.6);
    // le turbine si perdono prima delle pale: da lontano restano i colpi
    const lontano = 1 / (1 + (distanza / c.turbinaMetri) ** 1.5);
    const gMotori = g * (lontano * fuori + dentro * 0.75);
    const gB = g * stringi(c.vicino / Math.max(6, c.vicino + s[C.dietro]! * 1.2), 0.6, 1.5);

    const gira = giri * doppler;
    const meta = s[C.segui]! > 0.5 ? fase : null;
    this.rotori[0]!.regola(giri, s[C.spinta]!, s[C.schiocco]!, vortice, doppler, meta);
    // il secondo rotore si sente un attimo dopo (o prima): girando attorno al Chinook il galoppo cambia
    this.rotori[1]?.regola(giri, s[C.spinta]!, s[C.schiocco]!, vortice, doppler, meta);
    const sfasa = this.rotori[1] ? (s[C.dietro]! / 343) * colpiAlSecondo(voce.rotori[1]!.giri, voce.pale) * giri : 0;
    if (this.rotori[1] && meta === null) {
      const vuole = this.rotori[0]!.fase + voce.rotori[1]!.sfasa - sfasa;
      const scarto = vuole - this.rotori[1].fase;
      this.rotori[1].fase += (scarto - Math.round(scarto / voce.pale) * voce.pale) * 0.004;
    }

    // --- turbina
    const t = voce.turbina;
    const forte = ng * ng;
    const gRombo = t.rombo[1] * forte * (0.35 + 0.65 * sforzo) * (1 - 0.35 * s[C.fronte]!);
    const gFiato = t.fiato * forte * ng * (0.7 + 0.3 * sforzo) * (1 + 0.35 * s[C.fronte]!);
    this.rombo.regola(t.rombo[0] * (0.7 + 0.3 * ng + 0.25 * sforzo) * doppler, 0.75);
    this.fiato.regola(t.fiatoNota * (0.4 + 0.6 * ng) * doppler, 1.5);
    const acceso = ng > 0.24 && starter > 0.1;
    if (acceso && this.spento) this.vampa = 1;
    if (ng > 0.24) this.spento = false;
    else if (ng < 0.1) this.spento = true;

    // --- vento sulla fusoliera e aria che batte a terra
    const aria = s[C.aria]!;
    const gVento = c.ventoFusoliera * Math.min(1.6, (aria / 50) ** 1.9) * (fuori * vicino * 0.7 + dentro * (0.9 + 1.1 * aperto));
    const notaVento = 190 + aria * 15 * (1 + 0.8 * aperto);
    const gTerra = c.soffioTerra * s[C.soffio]! * giri * (fuori * vicino + dentro * 0.4);
    for (const f of this.fruscio) f.regola(notaVento, 0.62);
    for (const f of this.terra) f.regola(480 + 380 * this.rotori[0]!.battito, 0.55);

    // --- da che parte
    const [aS, aD] = lati(s[C.latoA]! * (1 - 0.6 * dentro));
    const [bS, bD] = lati(s[C.latoB]! * (1 - 0.6 * dentro));
    const [mS, mD] = lati(s[C.latoM]! * (1 - 0.6 * dentro));
    const eco = stringi((s[C.eco]! / 1000) * campioni, 1, campioni * 0.05 - 4);
    const gEco = 0.42 * fuori * giri;
    const gTrasm = 0.5 * fuori * lontano * vicino + dentro * c.cabina.ingranaggi;
    const pCoda = voce.coda ? (voce.coda.giri * voce.coda.pale * gira) / 60 / campioni : 0;
    const gCoda = voce.coda ? voce.coda.forza * giri ** 2.4 * (0.5 + 0.8 * s[C.pedali]!) : 0;
    const perdite = c.cabina.perdite * dentro;

    for (let i = da; i < da + BLOCCO; i++) {
      const bianco = caso.bianco();
      const a = this.rotori[0]!.passo() * strati[0]!;
      const battito = this.rotori[0]!.battito;
      // piccole incertezze di giri e d'aria: è ciò che toglie il "finto"
      const deriva = this.lentezza.passa(caso.bianco()) * 14;
      const folata = 1 + this.folata.passa(caso.bianco()) * 26;

      let b = 0;
      if (this.rotori[1]) b = this.rotori[1].passo() * strati[1]!;
      else if (gCoda > 0) {
        this.coda += pCoda * (1 + deriva * 0.004);
        // le pale di coda tagliano l'aria smossa dal rotore grande: il ronzio borbotta
        b = (this.timbro!.leggi(this.coda) * (0.62 + 0.38 * battito) + bianco * 0.16 * (0.4 + 0.6 * Math.abs(seno(this.coda * 0.5)))) * gCoda * strati[1]!;
      }

      let m = 0;
      if (ng > 0.003) {
        for (let k = 0; k < this.fischi.length; k += 2) {
          const nota = this.fischi[k]!;
          const forza = this.fischi[k + 1]!;
          // due motori, mai perfettamente uguali: battono piano tra loro
          for (let q = 0; q < 2; q++) {
            const j = k + q;
            this.note[j]! += (nota * ng * doppler * (1 + (q ? 0.0061 : 0) + deriva * 0.0016)) / campioni;
            if (this.note[j]! > 1) this.note[j]! -= 1;
            m += seno(this.note[j]!) * forza * forte * 0.5;
          }
        }
        const r = this.rombo.passa(bianco);
        m += (r.banda * 0.8 + r.basso * 0.5) * gRombo * (0.72 + 0.5 * battito) * folata + this.fiato.passa(caso.bianco()).banda * gFiato;
      }
      if (this.vampa > 0.001) {
        // il cherosene prende fuoco: un "vuuf" sordo
        this.vampa *= 1 - 2.6 / campioni;
        m += this.scarico.passa(bianco) * 3.2 * this.vampa * (1 - this.vampa) * 4 * t.rombo[1];
      }
      m *= strati[2]!;

      let d = 0;
      if (giri > 0.01) {
        this.tremolo += (giri * voce.rotori[0]!.giri) / 60 / campioni;
        if (this.tremolo > 1) this.tremolo -= 1;
        const am = 0.72 + 0.28 * seno(this.tremolo * voce.pale);
        for (let k = 0; k < this.denti.length; k++) {
          const nota = this.ingranaggi[k * 2]!;
          const forza = this.ingranaggi[k * 2 + 1]!;
          this.denti[k]! += (nota * gira * (1 + deriva * 0.0007)) / campioni;
          if (this.denti[k]! > 1) this.denti[k]! -= 1;
          d += seno(this.denti[k]! + 0.05 * seno(this.tremolo * 5)) * forza;
        }
        d *= am * giri * (0.4 + 0.6 * sforzo);
      }
      if (starter > 0.004) {
        // corrente a bordo, motorino che sale di tono, candele che scoccano
        this.corrente += 1 / campioni;
        const w = this.corrente;
        d += (seno(w * 400) * 0.016 + seno(w * 100) * 0.03 + satura(3 * seno(this.avvia(ng))) * 0.05) * starter;
        this.scintilla -= 1 / campioni;
        if (this.scintilla < 0) this.scintilla = 0.31 + 0.05 * caso.bianco();
        const scocca = this.scintilla > 0.302 && ng < 0.6 ? 1 : 0;
        d += this.scatto.passa(scocca * bianco).banda * 0.5 * starter;
      }
      d *= strati[3]!;

      const fs = this.fruscio[0].passa(bianco);
      const fd = this.fruscio[1].passa(caso.bianco());
      const ts = this.terra[0].passa(caso.bianco()).banda;
      const td = this.terra[1].passa(bianco).banda;
      const schiaffo = 0.7 + 0.5 * battito * dentro;
      const vs = ((fs.basso + 0.5 * fs.banda) * gVento * folata * schiaffo + ts * gTerra * (0.5 + 0.8 * battito)) * strati[4]!;
      const vd = ((fd.basso + 0.5 * fd.banda) * gVento * folata * schiaffo + td * gTerra * (0.5 + 0.8 * battito)) * strati[4]!;

      // --- insieme, poi l'aria e le pareti in mezzo
      const pala = satura(a * g * 0.9);
      const altra = satura(b * gB * 0.9);
      const motori = m * gMotori;
      const insieme = pala + altra + motori;
      this.aria.scrivi(insieme);
      const sotto = this.riflesso.passa(this.aria.leggi(eco)) * gEco;
      const largo = (this.aria.leggi(campioni * 0.0113) - this.aria.leggi(campioni * 0.0171)) * 0.1;
      const xs = pala * aS + altra * bS + motori * mS + sotto + largo + d * gTrasm * fuori * mS;
      const xd = pala * aD + altra * bD + motori * mD + sotto - largo + d * gTrasm * fuori * mD;
      const ys = this.orecchie[1].passa(this.orecchie[0].passa(xs).basso).basso;
      const yd = this.orecchie[3].passa(this.orecchie[2].passa(xd).basso).basso;
      const rimbomba = dentro > 0.01 ? this.cabina.passa(insieme).banda * dentro * voce.cabina[2] : 0;
      const poco = perdite * motori + d * gTrasm * dentro;
      sinistra[i]! += ys + vs + rimbomba + poco + perdite * pala * 0.5;
      destra[i]! += yd + vd + rimbomba + poco + perdite * altra * 0.5;
    }
  }

  private motorino = 0;
  /** Fase del motorino d'avviamento: la sua nota sale insieme alla turbina che trascina. */
  private avvia(ng: number): number {
    this.motorino += (95 + 420 * Math.min(1, ng * 1.6)) / this.campioni;
    if (this.motorino > 1) this.motorino -= 1;
    return this.motorino;
  }
}

const COPPIA: [number, number] = [1, 1];
/** Volume a sinistra e a destra per un suono che arriva da `lato` (-1..1): anche tutto di lato, l'altro orecchio sente qualcosa. */
function lati(lato: number): [number, number] {
  const a = ((stringi(lato, -1, 1) * 0.8 + 1) / 8) * DUE_PI;
  COPPIA[0] = Math.cos(a) * Math.SQRT2;
  COPPIA[1] = Math.sin(a) * Math.SQRT2;
  return COPPIA;
}
