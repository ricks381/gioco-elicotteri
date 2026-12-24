import { Vector3 } from 'three/webgpu';
import { CONFIG } from '../config';
import { Corda } from '../physics/corda';
import type { MondoFisico } from '../physics/mondo';
import { avvicina } from '../physics/numeri';
import { Persona } from '../physics/persona';
import type { Volo } from '../physics/volo';
import type { Impianti } from '../vehicles/impianti';

/** Che cosa sta succedendo: qualcuno aspetta fuori, è appeso al cavo, sta entrando, sono tutti a bordo, qualcuno sta scendendo. */
export type Fase = 'terra' | 'cavo' | 'sale' | 'bordo' | 'scende';
/** `restano` = quante persone sono ancora fuori. */
export type EventoSoccorso = { tipo: 'pronto' } | { tipo: 'aBordo'; restano: number } | { tipo: 'aTerra'; salva: boolean };

/** Tappe dell'addetto: seduto dietro, accanto alla porta per accogliere, davanti alla soglia, seduto sulla soglia con le gambe fuori. */
export const TAPPE = { sedile: 0, accoglie: 1, davanti: 2, soglia: 3 } as const;
/** Punto accanto al portellone dove si mette piede a terra, rispetto all'elicottero. */
const FUORI = new Vector3(1.8, 0, -0.33);
/** Quante persone possono esserci: tante quante sono le figure disegnate (`squadra.ts`). */
export const MASSIMO = 3;

interface Punto {
  x: number;
  z: number;
}

/** Verricello del Seahawk: chi fa cosa e quando. Senza grafica. */
export class Soccorso {
  readonly corda: Corda;
  /** Tutte le persone da soccorrere: una sul piazzale, o i naufraghi di una missione. */
  readonly persone: readonly Persona[];
  /** Quelle che aspettano ancora fuori, a terra o in acqua. */
  fuori: Persona[] = [];
  /** Quelle già in cabina. */
  dentro: Persona[] = [];
  /** Quella di cui ci si occupa: appesa, che entra o che esce; altrimenti la più vicina fra quelle fuori. */
  persona: Persona;
  /** In missione: dove sono le persone in acqua, e quante erano già a bordo al punto di controllo. */
  naufraghi: { fuori: readonly Punto[]; dentro: number } | null = null;
  /** Il pilota ha scelto il verricello; `attivo` = i comandi della corda muovono il cavo. */
  vuole = false;
  attivo = false;
  fase: Fase = 'terra';
  /** Avanzamento di salita o discesa, da 0 a 1. */
  t = 0;
  /** Tappa dell'addetto, con i passaggi intermedi. */
  addetto = 0;
  addettoPrima = 0;
  /** È stata riportata alla base. */
  salva = false;
  alEvento: (e: EventoSoccorso) => void = () => {};
  private avvisato = false;

  constructor(private readonly mondo: MondoFisico, readonly volo: Volo, private readonly impianti: Impianti) {
    this.corda = new Corda(mondo, volo, 'verricello');
    this.persone = Array.from({ length: MASSIMO }, () => new Persona(mondo));
    this.persona = this.persone[0]!;
    this.alSuoPosto();
  }

  /** Dove aspetta la persona da soccorrere sul piazzale. */
  private get posto(): Punto & { prua: number } {
    const [x, z, prua] = CONFIG.soccorso.posto;
    return { x: this.mondo.base.x + x, z: this.mondo.base.z + z, prua };
  }

  private alSuoPosto(): void {
    for (const p of this.persone) {
      p.sospendi(null);
      p.togli();
    }
    const n = this.naufraghi;
    const posti = n ? n.fuori.map((q) => ({ ...q, prua: (q.x * 7 + q.z * 13) % 360 })) : [this.posto];
    this.fuori = posti.map(({ x, z, prua }, i) => {
      const p = this.persone[i]!;
      p.giubbotto = !!n;
      p.metti(x, z, (prua * Math.PI) / 180);
      return p;
    });
    this.dentro = this.persone.slice(this.fuori.length, this.fuori.length + (n?.dentro ?? 0));
    for (const p of this.dentro) p.giubbotto = true;
    this.persona = this.fuori[0] ?? this.dentro[0]!;
    this.pesa();
    this.fase = this.fuori.length ? 'terra' : 'bordo';
    this.t = 0;
    this.salva = false;
  }

  private pesa(): void {
    this.volo.passeggeri = this.dentro.reduce((s, p) => s + p.massa, 0);
  }

  /** Quante persone sono a bordo. */
  get aBordo(): number {
    return this.dentro.length;
  }

  /** Tutto da capo: cavo dentro, addetto seduto, persone dove aspettavano. */
  azzera(): void {
    this.ritira();
    this.addetto = this.addettoPrima = 0;
    if (this.naufraghi || this.fase !== 'terra' || this.spostata) this.alSuoPosto();
  }

  /** In missione le persone sono altrove; `null` = si torna a quella del piazzale. */
  prepara(naufraghi: Soccorso['naufraghi']): void {
    this.ritira();
    this.addetto = this.addettoPrima = 0;
    this.naufraghi = naufraghi;
    this.alSuoPosto();
  }

  /** Cavo dentro e comandi al gancio. Chi era appeso resta lì sotto; chi sta salendo o è a bordo resta a bordo. */
  ritira(): void {
    if (this.fase === 'cavo') {
      const { x, z } = this.persona.adesso.posizione;
      this.corda.raccogli();
      this.fuori.push(this.persona);
      this.fase = 'terra';
      this.persona.metti(x, z, this.persona.giro, this.persona.adesso.posizione.y + 1);
    } else this.corda.raccogli();
    this.corda.comando = 0;
    this.vuole = this.attivo = this.avvisato = false;
  }

  /** Dove si vedono le persone sulla mappa: a terra, in acqua o appese. A bordo non serve. */
  get dove(): Punto[] {
    return [...this.fuori, ...(this.fase === 'cavo' ? [this.persona] : [])].map((p) => p.adesso.posizione);
  }

  /** La prossima persona di cui occuparsi, se ce n'è ancora fuori. */
  get prossima(): Punto | null {
    if (this.fuori.includes(this.persona)) return this.persona.adesso.posizione;
    const { x, z } = this.volo.adesso.posizione;
    const lontana = (p: Punto) => Math.hypot(p.x - x, p.z - z);
    return this.fuori.map((p) => p.adesso.posizione).sort((a, b) => lontana(a) - lontana(b))[0] ?? null;
  }

  /** Non è più dove aspettava? */
  get spostata(): boolean {
    if (this.naufraghi) return false;
    const { x, z } = this.posto;
    const p = this.persona.adesso.posizione;
    return this.fase !== 'terra' || Math.hypot(p.x - x, p.z - z) > 0.5;
  }

  /** Portellone aperto e addetto alla soglia: il cavo può scendere. */
  get pronto(): boolean {
    return this.attivo && this.vuole && this.aperto && this.addetto >= TAPPE.soglia - 0.02;
  }

  private get aperto(): boolean {
    return this.impianti.portellone.t > 0.97;
  }

  /** Finché l'addetto lavora o qualcuno sale, il portellone non si chiude. */
  get occupato(): boolean {
    return this.vuole || this.attivo || this.fase === 'sale' || this.fase === 'scende' || this.addetto > TAPPE.accoglie;
  }

  /** Con una persona appesa non si torna al gancio. */
  get puoSmettere(): boolean {
    return this.vuole && this.fase !== 'cavo' && this.fase !== 'sale' && !this.corda.presa;
  }

  usa(): void {
    this.vuole = true;
    this.impianti.portellone.meta = 1;
  }

  smetti(): void {
    if (this.puoSmettere) this.vuole = false;
  }

  /** Può scendere qualcuno? */
  get puoScendere(): boolean {
    return this.dentro.length > 0 && (this.fase === 'bordo' || this.fase === 'terra');
  }

  /** A terra, accanto al portellone: una alla volta, finché la cabina è vuota. */
  faiScendere(): void {
    if (!this.puoScendere) return;
    this.persona = this.dentro.at(-1)!;
    this.fase = 'scende';
    this.t = 0;
    this.impianti.portellone.meta = 1;
  }

  /** La persona agganciata poggia a terra: si può sganciare. */
  get puoSganciare(): boolean {
    return this.fase === 'cavo' && this.persona.altezza < 0.3;
  }

  sgancia(): void {
    if (!this.puoSganciare) return;
    this.corda.sgancia();
    this.fuori.push(this.persona);
    this.fase = 'terra';
  }

  /** Dove andrebbe l'addetto adesso. */
  private get meta(): number {
    if (this.fase === 'sale' || this.fase === 'scende' || (this.fase === 'cavo' && this.corda.lunghezza < CONFIG.soccorso.lascia)) return TAPPE.accoglie;
    if (this.attivo && (this.vuole || !this.corda.riposto)) return this.aperto ? TAPPE.soglia : TAPPE.accoglie;
    return TAPPE.sedile;
  }

  /** Mentre nessuno sale o scende ci si occupa della persona più vicina. */
  private scegli(): void {
    const { x, z } = this.volo.adesso.posizione;
    const lontana = (p: Persona) => Math.hypot(p.adesso.posizione.x - x, p.adesso.posizione.z - z);
    // chi è già scelto cede il posto solo a chi è più vicino di un metro buono
    let meno = this.fuori.includes(this.persona) ? lontana(this.persona) - 1 : Infinity;
    for (const p of this.fuori) if (lontana(p) < meno) [meno, this.persona] = [lontana(p), p];
  }

  /** Prima del passo degli elicotteri. `libera` = la corda dei carichi è tutta dentro. */
  prima(dt: number, libera: boolean): void {
    const c = this.corda;
    if (this.vuole && libera) this.attivo = true;
    if (this.attivo && !this.vuole) {
      c.comando = -1;
      if (c.riposto) this.attivo = this.avvisato = false;
    } else if (!this.pronto && c.comando > 0) c.comando = 0;
    if (this.pronto && !this.avvisato) {
      this.avvisato = true;
      this.alEvento({ tipo: 'pronto' });
    }
    if (this.fase === 'terra') this.scegli();
    c.passo(dt);
    if (c.carico && this.fase === 'terra') {
      this.persona = c.carico as Persona;
      this.fuori = this.fuori.filter((p) => p !== this.persona);
      this.fase = 'cavo';
    }
    // quasi arrivata: l'addetto la gira con la schiena alla cabina
    const vicina = this.fase === 'cavo' && c.lunghezza < CONFIG.soccorso.siGira;
    for (const p of this.persone) p.passo(dt, vicina && p === this.persona ? this.volo.letture.prua + Math.PI / 2 : null);
    this.addettoPrima = this.addetto;
    this.addetto = avvicina(this.addetto, this.meta, dt / CONFIG.soccorso.passo);
    this.sposta(dt);
  }

  private sposta(dt: number): void {
    const c = this.corda;
    if (this.fase === 'cavo' && c.lunghezza <= c.minima + 0.02 && this.aperto && Math.abs(this.addetto - TAPPE.accoglie) < 0.02) {
      c.raccogli();
      this.persona.togli();
      this.dentro.push(this.persona);
      this.pesa();
      this.fase = 'sale';
      this.t = 0;
    } else if (this.fase === 'sale') {
      this.t = Math.min(1, this.t + dt / CONFIG.soccorso.aBordo);
      if (this.t < 1) return;
      this.fase = this.fuori.length ? 'terra' : 'bordo';
      this.alEvento({ tipo: 'aBordo', restano: this.fuori.length });
    } else if (this.fase === 'scende' && this.aperto && this.addetto >= TAPPE.accoglie - 0.02) {
      this.t = Math.min(1, this.t + dt / CONFIG.soccorso.aBordo);
      if (this.t < 1) return;
      const { posizione, rotazione } = this.volo.adesso;
      // chi scende dopo si mette di fianco a chi è già giù
      const p = FUORI.clone().setZ(FUORI.z - 0.8 * this.fuori.length).applyQuaternion(rotazione).add(posizione);
      this.persona.metti(p.x, p.z, this.volo.letture.prua + Math.PI / 2, p.y + 0.5);
      this.dentro = this.dentro.filter((q) => q !== this.persona);
      this.fuori.push(this.persona);
      this.pesa();
      this.fase = 'terra';
      const { base } = this.mondo;
      this.salva = Math.abs(p.x - base.x) < CONFIG.piazzale.lunghezza / 2 + 40 && Math.abs(p.z - base.z) < CONFIG.piazzale.larghezza / 2 + 40;
      this.alEvento({ tipo: 'aTerra', salva: this.salva });
      this.faiScendere();
    }
  }

  /** Dopo il passo del mondo e degli elicotteri. */
  dopo(dt: number): void {
    for (const p of this.persone) p.dopo();
    this.corda.dopo(dt);
  }
}
