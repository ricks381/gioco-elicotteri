import { CONFIG } from '../config';
import type { Gioco } from '../core/gioco';
import type { Incaricato, Sessione } from '../core/sessione';
import type { EventoCarico, StatoOggetto } from '../loads/operazioni';
import type { Evento, Partenza } from '../physics/volo';
import type { IdElicottero } from '../vehicles/dati';
import type { IdMeteo } from '../world/meteo';
import { insegui } from '../physics/numeri';
import { segna } from './archivio';
import { Partita, type EventoMissione, type Lettura, type Obiettivo } from './motore';
import type { Dove, Missione, Vento } from './tipi';
import { vota, type Voto } from './voto';

/** Tutto ciò che serve per ripartire da qui. */
interface Punto {
  partenza: Partenza;
  oggetti: Map<string, StatoOggetto>;
  /** Oggetto appeso, con i metri di corda. */
  appeso: { id: string; metri: number } | null;
  naufraghi: { fuori: Dove[]; dentro: number } | null;
  /** Dove sta il Seahawk da trasportare. */
  altro: Partenza | null;
}

export type EventoIncarico = EventoMissione | { tipo: 'ripresa' } | { tipo: 'radio'; chi: string; testo: string } | { tipo: 'esito'; voto: Voto; primato: { stelle: boolean; tempo: boolean } };

/** Manca qualcosa che si scarica: si resta dove si è, e si può riprovare. */
export class SenzaRete extends Error {}

/** Si guarda come va la missione tante volte al secondo: di più non serve. */
const OGNI = 1 / 30;

/**
 * Una missione dentro il volo: prepara il mondo, legge ciò che succede, tiene il punto di controllo.
 * Gli oggetti, l'ora e il tempo di Volo libero tornano esattamente com'erano quando si chiude.
 */
export class Incarico implements Incaricato {
  partita: Partita;
  obiettivo!: Obiettivo;
  /** Ultima lettura del volo, per chi disegna l'obiettivo. */
  lettura!: Lettura;
  alEvento: (e: EventoIncarico) => void = () => {};
  /** Il voto, appena finita. */
  voto: Voto | null = null;
  private punto: Punto | null = null;
  private attesa = 0;
  private respiro = 0;
  /** In `recupera` l'addetto si prepara da solo, una volta per passo. */
  private preparato = false;
  private daChiudere = false;
  private readonly prima: { ora: number; scorre: number; meteo: IdMeteo; mare: number; oggetti: Map<string, StatoOggetto> };

  private constructor(private readonly gioco: Gioco, private readonly s: Sessione, readonly missione: Missione, private vola: IdElicottero) {
    this.prima = { ora: gioco.oraGiorno, scorre: gioco.scorre, meteo: gioco.meteo.quale, mare: gioco.onde.stato, oggetti: s.operazioni.fotografa() };
    s.operazioni.cortile.sospeso = true;
    s.incarico = this;
    s.obbligata = missione.lezione ? 'assistita' : null;
    this.partita = new Partita(missione);
  }

  /** Prepara la missione e comincia a volare. `elicottero` conta solo dove si può scegliere. */
  static async comincia(gioco: Gioco, missione: Missione, elicottero = missione.elicottero): Promise<Incarico> {
    const s = await gioco.prepara();
    if (missione.naufraghi) {
      await gioco.arruola(s);
      if (!s.operazioni.soccorso) throw new SenzaRete('Non riesco a scaricare le persone da soccorrere: controlla la rete e riprova');
    }
    gioco.incarico?.chiudi();
    const i = new Incarico(gioco, s, missione, missione.scelta ? elicottero : missione.elicottero);
    try {
      await gioco.vola(i.elicottero, i.inizio);
      gioco.incarico = i;
      i.daCapo();
    } catch (e) {
      i.chiudi();
      throw e;
    }
    return i;
  }

  private get inizio(): Partenza & { altezza: number; prua: number } {
    const { x, z, prua, altezza = 0 } = this.missione.parte;
    return { x, z, prua, altezza, acceso: true };
  }

  get elicottero(): IdElicottero {
    return this.vola;
  }

  /** Dall'introduzione, dove si può scegliere: si ricomincia con l'altro elicottero. */
  scegli(id: IdElicottero): void {
    if (id === this.vola || !this.missione.scelta) return;
    this.vola = id;
    this.daCapo();
  }

  /** Tutto dall'inizio, subito. */
  daCapo(): void {
    const { gioco, s, missione: m } = this;
    this.partita = new Partita(m);
    this.voto = null;
    this.punto = null;
    gioco.scorre = m.scorre ?? 0;
    gioco.ora(m.ora);
    gioco.cambiaMeteo(m.meteo, true);
    gioco.lava();
    this.vento = { ...(m.vento ?? { forza: 0, da: CONFIG.vento.da, raffiche: 0 }) };
    this.soffia(0);
    gioco.onde.stato = gioco.imposto!.mare;
    s.destinazione = null;
    s.soffia(gioco.imposto!.vento);
    s.inizia(this.elicottero, this.inizio);
    s.operazioni.disponi(m.oggetti ?? []);
    s.parcheggiaAltro(this.altro, m.trasporta ?? null, !!m.trasporta);
    Object.assign(gioco.costruzioni.persone, { missione: m.persone ?? null, festa: false });
    s.operazioni.soccorso?.prepara(m.naufraghi ? { fuori: m.naufraghi, dentro: 0 } : null);
    this.sistema();
  }

  private get altro(): IdElicottero {
    return this.elicottero === 'seahawk' ? 'ch47' : 'seahawk';
  }

  /** Il vento a cui si sta andando: quando cambia a metà missione rinforza un po' alla volta. */
  private vento: Vento = { forza: 0, da: 0, raffiche: 0 };

  private soffia(dt: number): void {
    const { gioco, vento: v } = this;
    const mare = CONFIG.mare.scelte[this.missione.mare ?? 'calmo'];
    const era = gioco.imposto?.vento;
    if (!era || dt === 0) return void (gioco.imposto = { vento: { vento: v.forza, raffiche: v.raffiche, da: v.da }, mare });
    const s = CONFIG.missioni.cambiaVento;
    era.vento = insegui(era.vento, v.forza, s, dt);
    era.raffiche = insegui(era.raffiche, v.raffiche, s, dt);
    era.da += (((v.da - era.da + 540) % 360) - 180) * (1 - Math.exp(-dt / s));
  }

  /** Dal punto di controllo. Il tempo e gli errori restano, il carico torna intero. */
  riprendi(): void {
    const { s, punto: p } = this;
    if (!p) {
      const { misure } = this.partita;
      this.daCapo();
      // si ricomincia da capo, ma l'incidente e il tempo perso contano
      Object.assign(this.partita.misure, misure);
    } else {
      s.inizia(this.elicottero, p.partenza);
      s.operazioni.rimetti(p.oggetti);
      s.parcheggiaAltro(this.altro, p.altro, !!p.altro);
      s.operazioni.soccorso?.prepara(p.naufraghi);
      if (p.appeso) s.operazioni.appendi(p.appeso.id, p.appeso.metri);
      this.partita.riprendi(p.naufraghi?.dentro ?? 0);
      this.sistema();
    }
    this.alEvento({ tipo: 'ripresa' });
  }

  /** C'è un punto più avanti dell'inizio da cui ripartire? */
  get haPunto(): boolean {
    return this.punto !== null && !this.partita.finita;
  }

  private sistema(): void {
    this.respiro = 0;
    this.preparato = this.daChiudere = false;
    this.gioco.effetti.svuota();
    this.guarda();
  }

  ripresa(): void {
    // un colpo dopo l'arrivo non cancella ciò che si è fatto
    if (this.partita.finita) return this.voto ? undefined : this.esito();
    this.riprendi();
  }

  evento(e: Evento | EventoCarico): void {
    if (e.tipo === 'atterraggio') this.partita.tocco(e.velocita);
    else if (e.tipo === 'incidente') this.partita.incidente();
  }

  passo(dt: number): void {
    this.attesa += dt;
    if (this.attesa < OGNI) return;
    const passato = this.attesa;
    this.attesa = 0;
    this.soffia(passato);
    this.lettura = this.leggi();
    for (const e of this.partita.passo(passato, this.lettura)) this.succede(e);
    this.verricello();
    this.guarda(this.lettura);
    if (this.respiro > 0 && (this.respiro -= passato) <= 0) this.esito();
  }

  private succede(e: EventoMissione): void {
    if (e.tipo === 'punto') this.fissa();
    else if (e.tipo === 'passo') {
      this.preparato = false;
      if (!this.partita.finita) this.cambia();
    } else if (e.tipo === 'perso') this.s.sfuma();
    else {
      this.respiro = CONFIG.missioni.respiro;
      this.gioco.costruzioni.persone.festa = true;
      // chi era a bordo scende, davanti a chi lo aspetta
      if (this.lettura.posato && this.lettura.aBordo) this.s.operazioni.soccorso!.faiScendere();
    }
    this.alEvento(e);
  }

  /** Comincia un passo: può cambiare il tempo, e qualcuno può dire qualcosa. */
  private cambia(): void {
    const { succede } = this.partita.passoAttuale;
    if (!succede) return;
    if (succede.meteo) this.gioco.cambiaMeteo(succede.meteo);
    if (succede.vento) this.vento = succede.vento;
    const { radio } = this.missione;
    if (succede.radio && radio) this.alEvento({ tipo: 'radio', chi: radio.chi, testo: succede.radio });
  }

  private esito(): void {
    this.respiro = 0;
    const { partita, missione: m } = this;
    this.voto = vota(m, partita.misure);
    const primato = segna(m.id, m.lezione ? 3 : this.voto.stelle, partita.misure.tempo);
    this.alEvento({ tipo: 'esito', voto: this.voto, primato });
  }

  /** Punto di controllo: qui, fermi in aria a una quota sicura. */
  private fissa(): void {
    const o = this.s.operazioni;
    const { x, z, prua, altezza, appeso } = this.lettura;
    const metri = o.corda.lunghezza;
    const { altezza: minima, sottoCarico } = CONFIG.missioni.ripartenza;
    const r = o.soccorso;
    this.punto = {
      partenza: { x, z, prua: (prua * 180) / Math.PI, altezza: Math.max(altezza, minima, appeso ? metri + sottoCarico : 0) },
      oggetti: new Map([...o.fotografa()].map(([id, s]) => [id, id === appeso ? { ...s, salute: 1 } : s])),
      appeso: appeso ? { id: appeso, metri } : null,
      altro: this.missione.trasporta ? this.doveAltro() : null,
      naufraghi: this.missione.naufraghi && r ? { fuori: r.fuori.map((p) => ({ x: p.adesso.posizione.x, z: p.adesso.posizione.z })), dentro: r.aBordo } : null,
    };
  }

  private doveAltro(): Partenza {
    const { adesso, letture } = this.s.voli.get(this.altro)!;
    return { x: adesso.posizione.x, z: adesso.posizione.z, prua: (letture.prua * 180) / Math.PI };
  }

  /** L'addetto si prepara da solo quando si arriva vicino a chi va recuperato, e alla fine richiude. */
  private verricello(): void {
    const r = this.s.operazioni.soccorso;
    if (!r || !this.missione.naufraghi) return;
    const l = this.lettura;
    const serve = !this.partita.finita && this.partita.passoAttuale.fa === 'recupera';
    if (serve && !this.preparato && this.s.puoAprire && l.prossima && Math.hypot(l.prossima.x - l.x, l.prossima.z - l.z) < 150) {
      this.preparato = this.daChiudere = true;
      this.s.operazioni.usaVerricello();
    } else if (!serve && this.daChiudere) {
      if (r.vuole) r.smetti();
      if (r.occupato) return;
      this.daChiudere = false;
      this.s.elicottero.impianti.portellone.meta = 0;
    }
  }

  private guarda(l = (this.lettura = this.leggi())): void {
    this.obiettivo = this.partita.obiettivo(l);
    const { dove, raggio, frase } = this.obiettivo;
    this.s.obiettivo = dove && !this.partita.finita ? { ...dove, raggio, nome: frase } : null;
    this.s.telecamere.meta = this.s.obiettivo;
  }

  private leggi(): Lettura {
    const { s } = this;
    const v = s.volo;
    const l = v.letture;
    const o = s.operazioni;
    const c = o.corda;
    const r = o.soccorso;
    const { x, z } = v.adesso.posizione;
    return {
      x,
      z,
      altezza: l.altezza,
      suolo: l.suolo,
      prua: l.prua,
      posato: v.controllo.posato && l.appoggio > 0.5,
      motore: v.motore.stato === 'spegnimento' ? 'spento' : v.motore.stato,
      hovering: v.comandi.hovering,
      distrutto: v.distrutto || s.inRipartenza,
      senzaCarburante: v.carburante <= 0,
      appeso: o.nomeAppeso,
      calato: !c.riposto,
      vicino: c.vicino !== null,
      inclinazione: c.inclinazione,
      oggetto: (id) => {
        const k = o.stato(id);
        if (!k) return null;
        const p = k.posizione;
        const acqua = s.visitatore.mondo.acqua?.(p.x, p.z) ?? null;
        return { x: p.x, z: p.z, altezza: k.altezza, fermo: k.fermo, salute: k.salute, detto: k.detto, affondato: acqua !== null && p.y < acqua - CONFIG.missioni.affonda };
      },
      verricello: { vuole: !!r?.vuole, pronto: !!r?.pronto, persona: r?.fase === 'cavo', sale: o.staSalendo || r?.fase === 'sale' },
      aBordo: r?.aBordo ?? 0,
      prossima: r?.prossima ?? null,
    };
  }

  /** Fine: il mondo torna com'era prima della missione. */
  chiudi(): void {
    const { gioco, s, prima } = this;
    if (s.incarico !== this) return;
    s.incarico = null;
    s.obiettivo = s.obbligata = s.telecamere.meta = null;
    gioco.imposto = null;
    Object.assign(gioco.costruzioni.persone, { missione: null, festa: false });
    gioco.onde.stato = prima.mare;
    s.operazioni.soccorso?.prepara(null);
    s.operazioni.rimetti(prima.oggetti);
    s.operazioni.cortile.sospeso = false;
    if (this.missione.trasporta) s.parcheggiaAltro(this.altro, null, false);
    gioco.scorre = prima.scorre;
    gioco.ora(prima.ora);
    gioco.cambiaMeteo(prima.meteo, true);
    gioco.lava();
  }
}
