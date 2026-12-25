import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { type Corpo, STRATI, strato } from '../fx/ombre';
import { Carico, SOPRA, type Agganciabile, type PosaCarico } from '../physics/carico';
import { Corda } from '../physics/corda';
import type { MondoFisico } from '../physics/mondo';
import type { Volo } from '../physics/volo';
import type { IdElicottero, Punto } from '../vehicles/dati';
import type { Elicottero } from '../vehicles/elicottero';
import { Trasporto } from '../physics/trasporto';
import { Attrezzo } from './attrezzo';
import { Cinghie, type DatiImbraco } from './cinghie';
import type { Cortile, Pezzo } from './cortile';
import { DETTI, type IdCarico } from './dati';
import { vistoDa, type Imbraco } from './imbraco';
import type { Posto } from './posti';
import { Soccorso, type EventoSoccorso } from './soccorso';
import { Squadra } from './squadra';

export type EventoCarico = { tipo: 'aggancio'; chi: Agganciabile } | { tipo: 'sgancio'; chi: Agganciabile } | { tipo: 'botta'; chi: Agganciabile; velocita: number; salute: number } | { tipo: 'tesa' };

/** Dove sta un oggetto e quanto è intatto. */
export interface StatoOggetto {
  posto: Posto;
  salute: number;
}

/** Come sta adesso qualcosa che si può sollevare, per chi segue una missione. */
export interface StatoCarico {
  posizione: THREE.Vector3;
  /** Metri dal suolo, se è appeso. */
  altezza: number;
  fermo: boolean;
  salute: number;
  detto: string;
}

interface Oggetto {
  pezzo: Pezzo;
  carico: Carico;
}

/** Tutto ciò che riguarda corda, gancio e oggetti durante un volo: unisce la fisica a ciò che si vede. */
export class Operazioni {
  readonly gruppo = new THREE.Group();
  readonly oggetti: readonly Oggetto[];
  alEvento: (e: EventoCarico) => void = () => {};
  private readonly attrezzi: ReadonlyMap<IdElicottero, Attrezzo>;
  private attivo: IdElicottero = 'seahawk';
  /** Lunghezza a cui la corda si ferma da sola quando il gancio si cala con un tocco. */
  private calaFino: number | null = null;
  private lenta = 0;
  private daPosare = false;
  private segnalato: { segnala(si: boolean): void } | null = null;
  /** Contorni degli elicotteri, che non sono oggetti del piazzale. */
  readonly sagome = new Map<Agganciabile, { segnala(si: boolean): void }>();
  /** I due elicotteri visti come carichi: il Chinook può portare via il Seahawk ripiegato. */
  readonly trasporti: ReadonlyMap<IdElicottero, Trasporto>;
  private readonly cinghie: Cinghie<DatiImbraco>;
  /** Verricello con le sue persone: c'è appena il loro modello è scaricato. */
  soccorso: Soccorso | null = null;
  squadra: Squadra | null = null;
  /** La persona sale a bordo da sola, con un tocco solo. */
  private portaSu = false;
  alSoccorso: (e: EventoSoccorso) => void = () => {};

  constructor(private readonly mondo: MondoFisico, private readonly voli: ReadonlyMap<IdElicottero, Volo>, readonly cortile: Cortile) {
    this.oggetti = cortile.pezzi.map((pezzo) => {
      const carico = new Carico(mondo, pezzo.id, pezzo.dati);
      carico.anello = pezzo.imbraco.anello;
      this.posa(pezzo, carico);
      return { pezzo, carico };
    });
    this.attrezzi = new Map([...voli].map(([id, v]) => [id, new Attrezzo(new Corda(mondo, v, 'gancio'), cortile.modelli)]));
    for (const a of this.attrezzi.values()) {
      this.gruppo.add(a.gruppo);
      strato(a.gruppo, STRATI.elicottero);
    }
    const seahawk = voli.get('seahawk')!;
    const { punti, apice } = CONFIG.trasporto;
    // la testa del rotore è una scatola in più, su cui le cinghie si appoggiano
    const scafo = [...seahawk.dati.volo.scafo.filter((s) => !s.coda), { centro: [0, 1.6, -0.05] as const, mezzi: [0.36, 0.42, 0.36] as const }].map((s) => ({ centro: [...s.centro] as Punto, mezzi: [...s.mezzi] as Punto }));
    this.cinghie = new Cinghie({ massa: seahawk.dati.reale.pesoVuoto, scafo, imbraco: 'cinghie', punti, apice }, { posizione: new THREE.Vector3(), rotazione: new THREE.Quaternion() });
    this.trasporti = new Map([...voli].map(([id, v]) => [id, new Trasporto(mondo, v, apice, id === 'seahawk' ? this.cinghie.imbraco.anello.clone() : new THREE.Vector3(0, 2.6, 0))]));
  }

  /** Il Seahawk, mentre pende dal Chinook o si sta ancora posando. */
  private get trasportato(): Trasporto | null {
    const t = this.trasporti.get('seahawk')!;
    return t.volo.trasportato ? t : null;
  }

  /** `appoggia` = si mette su ciò che c'è davvero lì sotto (molo, strada o prato), come al posto di partenza. */
  private posa(p: Pezzo, c: Carico, appoggia = false): void {
    const { posizione, rotazione } = p.posto;
    const inizio = appoggia || p.posto === p.inizio;
    c.metti(posizione, inizio ? undefined : posizione.y, rotazione);
    // e lì si disegna da subito, senza doversi assestare quando comincia il volo
    if (inizio) {
      posizione.y = c.adesso.posizione.y - SOPRA;
      this.cortile.posato(p);
    }
  }

  /** Aggiunge verricello, addetto e persona da soccorrere. */
  arruola(scena: THREE.Object3D, seahawk: Elicottero): void {
    this.soccorso = new Soccorso(this.mondo, this.voli.get('seahawk')!, seahawk.impianti);
    this.soccorso.alEvento = (e) => this.alSoccorso(e);
    this.squadra = new Squadra(scena, seahawk, this.soccorso, this.cortile.modelli);
    this.gruppo.add(this.squadra.gruppo);
  }

  /** I comandi della corda muovono il cavo del verricello? */
  get alVerricello(): boolean {
    return this.attivo === 'seahawk' && this.soccorso?.attivo === true;
  }

  /** Attrezzo che il pilota sta usando: gancio dei carichi o verricello. */
  get attrezzo(): Attrezzo {
    return this.alVerricello ? this.squadra!.attrezzo : this.attrezzi.get(this.attivo)!;
  }

  get corda(): Corda {
    return this.attrezzo.corda;
  }

  /** Oggetto agganciato, se è uno di quelli del piazzale. */
  private get appeso(): Oggetto | null {
    const k = this.corda.carico;
    return (k && this.oggetti.find((o) => o.carico === k)) || null;
  }

  /** Il nome di ciò che pende dal gancio: un oggetto della mappa, o l'altro elicottero. */
  get nomeAppeso(): string | null {
    const k = this.corda.carico;
    if (!k) return null;
    return this.appeso?.pezzo.id ?? [...this.trasporti].find(([, t]) => t === k)?.[0] ?? null;
  }

  stato(id: string): StatoCarico | null {
    const o = this.oggetti.find((k) => k.pezzo.id === id);
    if (o) return { posizione: o.carico.adesso.posizione, altezza: o.carico.corda ? o.carico.altezza : 0, fermo: o.carico.fermo, salute: o.carico.salute, detto: DETTI[o.pezzo.cosa] };
    const t = this.trasporti.get(id as IdElicottero);
    if (!t) return null;
    const { volo } = t;
    return { posizione: volo.adesso.posizione, altezza: t.corda ? t.altezza : 0, fermo: !volo.trasportato, salute: volo.distrutto ? 0 : volo.motore.salute, detto: `il ${volo.dati.nome}` };
  }

  /** Ritira tutto e prepara la corda di questo elicottero. Il carico appeso resta dove cade. */
  attiva(id: IdElicottero): void {
    for (const a of this.attrezzi.values()) {
      a.corda.comando = 0;
      if (a.corda.carico) a.corda.sgancia(a.punta);
      a.corda.raccogli();
    }
    this.soccorso?.ritira();
    this.calaFino = null;
    this.portaSu = false;
    this.attivo = id;
  }

  /** Nuovo volo: anche chi era a bordo torna dove aspettava. */
  daCapo(id: IdElicottero): void {
    this.attiva(id);
    this.soccorso?.azzera();
  }

  /** Il pilota tiene premuto: 1 = cala, -1 = recupera, 0 = fermo. */
  muovi(comando: number): void {
    if (comando !== 0) {
      this.calaFino = null;
      this.portaSu = false;
    }
    this.corda.comando = this.calaFino !== null ? 1 : this.portaSu ? -1 : comando;
  }

  usaVerricello(): void {
    this.calaFino = null;
    this.portaSu = false;
    this.soccorso?.usa();
  }

  /** Recupera il cavo fino a portare a bordo la persona. */
  portaABordo(si = true): void {
    this.portaSu = si;
  }

  get staSalendo(): boolean {
    return this.portaSu && this.soccorso?.fase === 'cavo';
  }

  /** Cala il gancio da solo: due metri più del suolo che c'è sotto, al massimo quanto serve per lavorare comodi. */
  calaDaSolo(): void {
    const c = this.corda;
    const p = c.alto;
    this.calaFino = Math.min(c.massima, c.tipo === 'verricello' ? c.massima : CONFIG.corda.calaDaSola, Math.max(5, p.y - this.mondo.sotto(p.x, p.y, p.z, c.volo.corpo).quota - 1));
  }

  /** Aggancia l'oggetto a portata. Falso se la corda non ci arriva. */
  aggancia(): boolean {
    const c = this.corda;
    this.calaFino = null;
    return c.vicino !== null && !c.vicino.impedimento && c.attacca(c.vicino);
  }

  sgancia(): void {
    const c = this.corda;
    const chi = c.carico;
    if (chi?.persona) {
      this.soccorso!.sgancia();
      if (!c.carico) this.alEvento({ tipo: 'sgancio', chi });
      return;
    }
    c.sgancia(this.attrezzo.punta);
    if (!chi) return;
    this.attrezzo.scatta();
    this.alEvento({ tipo: 'sgancio', chi });
  }

  /** Il gancio è accanto a qualcosa che non si può sollevare: casa, albero, hangar. */
  get fissoVicino(): boolean {
    const c = this.corda;
    return !c.riposto && !c.carico && !c.vicino && this.mondo.fissoVicino(this.attrezzo.punta, CONFIG.corda.portata);
  }

  /** Appende subito un oggetto, per cominciare già in volo con il carico. */
  appendiSubito(cosa: IdCarico, metri: number): void {
    this.appendi(this.oggetti.find((x) => x.pezzo.cosa === cosa)!.pezzo.id, metri);
  }

  /** Appende subito proprio quell'oggetto. */
  appendi(id: string, metri: number): void {
    this.corda.cala(Math.max(metri, CONFIG.corda.minima));
    const elicottero = this.trasporti.get(id as IdElicottero);
    if (elicottero) {
      elicottero.appendi(this.corda);
      this.attrezzo.stendi();
      this.cinghie.imbraco.sveglia();
      this.cinghie.imbraco.tendi();
      return;
    }
    const o = this.oggetti.find((x) => x.pezzo.id === id)!;
    o.carico.appendi(this.corda);
    this.attrezzo.stendi();
    o.pezzo.imbraco.sveglia();
    o.pezzo.imbraco.tendi();
    this.sveglia(o);
  }

  calaSubito(metri: number): void {
    this.corda.cala(metri);
    this.attrezzo.stendi();
  }

  /** Un oggetto lasciato troppo vicino a un punto dove deve comparire un elicottero torna al suo posto. */
  libera(x: number, z: number, raggio: number): void {
    for (const o of this.oggetti) {
      const p = o.carico.adesso.posizione;
      if (Math.hypot(p.x - x, p.z - z) < raggio) this.aCasa(o);
    }
  }

  /** Come stanno adesso tutti gli oggetti, per poterli rimettere così. */
  fotografa(): Map<string, StatoOggetto> {
    return new Map(this.oggetti.map(({ pezzo, carico }) => {
      const { posizione, rotazione } = carico.adesso;
      return [pezzo.id, { posto: pezzo.vivo ? { posizione: posizione.clone(), rotazione: rotazione.clone() } : pezzo.posto, salute: carico.salute }];
    }));
  }

  rimetti(stati: ReadonlyMap<string, StatoOggetto>): void {
    for (const o of this.oggetti) {
      const s = stati.get(o.pezzo.id);
      if (s) this.sposta(o, s.posto, false, s.salute);
    }
  }

  /** Tutti gli oggetti ai posti di partenza, tranne quelli indicati, che si appoggiano dove si vuole. */
  disponi(altrove: readonly { id: string; x: number; z: number; prua: number }[]): void {
    for (const o of this.oggetti) {
      const a = altrove.find((k) => k.id === o.pezzo.id);
      if (!a) this.aCasa(o);
      else this.sposta(o, { posizione: new THREE.Vector3(a.x, 0, a.z), rotazione: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(-a.prua)) }, true, 1);
    }
  }

  private sposta(o: Oggetto, posto: Posto, appoggia: boolean, salute: number): void {
    o.pezzo.posto = posto;
    o.pezzo.imbraco.posa();
    this.posa(o.pezzo, o.carico, appoggia);
    this.cortile.posato(o.pezzo);
    o.carico.salute = salute;
  }

  riordina(): void {
    this.daCapo(this.attivo);
    this.cortile.riordina();
    for (const o of this.oggetti) this.posa(o.pezzo, o.carico);
  }

  /** Qualche oggetto non è più dove stava all'inizio? */
  get inDisordine(): boolean {
    return !this.corda.carico && !this.corda.presa && (this.soccorso?.spostata || this.oggetti.some((o) => o.carico.salute < 1 || o.carico.adesso.posizione.distanceTo(o.pezzo.inizio.posizione) > 0.6));
  }

  /** Oggetto a portata del gancio, con il punto in cui scrivere il suo nome. */
  get aPortata(): { chi: Agganciabile; sopra: THREE.Vector3; massimo: number } | null {
    const c = this.corda;
    if (!c.vicino || c.presa) return null;
    const t = c.vicino.corpo.translation();
    return { chi: c.vicino, sopra: new THREE.Vector3(t.x, t.y + (c.vicino.persona ? -0.1 : 0.4), t.z), massimo: c.capacita };
  }

  /** Il gancio sta scendendo da solo. */
  get scendeDaSolo(): boolean {
    return this.calaFino !== null;
  }

  private aCasa(o: Oggetto): void {
    this.cortile.aCasa(o.pezzo);
    this.posa(o.pezzo, o.carico);
  }

  private sveglia(o: Oggetto): void {
    if (!o.pezzo.vivo) this.cortile.svegliato(o.pezzo);
  }

  /** Si è mosso più di così da dove è disegnato? A inizio volo tutti gli oggetti della mappa si assestano di un paio di centimetri, e quello non conta. */
  private scostato(o: Oggetto, tanto: number): boolean {
    const { posizione, rotazione } = o.carico.adesso;
    const { posto } = o.pezzo;
    return posizione.distanceTo(posto.posizione) > tanto || rotazione.angleTo(posto.rotazione) > tanto;
  }

  /** Da chiamare prima del passo degli elicotteri. */
  prima(dt: number): void {
    const c = this.corda;
    if (this.calaFino !== null && c.lunghezza + c.velocita ** 2 / (2 * CONFIG.corda.rampa) >= this.calaFino) {
      this.calaFino = null;
      c.comando = 0;
    }
    const presa = c.presa;
    const s = this.soccorso;
    const gancio = this.attrezzi.get('seahawk')!.corda;
    // prima di usare il verricello la corda dei carichi rientra da sola
    if (s?.vuole && !s.attivo && this.attivo === 'seahawk') gancio.comando = -1;
    for (const a of this.attrezzi.values()) a.corda.passo(dt);
    s?.prima(dt, gancio.riposto);
    if (presa && !c.presa && c.carico) this.alEvento({ tipo: 'aggancio', chi: c.carico });
    for (const o of this.oggetti) o.carico.passo(dt);
  }

  /** Da chiamare dopo il passo del mondo e degli elicotteri. */
  dopo(dt: number): void {
    for (const o of this.oggetti) o.carico.dopo(dt);
    for (const t of this.trasporti.values()) t.dopo(dt);
    for (const a of this.attrezzi.values()) a.corda.dopo(dt);
    this.soccorso?.dopo(dt);
    this.squadra?.passo(dt);
    const c = this.corda;
    const appeso = this.appeso;
    const portato = this.trasportato;
    const lega = (i: Imbraco, posa: PosaCarico) => i.tiranti.map((t) => ({ p: this.nelMondo(posa, t.punto), lunga: t.lunga }));
    const legacci = appeso ? lega(appeso.pezzo.imbraco, appeso.carico.adesso) : portato?.corda ? lega(this.cinghie.imbraco, portato.volo.adesso) : null;
    this.attrezzi.get(this.attivo)!.passo(dt, legacci);
    if (portato) {
      const { posizione, rotazione } = portato.volo.adesso;
      this.cinghie.imbraco.sveglia();
      this.cinghie.imbraco.passo(dt, portato.corda ? vistoDa(this.attrezzo.punta, posizione, rotazione) : null, new THREE.Vector3(0, -1, 0).applyQuaternion(rotazione.clone().invert()));
      this.daPosare = true;
    } else if (this.daPosare) {
      // sfilate le cinghie, sono pronte per la prossima volta
      this.daPosare = false;
      this.cinghie.imbraco.posa();
    }
    if (c.carico) {
      const era = this.lenta;
      this.lenta = c.tensione > c.carico.massa * 2 ? 0 : this.lenta + dt;
      if (era > 0.4 && this.lenta === 0) this.alEvento({ tipo: 'tesa' });
    } else this.lenta = 1;

    for (const o of this.oggetti) {
      const { carico, pezzo } = o;
      const { posizione, rotazione } = carico.adesso;
      const m = pezzo.imbraco;
      if (carico.corda || (!carico.fermo && this.scostato(o, CONFIG.carichi.assesta))) this.sveglia(o);
      if (pezzo.vivo || !m.fermo) {
        if (!m.fermo || carico.corda || !carico.fermo) {
          if (!carico.fermo) m.sveglia();
          m.passo(dt, o === appeso ? vistoDa(this.attrezzo.punta, posizione, rotazione) : null, new THREE.Vector3(0, -1, 0).applyQuaternion(rotazione.clone().invert()));
        }
        if (carico.fermo && m.fermo && !carico.corda) {
          pezzo.posto = { posizione: posizione.clone(), rotazione: rotazione.clone() };
          this.cortile.posato(pezzo);
          this.cortile.salva();
        }
      } else if (carico.fermo && this.scostato(o, 0.005)) {
        // assestato: si disegna dov'è davvero
        pezzo.posto = { posizione: posizione.clone(), rotazione: rotazione.clone() };
        this.cortile.posato(pezzo);
      }
      if (carico.colpo > 0) {
        this.alEvento({ tipo: 'botta', chi: carico, velocita: carico.colpo, salute: carico.salute });
        carico.colpo = 0;
      }
    }
  }

  private nelMondo(k: PosaCarico, p: THREE.Vector3): THREE.Vector3 {
    return p.clone().applyQuaternion(k.rotazione).add(k.posizione);
  }

  /** Posizioni interpolate, contorno dell'oggetto a portata, corde e cinghie. */
  anima(k: number, dt: number): void {
    const appeso = this.appeso;
    for (const { carico, pezzo } of this.oggetti) {
      if (!pezzo.vivo) continue;
      pezzo.posto = {
        posizione: new THREE.Vector3().lerpVectors(carico.prima.posizione, carico.adesso.posizione, k),
        rotazione: new THREE.Quaternion().slerpQuaternions(carico.prima.rotazione, carico.adesso.rotazione, k),
      };
    }
    const c = this.corda;
    const vicino = c.presa ? null : this.oggetti.find((o) => o.carico === c.vicino)?.pezzo ?? (c.vicino && this.sagome.get(c.vicino)) ?? null;
    if (vicino !== this.segnalato) {
      this.segnalato?.segnala(false);
      vicino?.segnala(true);
      this.segnalato = vicino;
    }
    const vivi: { pezzo: Pick<Pezzo, 'linee'>; appeso: boolean }[] = this.oggetti.filter((o) => o.pezzo.vivo && (o === appeso || this.cortile.siVedonoCinghie(o.pezzo))).map((o) => ({ pezzo: o.pezzo, appeso: o === appeso }));
    const portato = this.trasportato;
    if (portato) {
      const { prima, adesso } = portato.volo;
      this.cinghie.posto = { posizione: new THREE.Vector3().lerpVectors(prima.posizione, adesso.posizione, k), rotazione: new THREE.Quaternion().slerpQuaternions(prima.rotazione, adesso.rotazione, k) };
      vivi.push({ pezzo: this.cinghie, appeso: portato.corda !== null });
    }
    // chi è appeso va nella mappa delle ombre dell'elicottero, chi cade o rotola in quella del mondo
    for (const o of this.oggetti) if (o.pezzo.vivo) o.pezzo.inStrato(o === appeso ? STRATI.elicottero : STRATI.mondo);
    const suo = this.attrezzi.get(this.attivo);
    for (const a of this.attrezzi.values()) a.anima(k, dt, a === suo ? vivi : []);
    this.squadra?.anima(k, dt);
  }

  /** Vero se quell'elicottero pende da questo. */
  porta(id: IdElicottero): boolean {
    return id !== this.attivo && this.trasportato?.corda != null;
  }

  /** Ciò che pende dalla corda in uso, per la mappa delle ombre: il carico, la persona o il gancio vuoto. */
  corpo(): Corpo | null {
    const c = this.corda;
    if (c.riposto) return null;
    const appeso = this.appeso;
    if (this.trasportato?.corda) return { centro: this.cinghie.posto.posizione.clone(), raggio: 9.5 };
    if (!appeso) return { centro: this.attrezzo.vista.clone(), raggio: this.soccorso?.attivo ? 1.6 : 0.8 };
    const { center, radius } = this.cortile.modelli.geometria(appeso.pezzo.cosa).boundingSphere!;
    const { posizione, rotazione } = appeso.pezzo.posto;
    return { centro: center.clone().applyQuaternion(rotazione).add(posizione), raggio: radius };
  }

  /** Fine del volo: corde raccolte, oggetti fermi dove sono. */
  finisci(): void {
    this.daCapo(this.attivo);
    this.segnalato?.segnala(false);
    this.segnalato = null;
    for (const o of this.oggetti) {
      if (!o.pezzo.vivo) continue;
      // se era ancora per aria si fa finire la caduta
      for (let i = 0; i < 1200 && !o.carico.fermo; i++) this.passoDaSoli();
      o.pezzo.posto = { posizione: o.carico.adesso.posizione.clone(), rotazione: o.carico.adesso.rotazione.clone() };
      o.pezzo.imbraco.posa();
      this.cortile.posato(o.pezzo);
    }
    for (const a of this.attrezzi.values()) a.anima(1, 0, []);
    this.cortile.salva();
  }

  private passoDaSoli(): void {
    const dt = 1 / CONFIG.fisica.passiAlSecondo;
    for (const o of this.oggetti) o.carico.passo(dt);
    this.mondo.passo();
    for (const o of this.oggetti) o.carico.dopo(dt);
  }
}
