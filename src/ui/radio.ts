import type { Ascolto } from '../audio/ascolto';
import { suona } from '../audio/motore';
import type { Gioco } from '../core/gioco';
import type { Sessione } from '../core/sessione';
import { LUOGHI } from '../world/luoghi';
import { type IdMeteo } from '../world/meteo';
import { el } from './dom';

export interface Frase {
  chi: 'Torre' | 'Faro';
  testo: string;
}

/** Ciò che chi sta alla radio può sapere dell'elicottero. */
export interface Situazione {
  nome: string;
  /** Metri dall'aeroporto e dal faro. */
  base: number;
  faro: number;
  posato: boolean;
  avvio: boolean;
  distrutto: boolean;
  /** Frazione di carburante rimasta. */
  carburante: number;
  meteo: IdMeteo;
  /** Da dove soffia il vento, in gradi, e m/s. */
  ventoDa: number;
  vento: number;
}

const ROSA = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ovest', 'ovest', 'nord-ovest'] as const;
export const verso = (gradi: number): string => ROSA[Math.round((((gradi % 360) + 360) % 360) / 45) % 8]!;
const TEMPO: Record<IdMeteo, string> = {
  sereno: 'Il cielo si apre, visibilità ottima',
  nuvoloso: 'Si copre, ma si vola bene',
  pioggia: 'Arriva la pioggia: occhio alla visibilità',
  vento: 'Rinforza il vento: raffiche forti',
  nebbia: 'Scende la nebbia: resta alto sulle colline',
  sabbia: 'Tempesta di sabbia sul deserto: stanne fuori se puoi',
};
const PORTATA = { base: 5200, faro: 1500 };

/** Decide chi parla e quando: poche frasi, mai due di fila, ognuna solo quando serve. Senza grafica. */
export class Centralino {
  private pausa = 2;
  private prima: Situazione | null = null;
  private detto = new Set<string>();
  /** È stato lontano dall'aeroporto o dal faro: solo allora ha senso un "bentornato". */
  private via = { base: false, faro: true };

  daCapo(): void {
    this.prima = null;
    this.detto.clear();
    this.pausa = 1.5;
    this.via = { base: false, faro: true };
  }

  passo(dt: number, s: Situazione): Frase | null {
    this.pausa -= dt;
    const p = this.prima;
    if (s.base > 2200) this.via.base = true;
    if (s.faro > 1700) this.via.faro = true;
    if (this.pausa > 0) return null;
    const frase = this.scegli(s, p);
    this.prima = { ...s };
    if (frase) this.pausa = 14;
    return frase;
  }

  private una(chiave: string, frase: Frase): Frase | null {
    if (this.detto.has(chiave)) return null;
    this.detto.add(chiave);
    return frase;
  }

  private scegli(s: Situazione, p: Situazione | null): Frase | null {
    const torre = s.base < PORTATA.base;
    const soffia = s.vento < 1 ? 'vento calmo' : `vento da ${verso(s.ventoDa)}, ${Math.round(s.vento * 1.944)} nodi`;
    if (s.distrutto) return torre && !p?.distrutto ? { chi: 'Torre', testo: 'Ti abbiamo visto cadere: mandiamo i soccorsi' } : null;
    if (p && p.meteo !== s.meteo && torre) return { chi: 'Torre', testo: TEMPO[s.meteo] };
    if (s.avvio && s.base < 700) return this.una('avvio', { chi: 'Torre', testo: `${s.nome}, avviamento approvato, ${soffia}` });
    if (p?.posato && !s.posato && s.base < 700) return this.una('decollo', { chi: 'Torre', testo: 'Decollo approvato. Buon volo' });
    if (s.carburante < 0.15 && torre) return this.una('carburante', { chi: 'Torre', testo: 'Sei a corto di carburante: il piazzale è libero, ti aspettiamo' });
    if (!s.posato && this.via.base && s.base < 1300) {
      this.via.base = false;
      return { chi: 'Torre', testo: `Ti vediamo. Piazzale libero, ${soffia}` };
    }
    if (this.via.faro && s.faro < 1000) {
      this.via.faro = false;
      return { chi: 'Faro', testo: s.vento > 6 ? `Qui faro: ${soffia}. Dietro la torre l’aria balla` : 'Qui faro: piazzola libera, ti vedo bene' };
    }
    if (p && !p.posato && s.posato && s.faro < 60) return this.una('isolotto', { chi: 'Faro', testo: 'A terra. Benvenuto sull’isolotto' });
    if (p && !p.posato && s.posato && s.base < 700 && this.detto.has('decollo')) return this.una('ritorno', { chi: 'Torre', testo: 'Bentornato, sei a terra' });
    return null;
  }
}

/** Radio di bordo: la frase scritta sotto gli avvisi, con il clic e il fruscio di chi parla. */
export class Radio {
  readonly corpo = el('p', 'radio');
  private readonly centralino = new Centralino();
  private resta = 0;
  private parla = 0;
  private attende: Frase | null = null;
  private scade = 0;

  constructor(private readonly ascolto: Ascolto) {
    this.corpo.setAttribute('role', 'status');
    this.corpo.hidden = true;
  }

  zitta(): void {
    this.centralino.daCapo();
    this.attende = null;
    this.chiudi();
  }

  private chiudi(): void {
    this.resta = this.parla = this.ascolto.radio = 0;
    this.corpo.hidden = true;
  }

  dici(f: Frase): void {
    this.attende = f;
    this.scade = 6;
  }

  /** `libero` = non c'è un avviso più importante sullo schermo. */
  passo(dt: number, gioco: Gioco, s: Sessione, libero: boolean): void {
    const { x, z } = s.volo.adesso.posizione;
    const { base, faro } = LUOGHI;
    const l = s.volo.letture;
    const f = this.centralino.passo(dt, {
      nome: s.volo.dati.nome,
      base: Math.hypot(x - base.x, z - base.z),
      faro: Math.hypot(x - faro.x, z - faro.z),
      posato: s.puoCambiare,
      avvio: s.volo.motore.stato === 'avviamento',
      distrutto: s.volo.distrutto,
      carburante: s.volo.carburante / s.volo.carattere.carburante,
      meteo: gioco.meteo.quale,
      ventoDa: (Math.atan2(-l.vento.x, l.vento.z) * 180) / Math.PI,
      vento: Math.hypot(l.vento.x, l.vento.z),
    });
    if (f) this.dici(f);
    if (this.attende) {
      this.scade -= dt;
      if (libero && this.resta <= 0) {
        const { chi, testo } = this.attende;
        this.attende = null;
        this.corpo.replaceChildren(el('b', '', chi), testo);
        this.corpo.hidden = gioco.impostazioni.hud === 'spento';
        this.parla = 0.4 + testo.length * 0.055;
        this.resta = this.parla + 2.4;
        suona('radioApre');
      } else if (this.scade <= 0) this.attende = null;
    }
    if (this.resta <= 0) return;
    this.resta -= dt;
    const parlava = this.parla > 0;
    this.parla -= dt;
    this.ascolto.radio = this.parla > 0 ? 1 : 0;
    if (parlava && this.parla <= 0) suona('radioChiude');
    if (this.resta <= 0) this.chiudi();
  }
}
