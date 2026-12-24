import { Vector3 } from 'three/webgpu';
import { CONFIG } from '../config';
import { Corda } from '../physics/corda';
import type { MondoFisico } from '../physics/mondo';
import { avvicina } from '../physics/numeri';
import { Persona } from '../physics/persona';
import type { Volo } from '../physics/volo';
import type { Impianti } from '../vehicles/impianti';

/** Dov'è la persona: in piedi a terra, appesa al cavo, mentre entra, seduta a bordo, mentre esce. */
export type Fase = 'terra' | 'cavo' | 'sale' | 'bordo' | 'scende';
export type EventoSoccorso = { tipo: 'pronto' } | { tipo: 'aBordo' } | { tipo: 'aTerra'; salva: boolean };

/** Tappe dell'addetto: seduto dietro, accanto alla porta per accogliere, davanti alla soglia, seduto sulla soglia con le gambe fuori. */
export const TAPPE = { sedile: 0, accoglie: 1, davanti: 2, soglia: 3 } as const;
/** Punto accanto al portellone dove si mette piede a terra, rispetto all'elicottero. */
const FUORI = new Vector3(1.8, 0, -0.33);

/** Verricello del Seahawk: chi fa cosa e quando. Senza grafica. */
export class Soccorso {
  readonly corda: Corda;
  readonly persona: Persona;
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
    this.persona = new Persona(mondo);
    this.alSuoPosto();
  }

  /** Dove aspetta la persona da soccorrere. */
  private get posto(): { x: number; z: number; prua: number } {
    const [x, z, prua] = CONFIG.soccorso.posto;
    return { x: this.mondo.base.x + x, z: this.mondo.base.z + z, prua };
  }

  private alSuoPosto(): void {
    const { x, z, prua } = this.posto;
    this.persona.sospendi(null);
    this.persona.metti(x, z, (prua * Math.PI) / 180);
    this.volo.passeggeri = 0;
    this.fase = 'terra';
    this.t = 0;
    this.salva = false;
  }

  /** Tutto da capo: cavo dentro, addetto seduto, persona dove aspettava. */
  azzera(): void {
    this.ritira();
    this.addetto = this.addettoPrima = 0;
    if (this.fase !== 'terra' || this.spostata) this.alSuoPosto();
  }

  /** Cavo dentro e comandi al gancio. Chi era appeso resta a terra lì sotto; chi sta salendo o è a bordo resta a bordo. */
  ritira(): void {
    if (this.fase === 'cavo') {
      const { x, z } = this.persona.adesso.posizione;
      this.corda.raccogli();
      this.fase = 'terra';
      this.persona.metti(x, z, this.persona.giro, this.persona.adesso.posizione.y + 1);
    } else this.corda.raccogli();
    this.corda.comando = 0;
    this.vuole = this.attivo = this.avvisato = false;
  }

  /** Dove si vede la persona sulla mappa: a terra o appesa. A bordo non serve. */
  get dovePersona(): { x: number; z: number } | null {
    return this.fase === 'terra' || this.fase === 'cavo' ? this.persona.adesso.posizione : null;
  }

  /** Non è più dove aspettava? */
  get spostata(): boolean {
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

  /** A terra, accanto al portellone. */
  faiScendere(): void {
    if (this.fase !== 'bordo') return;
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
    this.fase = 'terra';
  }

  /** Dove andrebbe l'addetto adesso. */
  private get meta(): number {
    if (this.fase === 'sale' || this.fase === 'scende' || (this.fase === 'cavo' && this.corda.lunghezza < CONFIG.soccorso.lascia)) return TAPPE.accoglie;
    if (this.attivo && (this.vuole || !this.corda.riposto)) return this.aperto ? TAPPE.soglia : TAPPE.accoglie;
    return TAPPE.sedile;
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
    c.passo(dt);
    if (c.carico && this.fase === 'terra') this.fase = 'cavo';
    // quasi arrivata: l'addetto la gira con la schiena alla cabina
    const vicina = this.fase === 'cavo' && c.lunghezza < CONFIG.soccorso.siGira;
    this.persona.passo(dt, vicina ? this.volo.letture.prua + Math.PI / 2 : null);
    this.addettoPrima = this.addetto;
    this.addetto = avvicina(this.addetto, this.meta, dt / CONFIG.soccorso.passo);
    this.sposta(dt);
  }

  private sposta(dt: number): void {
    const c = this.corda;
    if (this.fase === 'cavo' && c.lunghezza <= c.minima + 0.02 && this.aperto && Math.abs(this.addetto - TAPPE.accoglie) < 0.02) {
      c.raccogli();
      this.persona.togli();
      this.volo.passeggeri = this.persona.massa;
      this.fase = 'sale';
      this.t = 0;
    } else if (this.fase === 'sale') {
      this.t = Math.min(1, this.t + dt / CONFIG.soccorso.aBordo);
      if (this.t < 1) return;
      this.fase = 'bordo';
      this.alEvento({ tipo: 'aBordo' });
    } else if (this.fase === 'scende' && this.aperto && this.addetto >= TAPPE.accoglie - 0.02) {
      this.t = Math.min(1, this.t + dt / CONFIG.soccorso.aBordo);
      if (this.t < 1) return;
      const { posizione, rotazione } = this.volo.adesso;
      const p = FUORI.clone().applyQuaternion(rotazione).add(posizione);
      this.persona.metti(p.x, p.z, this.volo.letture.prua + Math.PI / 2, p.y + 0.5);
      this.volo.passeggeri = 0;
      this.fase = 'terra';
      const { base } = this.mondo;
      this.salva = Math.abs(p.x - base.x) < CONFIG.piazzale.lunghezza / 2 + 40 && Math.abs(p.z - base.z) < CONFIG.piazzale.larghezza / 2 + 40;
      this.alEvento({ tipo: 'aTerra', salva: this.salva });
    }
  }

  /** Dopo il passo del mondo e degli elicotteri. */
  dopo(dt: number): void {
    this.persona.dopo();
    this.corda.dopo(dt);
  }
}
