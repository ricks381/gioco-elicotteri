import { CONFIG } from '../config';
import type { Dove, Missione, Passo } from './tipi';

const C = CONFIG.missioni;

/** Un oggetto della mappa come lo vede il motore. */
export interface StatoOggetto extends Dove {
  /** Metri dal suolo, quando è appeso. */
  altezza: number;
  fermo: boolean;
  /** 1 = intatto, 0 = distrutto. */
  salute: number;
  affondato: boolean;
  /** Come si chiama, con l'articolo: "la cassa". */
  detto?: string;
}

/** Tutto ciò che il motore deve sapere del volo, un passo alla volta. */
export interface Lettura extends Dove {
  /** Metri delle ruote dal suolo, velocità sul terreno in m/s, prua in radianti. */
  altezza: number;
  suolo: number;
  prua: number;
  posato: boolean;
  motore: 'spento' | 'avviamento' | 'acceso';
  hovering: boolean;
  distrutto: boolean;
  senzaCarburante: boolean;
  /** Oggetto appeso al gancio. */
  appeso: string | null;
  /** Gancio (o cavo del verricello) fuori, e con qualcosa a portata. */
  calato: boolean;
  vicino: boolean;
  /** Gradi di cui la corda è inclinata. */
  inclinazione: number;
  oggetto: (id: string) => StatoOggetto | null;
  verricello: { vuole: boolean; pronto: boolean; persona: boolean; sale: boolean };
  /** Persone a bordo, e la prossima ancora fuori. */
  aBordo: number;
  prossima: Dove | null;
}

/** L'obiettivo di adesso, da leggere e da disegnare. */
export interface Obiettivo {
  frase: string;
  aiuto: string;
  /** Dove andare. Null = va bene ovunque. */
  dove: Dove | null;
  raggio: number;
  /** Quanto manca, da 0 a 1; null = niente da misurare. */
  quanto: number | null;
  /** "2 di 3". */
  conto: string;
}

export type EventoMissione = { tipo: 'passo' } | { tipo: 'punto' } | { tipo: 'perso'; perche: string } | { tipo: 'finita' };

/** Ciò che si misura per il voto. */
export interface Misure {
  tempo: number;
  /** Per ogni cosa fatta di precisione: metri (o gradi) di errore, e quanto è grave da 0 a 1. */
  errori: { cosa: 'atterraggio' | 'consegna' | 'fermo' | 'cavo'; scarto: number; grave: number }[];
  /** Contatto più forte con il suolo, in m/s. */
  colpo: number;
  /** Danni del carico, da 0 a 1. */
  danni: number;
  incidenti: number;
}

const lontano = (a: Dove, b: Dove) => Math.hypot(a.x - b.x, a.z - b.z);
/** Scarto tra due direzioni, in gradi da 0 a 180. */
function scartoPrua(l: Lettura, d: Dove): number {
  const s = Math.atan2(d.x - l.x, l.z - d.z) - l.prua;
  return Math.abs((Math.atan2(Math.sin(s), Math.cos(s)) * 180) / Math.PI);
}
/** Le persone da recuperare sono quelle della missione. */
const quanti = (m: Missione) => m.naufraghi?.length ?? 0;

/** Da che parte e a che distanza, detto a voce da chi sente arrivare il rotore. */
export function aVoce(l: Dove & { prua: number }, d: Dove): string {
  const giro = Math.atan2(d.x - l.x, l.z - d.z) - l.prua;
  const gradi = (Math.atan2(Math.sin(giro), Math.cos(giro)) * 180) / Math.PI;
  const [a, lato] = [Math.abs(gradi), gradi > 0 ? 'destra' : 'sinistra'];
  const dove = a < 18 ? 'davanti a te' : a < 65 ? `davanti, un po’ a ${lato}` : a < 120 ? `alla tua ${lato}` : `dietro di te, a ${lato}`;
  const m = lontano(l, d);
  return `“Siamo ${dove}, ${m < 100 ? 'vicinissimi: guarda in basso' : `a circa ${Math.round(m / 100) * 100} metri`}”`;
}

const SEGUI = 'Segui la freccia: {inclina|spingi avanti la leva destra|spingi avanti @}';
const FRENA = 'Rallenta: {inclina|tira indietro la leva destra|tira indietro @}';

/** Una missione in corso: sa a che passo si è, cosa manca e com'è andata finora. Senza grafica e senza fisica. */
export class Partita {
  indice = 0;
  finita = false;
  readonly misure: Misure = { tempo: 0, errori: [], colpo: 0, danni: 0, incidenti: 0 };
  /** Qualcosa è andato storto: si aspetta la ripartenza dal punto di controllo. */
  sospesa = false;
  /** Secondi di fila in cui il passo è riuscito. */
  private tenuto = 0;
  private scarti = 0;
  private presi = 0;
  private storto = 0;

  constructor(readonly missione: Missione) {}

  get passoAttuale(): Passo {
    return this.missione.passi[Math.min(this.indice, this.missione.passi.length - 1)]!;
  }

  /** L'oggetto che si sta portando: agganciato in un passo già fatto e non ancora consegnato. */
  private get portando(): string | null {
    const { passi } = this.missione;
    const consegna = passi.findIndex((p, i) => i >= this.indice && p.fa === 'consegna');
    if (consegna < 0) return null;
    const { cosa } = passi[consegna]!;
    return passi.some((p, i) => i < this.indice && p.fa === 'aggancia' && p.cosa === cosa) ? cosa! : null;
  }

  /** Riparte dal punto di controllo: il tempo e gli errori restano. `aBordo` = persone già salvate. */
  riprendi(aBordo = 0): void {
    this.sospesa = false;
    this.tenuto = this.scarti = this.storto = 0;
    this.presi = aBordo;
  }

  incidente(): void {
    if (this.finita || this.sospesa) return;
    this.sospesa = true;
    this.misure.incidenti++;
  }

  /** Un contatto col suolo, dell'elicottero. */
  tocco(velocita: number): void {
    if (!this.finita && !this.sospesa) this.misure.colpo = Math.max(this.misure.colpo, velocita);
  }

  passo(dt: number, l: Lettura): EventoMissione[] {
    if (this.finita) return [];
    this.misure.tempo += dt;
    if (this.sospesa || l.distrutto) return [];
    const p = this.passoAttuale;
    const perche = this.persa(l, p);
    if (perche) {
      this.incidente();
      return [{ tipo: 'perso', perche }];
    }
    const cosa = this.portando;
    const suo = cosa ? l.oggetto(cosa) : null;
    if (suo) this.misure.danni = Math.max(this.misure.danni, 1 - suo.salute);
    if (l.verricello.persona) this.storto = Math.max(this.storto, l.inclinazione);
    if (p.fa === 'recupera' && l.aBordo > this.presi) {
      this.presi = l.aBordo;
      this.misure.errori.push({ cosa: 'cavo', scarto: this.storto, grave: Math.min(1, this.storto / C.cavoStorto) });
      this.storto = 0;
      if (this.presi < quanti(this.missione)) return [{ tipo: 'punto' }];
    }
    if (!this.riesce(l, p)) {
      // un attimo fuori non fa perdere tutto
      this.tenuto = Math.max(0, this.tenuto - dt * 0.5);
      return [];
    }
    this.tenuto += dt;
    if (p.fa === 'fermo' && p.dove) this.scarti += lontano(l, p.dove) * dt;
    if (this.tenuto < this.serve(p)) return [];
    this.annota(l, p);
    this.tenuto = this.scarti = 0;
    this.indice++;
    if (this.indice < this.missione.passi.length) return [{ tipo: 'passo' }, { tipo: 'punto' }];
    this.finita = true;
    return [{ tipo: 'passo' }, { tipo: 'finita' }];
  }

  /** Non si può più andare avanti da qui? */
  private persa(l: Lettura, p: Passo): string | null {
    const cosa = this.portando ?? (p.fa === 'aggancia' ? p.cosa! : null);
    const o = cosa ? l.oggetto(cosa) : null;
    if (o && o.salute <= 0) return 'Il carico si è rotto';
    if (o?.affondato) return 'Il carico è affondato';
    return l.senzaCarburante && l.posato ? 'Carburante finito' : null;
  }

  /** Secondi in cui la condizione deve durare. */
  private serve(p: Passo): number {
    return p.fa === 'fermo' ? (p.secondi ?? C.secondi) : p.fa === 'gira' ? 0.8 : p.fa === 'atterra' ? 0.7 : p.fa === 'consegna' ? 0.4 : 0;
  }

  raggio(p: Passo): number {
    return p.raggio ?? C.raggio;
  }

  private riesce(l: Lettura, p: Passo): boolean {
    const dentro = !p.dove || lontano(l, p.dove) <= this.raggio(p);
    const porta = this.portando;
    const o = p.cosa ? l.oggetto(p.cosa) : null;
    switch (p.fa) {
      case 'sali':
        return l.altezza >= (p.altezza ?? 10);
      case 'raggiungi':
        return dentro && l.altezza <= (p.altezza ?? Infinity) && (!porta || l.appeso === porta);
      case 'cerca':
        return !!o && lontano(l, o) <= this.raggio(p) && l.altezza <= (p.altezza ?? Infinity);
      case 'hovering':
        return l.hovering;
      case 'fermo':
        return dentro && l.altezza > 1.5 && l.altezza <= (p.altezza ?? C.altezza) && l.suolo < C.fermo && (!porta || l.appeso === porta);
      case 'gira':
        return !p.dove || (l.altezza > 1 && scartoPrua(l, p.dove) < C.prua);
      case 'aggancia':
        return l.appeso === p.cosa;
      case 'consegna':
        return !!o && l.appeso !== p.cosa && o.fermo && lontano(o, p.dove!) <= this.raggio(p);
      case 'recupera':
        return l.aBordo >= quanti(this.missione);
      case 'atterra':
        return dentro && l.posato && l.suolo < 0.5;
    }
  }

  private annota(l: Lettura, p: Passo): void {
    if (!p.dove || this.missione.lezione) return;
    const segna = (cosa: 'atterraggio' | 'consegna' | 'fermo', scarto: number) => this.misure.errori.push({ cosa, scarto, grave: scarto / this.raggio(p) });
    if (p.fa === 'atterra') segna('atterraggio', lontano(l, p.dove));
    else if (p.fa === 'consegna') segna('consegna', lontano(l.oggetto(p.cosa!)!, p.dove));
    else if (p.fa === 'fermo') segna('fermo', this.scarti / this.serve(p));
  }

  /** Che cosa c'è da fare adesso. Se il carico è caduto, prima si riprende. */
  obiettivo(l: Lettura): Obiettivo {
    const p = this.passoAttuale;
    const base: Obiettivo = { frase: p.frase, aiuto: '', dove: p.dove ?? null, raggio: this.raggio(p), quanto: null, conto: '' };
    if (this.finita) return { ...base, frase: 'Fatto', dove: null };
    if (l.posato && l.motore !== 'acceso' && p.fa !== 'atterra') return { ...base, aiuto: l.motore === 'avviamento' ? 'I motori si avviano: un momento' : '{motore|Accendi i motori dal pannello in alto|Accendi i motori: @}' };
    const porta = this.portando;
    const o = porta ? l.oggetto(porta) : null;
    if (o && l.appeso !== porta && !(p.fa === 'consegna' && lontano(o, p.dove!) <= this.raggio(p) * 0.98)) {
      const fuori = p.fa === 'consegna' && lontano(o, p.dove!) < this.raggio(p) * 3;
      return { ...base, frase: l.appeso ? 'Il carico è un altro: posa questo' : fuori ? 'È fuori dal cerchio: riprendilo' : 'Il carico è caduto: riprendilo', aiuto: this.perAgganciare(l, o), dove: { x: o.x, z: o.z }, raggio: C.raggioOggetto };
    }
    return this.dettagli(l, p, base);
  }

  private perAgganciare(l: Lettura, o: StatoOggetto): string {
    const m = lontano(l, o);
    const cosa = o.detto ?? 'il carico';
    // agganciata la cosa sbagliata: finché resta sul gancio non se ne prende un'altra
    if (l.appeso) return 'Non è questo che serve: posalo e {gancio|tocca Sgancia|sgancia con @}';
    if (m > 40) return SEGUI;
    if (l.vicino) return '{gancio|Tocca Aggancia|@ aggancia}';
    if (l.calato) return m > 4 ? `Porta il gancio sopra ${cosa}, piano{hovering|: con Hovering è più facile|: con l’hovering (@) è più facile}` : `Scendi piano finché il gancio tocca ${cosa}`;
    return m > 9 ? `Vai sopra ${cosa} e fermati` : 'Tieniti sopra e {gancio|tocca Cala gancio|cala il gancio con @}';
  }

  private dettagli(l: Lettura, p: Passo, base: Obiettivo): Obiettivo {
    const d = p.dove ? lontano(l, p.dove) : 0;
    const r = this.raggio(p);
    const veloce = p.dove !== undefined && d < l.suolo * C.frenata && l.suolo > 6;
    const tiene = Math.min(1, this.tenuto / this.serve(p));
    switch (p.fa) {
      case 'sali':
        return { ...base, aiuto: p.aiuto ?? '{sali|Spingi in su la leva sinistra|Tieni premuto @}', quanto: Math.max(0, Math.min(1, l.altezza / (p.altezza ?? 10))) };
      case 'raggiungi':
        return { ...base, aiuto: veloce && d < r * 4 ? FRENA : l.posato ? '{sali|Spingi in su la leva sinistra per decollare|Tieni premuto @ per decollare}' : (p.aiuto ?? SEGUI) };
      case 'cerca': {
        // niente freccia: si va a orecchio, con chi parla alla radio
        const o = l.oggetto(p.cosa!);
        const alto = l.altezza > (p.altezza ?? Infinity) && !!o && lontano(l, o) < this.raggio(p) * 1.5;
        return { ...base, aiuto: alto ? 'Sono qui sotto. Scendi: {scendi|abbassa la leva sinistra|tieni premuto @}' : o ? aVoce(l, o) : '', dove: null };
      }
      case 'hovering':
        return { ...base, aiuto: p.aiuto ?? '{hovering|Tocca il pulsante Hovering}' };
      case 'fermo': {
        const alto = l.altezza > (p.altezza ?? C.altezza);
        const aiuto = d > r ? (veloce ? FRENA : (p.aiuto ?? SEGUI)) : alto ? 'Scendi: {scendi|abbassa la leva sinistra|tieni premuto @}' : l.suolo >= C.fermo ? 'Lascia i comandi: si ferma da solo' : p.dove ? 'Così, resta fermo' : (p.aiuto ?? 'Così, resta fermo');
        return { ...base, aiuto, quanto: tiene };
      }
      case 'gira':
        return { ...base, aiuto: p.aiuto ?? '{ruotaDestra|Muovi di lato la leva sinistra|Tieni @ruotaSinistra o @ruotaDestra}', quanto: p.dove ? 1 - scartoPrua(l, p.dove) / 180 : null };
      case 'aggancia': {
        const o = l.oggetto(p.cosa!);
        return { ...base, frase: l.appeso ? 'Hai agganciato un’altra cosa' : p.frase, aiuto: !o ? '' : l.appeso ? this.perAgganciare(l, o) : (p.aiuto ?? this.perAgganciare(l, o)), dove: o && { x: o.x, z: o.z }, raggio: C.raggioOggetto };
      }
      case 'consegna': {
        const o = l.oggetto(p.cosa!) ?? { ...l, altezza: 0, fermo: false, salute: 1, affondato: false };
        const m = lontano(o, p.dove!);
        const aiuto = l.appeso !== p.cosa ? 'Perfetto, si sta posando' : m > r ? (o.altezza < 1.5 ? 'Sali piano: la corda si tende, poi si stacca da terra' : m < r * 3 ? 'Ci sei quasi: vai piano' : 'Segui la freccia, senza strappi') : o.altezza > 0.25 ? 'Sei sul cerchio: scendi piano fino a terra' : 'È a terra: {gancio|tocca Sgancia|sgancia con @}';
        return { ...base, aiuto: p.aiuto ?? aiuto };
      }
      case 'recupera': {
        const n = quanti(this.missione);
        const v = l.verricello;
        const q = l.prossima;
        const m = q ? lontano(l, q) : 0;
        const aiuto = v.sale
          ? 'Resta fermo: sale da sola'
          : v.persona
            ? '{gancio|Tocca Porta a bordo|@ la porta a bordo}, poi resta fermo'
            : !v.vuole
              ? '{verricello|Apri il pannello in alto e tocca Usa il verricello|@ prepara il verricello}'
              : m > 40
                ? SEGUI
                : l.vicino
                  ? '{gancio|Tocca Aggancia|@ aggancia}'
                  : !v.pronto
                    ? 'L’addetto si prepara: intanto avvicinati piano'
                    : l.calato
                      ? 'Porta il cavo accanto alla persona, piano'
                      : m > 6
                        ? 'Vai sopra la persona, a una decina di metri'
                        : 'Tieniti sopra e {gancio|tocca Cala cavo|cala il cavo con @}';
        return { ...base, aiuto: p.aiuto ?? aiuto, dove: v.persona ? null : q, raggio: C.raggioPersona, conto: `${l.aBordo} di ${n}` };
      }
      case 'atterra': {
        const aiuto = l.posato && d > r ? 'Sei fuori dal cerchio: rialzati e spostati' : d > r * 5 ? (veloce ? FRENA : SEGUI) : d > r * 0.8 ? 'Portati al centro del cerchio, piano' : l.suolo > 3 ? FRENA : 'Scendi piano: {scendi|abbassa la leva sinistra|tieni premuto @}';
        return { ...base, aiuto: p.aiuto ?? aiuto };
      }
    }
  }
}
