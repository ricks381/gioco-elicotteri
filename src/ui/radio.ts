import type { Ascolto } from '../audio/ascolto';
import { suona } from '../audio/motore';
import { CONFIG } from '../config';
import type { Gioco } from '../core/gioco';
import type { Sessione } from '../core/sessione';
import type { Incarico } from '../missioni/incarico';
import { LUOGHI } from '../world/luoghi';
import { type IdMeteo } from '../world/meteo';
import { el } from './dom';

export interface Frase {
  chi: string;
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

/** Ciò che chi ha chiamato vede succedere durante la missione. */
export interface Fatti {
  /** Come sta il carico, da 0 a 1, e come si chiama. `null` se non c'è nulla di appeso. */
  carico: { salute: number; detto: string } | null;
  /** Gradi di cui pende la corda. */
  storta: number;
  incidenti: number;
  /** Il carico è sopra il suo cerchio, a pochi metri da terra. */
  sopra: boolean;
}

/** Chi ha chiesto aiuto parla poco, e risponde a ciò che vede. Senza grafica. */
export class Copione {
  private readonly detto = new Set<string>();
  private pausa = 0;
  private storta = 0;
  private prima: Fatti | null = null;

  constructor(private readonly chi: string) {}

  passo(dt: number, f: Fatti): Frase | null {
    const p = this.prima;
    this.prima = f;
    this.pausa -= dt;
    const c = CONFIG.missioni.radio;
    this.storta = f.carico && f.storta > c.storta ? this.storta + dt : 0;
    if (!p) return null;
    if (f.incidenti > p.incidenti) return this.una('incidente', 'Tutto bene lassù? Riprova con calma, ti aspettiamo');
    if (f.carico && p.carico && p.carico.salute - f.carico.salute > c.colpo) return this.una('colpo', `Piano! ${f.carico.detto[0]!.toUpperCase()}${f.carico.detto.slice(1)} non è di gomma`);
    if (this.storta > c.storta_per) return this.una('storta', 'Dondola parecchio: fermati un attimo e si calma');
    if (f.sopra && !p.sopra) return this.una('sopra', 'Ci sei. Giù piano, così');
    return null;
  }

  private una(chiave: string, testo: string): Frase | null {
    if (this.pausa > 0 || this.detto.has(chiave)) return null;
    this.detto.add(chiave);
    this.pausa = CONFIG.missioni.radio.pausa;
    return { chi: this.chi, testo };
  }
}

/** Radio di bordo: la frase scritta sotto gli avvisi, con il clic e il fruscio di chi parla. */
export class Radio {
  readonly corpo = el('p', 'radio');
  private readonly centralino = new Centralino();
  /** In missione parla solo chi ha chiamato, e nelle lezioni nessuno. */
  private copione: Copione | null = null;
  private incarico: Incarico | null = null;
  private coperta = 0;
  private resta = 0;
  private parla = 0;
  private attende: Frase | null = null;
  private scade = 0;

  constructor(private readonly ascolto: Ascolto) {
    this.corpo.setAttribute('role', 'status');
    this.corpo.hidden = true;
  }

  /** Da capo: in missione comincia chi ha chiamato. */
  daCapo(i: Incarico | null = null): void {
    this.zitta();
    this.incarico = i;
    const r = i?.missione.radio;
    this.copione = r ? new Copione(r.chi) : null;
    if (r) this.dici({ chi: r.chi, testo: r.inizio });
  }

  zitta(): void {
    this.centralino.daCapo();
    this.copione = this.incarico = null;
    this.attende = null;
    this.chiudi();
  }

  private chiudi(): void {
    this.resta = this.parla = this.coperta = this.ascolto.radio = 0;
  }

  dici(f: Frase): void {
    this.attende = f;
    this.scade = 6;
  }

  /** C'è una frase da leggere. */
  get parlante(): boolean {
    return this.resta > 0;
  }

  private ascolta(dt: number, i: Incarico): Frase | null {
    const { lettura: l, obiettivo: o, partita } = i;
    if (!l || partita.finita) return null;
    const k = l.appeso ? l.oggetto(l.appeso) : null;
    const sopra = !!k && partita.passoAttuale.fa === 'consegna' && !!o.dove && k.altezza < CONFIG.missioni.radio.sopra && Math.hypot(o.dove.x - k.x, o.dove.z - k.z) < o.raggio;
    return this.copione?.passo(dt, { carico: k && { salute: k.salute, detto: k.detto ?? 'il carico' }, storta: l.inclinazione, incidenti: partita.misure.incidenti, sopra }) ?? null;
  }

  /** `libero` = non c'è una scritta più importante: solo allora comincia, e solo allora il tempo della frase passa. */
  passo(dt: number, gioco: Gioco, s: Sessione, libero: boolean): void {
    const { x, z } = s.volo.adesso.posizione;
    const { base, faro } = LUOGHI;
    const l = s.volo.letture;
    const f = this.incarico ? this.ascolta(dt, this.incarico) : this.centralino.passo(dt, {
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
        this.parla = 0.4 + testo.length * 0.055;
        this.resta = this.parla + 2.4;
        suona('radioApre');
      } else if (this.scade <= 0) this.attende = null;
    }
    if (this.resta <= 0) return;
    if (!libero) {
      this.ascolto.radio = 0;
      if ((this.coperta += dt) > CONFIG.scritte.attesa) this.chiudi();
      return;
    }
    this.coperta = 0;
    this.resta -= dt;
    const parlava = this.parla > 0;
    this.parla -= dt;
    this.ascolto.radio = this.parla > 0 ? 1 : 0;
    if (parlava && this.parla <= 0) suona('radioChiude');
    if (this.resta <= 0) this.chiudi();
  }
}
