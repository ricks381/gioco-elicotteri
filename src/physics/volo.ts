import RAPIER from '@dimforge/rapier3d-compat';
import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { CONFIG } from '../config';
import { ELICOTTERI, type IdElicottero } from '../vehicles/dati';
import { Vento, densitaRelativa } from './atmosfera';
import { inversaMassa } from './carico';
import { creaRuote, type Ruota } from './carrello';
import { Controllo, Disco, comandiFermi, type Carattere, type Comandi, type Strumenti } from './controllo';
import { SCAFI, SCAFI_APPESI, type MondoFisico } from './mondo';
import { GRAVITA, gradino, insegui, limita, rumore1 } from './numeri';
import { ARIA, anelloDiVortice, passoPerSpinta, potenza, spinta, type Flusso } from './rotore';
import { Turbina } from './turbina';
import { VentoRotore } from './ventoRotore';

const RAD = Math.PI / 180;

export type Voto = 'perfetto' | 'duro' | 'danni';
export type Evento =
  | { tipo: 'atterraggio'; voto: Voto; velocita: number }
  | { tipo: 'incidente'; causa: 'schianto' | 'pale' | 'acqua' }
  | { tipo: 'decollo' }
  | { tipo: 'senzaCarburante' };

/** Tutto quello che si vede muovere, a un istante preciso. */
export interface Posa {
  posizione: Vector3;
  rotazione: Quaternion;
  /** Angolo percorso dai rotori portanti e da quello di coda, in radianti. */
  fase: number;
  faseCoda: number;
  dischi: { avanti: number; destra: number; carico: number; passo: number }[];
  ruote: { schiaccia: number; gira: number }[];
}

interface RotoreVivo {
  centro: Vector3;
  raggio: number;
  senso: 1 | -1;
  albero: number;
  massima: number;
  profilo: number;
  disco: Disco;
  passo: number;
  spinta: number;
  flusso: Flusso;
}

export interface Partenza {
  x: number;
  z: number;
  /** Prua in gradi, 0 = nord. */
  prua?: number;
  /** Altezza delle ruote dal suolo. Se è maggiore di zero si parte già in volo. */
  altezza?: number;
  /** A terra, ma con i motori già a regime. */
  acceso?: boolean;
}

/** Cosa pende dall'elicottero in questo momento. */
export interface Traino {
  /** Chili appesi, gancio compreso. */
  massa: number;
  /** Metri tra il fondo del carico e la superficie, o null se il gancio è vuoto. */
  altezza: number | null;
  /** Quanto scende sotto l'elicottero. */
  sotto: number;
  /** Oltre il peso massimo: il limitatore non lascia salire. */
  troppo: boolean;
  capacita: number;
  /** Peso che si sente al gancio in questo momento, in kg. */
  tiro: number;
}

/** Un elicottero nel mondo fisico: comandi in ingresso, forze reali, eventi in uscita. */
export class Volo {
  readonly corpo: RAPIER.RigidBody;
  readonly dati;
  readonly carattere: Carattere;
  readonly motore: Turbina;
  readonly controllo: Controllo;
  readonly ruote: Ruota[];
  readonly vento: Vento;
  readonly comandi: Comandi = comandiFermi();
  readonly eventi: Evento[] = [];
  /** Tempo di gioco in secondi. */
  tempo = 0;
  carburante: number;
  consumaCarburante = true;
  distrutto = false;
  /** Fermo a terra e senza pilota: non serve calcolare le forze. */
  parcheggiato = false;
  /** Letture per strumenti, telecamere e suoni. */
  readonly letture = {
    velocita: new Vector3(),
    omega: new Vector3(),
    prua: 0,
    /** Velocità al suolo e dell'aria, m/s. */
    suolo: 0,
    aria: 0,
    /** Altezza delle ruote dalla superficie e quota sul livello del mare. */
    altezza: 0,
    /** La superficie da cui si misura l'altezza è acqua. */
    suAcqua: false,
    quota: 0,
    verticale: 0,
    /** Potenza richiesta: 1 = massimo. */
    potenza: 0,
    passo: 0,
    carico: 1,
    vento: new Vector3(),
    vortice: 0,
    appoggio: 1,
  };

  /** L'aria che i rotori spingono verso terra. */
  readonly scia = new VentoRotore();

  prima: Posa;
  adesso: Posa;
  /** Lo scrive la corda a ogni passo. */
  traino: Traino | null = null;

  private readonly rotori: RotoreVivo[];
  private readonly baricentro = new Vector3();
  private readonly scafo: RAPIER.Collider[] = [];
  private spintaCoda = 0;
  /** Vedi `Strumenti.sostegno`. */
  private sostegno = 0;
  private fase = 0;
  private faseCoda = 0;
  private massaAttuale = 0;
  private inAria = 0;
  private toccaDa = 0;
  private urto = 0;
  private readonly disturbo = new Vector3();
  /** Tiri di corde in questo passo: forza e momento, assi del mondo. */
  private readonly tiro = { forza: new Vector3(), momento: new Vector3() };
  /** Tiro sentito dal pilota automatico, con il ritardo dei sensori. */
  private readonly trazione = new Vector3();
  private attesa = new Vector3();
  private passi = 0;

  constructor(
    private readonly mondo: MondoFisico,
    readonly id: IdElicottero,
    private readonly seme = 1,
  ) {
    this.dati = ELICOTTERI[id];
    const v = this.dati.volo;
    const c = (this.carattere = CONFIG.volo[id]);
    this.carburante = c.carburante;
    this.vento = new Vento(seme);
    this.motore = new Turbina(c.potenza * 1000, v.energia);
    this.controllo = new Controllo(c);
    this.rotori = v.rotori.map((r) => ({
      centro: new Vector3(...r.centro),
      raggio: r.raggio,
      senso: r.senso,
      albero: r.albero * RAD,
      massima: (c.reggeKg * GRAVITA) / v.rotori.length,
      profilo: (c.profilo * 1000) / v.rotori.length,
      disco: new Disco(),
      passo: 0,
      spinta: 0,
      flusso: { assiale: 0, traverso: 0, densita: 1, suolo: 100, acqua: false },
    }));
    // baricentro sulla retta della spinta: in hovering il disco sta dritto rispetto all'albero
    let pari = 0;
    for (const r of this.rotori) pari += (r.centro.z + r.centro.y * Math.tan(r.albero)) / this.rotori.length;
    this.baricentro.set(0, 0, pari);
    this.ruote = creaRuote(v.ruote.map((r) => ({ ...r, centro: [r.centro[0], r.centro[1], r.centro[2] - pari] as [number, number, number] })), this.massa).map((r, i) => {
      // il carico si calcola rispetto al baricentro, la posizione resta quella vera
      (r as { dati: typeof r.dati }).dati = v.ruote[i]!;
      return r;
    });

    this.corpo = mondo.rapier.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true));
    for (const s of v.scafo) this.scafo.push(mondo.rapier.createCollider(RAPIER.ColliderDesc.cuboid(...s.mezzi).setTranslation(...s.centro).setDensity(0).setFriction(0.5).setRestitution(0.05).setCollisionGroups(SCAFI), this.corpo));
    this.pesa();
    this.adesso = this.posa();
    this.prima = this.posa();
  }

  /** Con la coda ripiegata non c'è più niente da urtare dietro la giunzione. */
  ripiegato(si: boolean): void {
    if (si === this.codaVia) return;
    this.codaVia = si;
    this.dati.volo.scafo.forEach((s, i) => s.coda && this.scafo[i]!.setEnabled(!si));
  }
  private codaVia = false;

  /** Pende dal gancio dell'altro elicottero, o ci è appena stato: nessuno a bordo, motore spento, corpo libero di muoversi. */
  trasportato = false;
  /** Equipaggio sceso: succede quando viene trasportato, e dura finché qualcuno riprende i comandi. */
  vuoto = false;

  /** Chili di chi è stato portato a bordo. */
  passeggeri = 0;

  /** Massa totale in chilogrammi. */
  get massa(): number {
    if (this.trasportato) return this.dati.reale.pesoVuoto;
    return this.dati.reale.pesoVuoto + this.carattere.equipaggio + this.carburante + this.passeggeri;
  }

  get giri(): number {
    return this.motore.giri;
  }

  /** In aria senza motori, con il pilota automatico che fa planare l'elicottero. */
  get plana(): boolean {
    return !this.distrutto && !this.parcheggiato && !this.controllo.posato && this.motore.stato !== 'acceso' && this.motore.giri > 0.3 && (this.controllo.modalita === 'assistita' || this.comandi.hovering);
  }

  /** Planando, il carico è arrivato a terra: va lasciato lì, o l'elicottero gli cadrebbe addosso. */
  get lasciaCarico(): boolean {
    return this.plana && this.traino !== null && this.traino.altezza !== null && this.traino.altezza < 0.25;
  }

  private pesa(): void {
    const m = this.massa;
    if (Math.abs(m - this.massaAttuale) < 2) return;
    this.massaAttuale = m;
    const [ix, iy, iz] = this.carattere.inerzia;
    this.corpo.setAdditionalMassProperties(m, this.baricentro, { x: ix, y: iy, z: iz }, { x: 0, y: 0, z: 0, w: 1 }, true);
  }

  private centro(): Vector3 {
    return this.baricentro.clone().applyQuaternion(this.adesso.rotazione).add(this.adesso.posizione);
  }

  /** Una corda tira in un punto (coordinate del mondo): vale per il prossimo passo. */
  tira(f: Vector3, p: Vector3): void {
    this.tiro.forza.add(f);
    this.tiro.momento.add(p.clone().sub(this.centro()).cross(f));
  }

  /** Inverso della massa che si oppone a una spinta nel punto `p` lungo `n`: zero se è parcheggiato. */
  inversa(p: Vector3, n: Vector3): number {
    return this.parcheggiato ? 0 : inversaMassa(this.massaAttuale, this.carattere.inerzia, this.adesso.rotazione, p.clone().sub(this.centro()), n);
  }

  /** Rimette l'elicottero a posto: fermo a terra con il motore spento, oppure già in volo. */
  riparti(p: Partenza): void {
    const alto = p.altezza ?? 0;
    const prua = (p.prua ?? 0) * RAD;
    const quota = this.mondo.appoggio(p.x, p.z, this.corpo).quota;
    const inclina = alto > 0 ? this.alberoMedio(0) : 0;
    this.corpo.setTranslation({ x: p.x, y: quota - this.dati.suolo + alto, z: p.z }, true);
    this.corpo.setRotation(new Quaternion().setFromEuler(new Euler(inclina, -prua, 0, 'YXZ')), true);
    this.corpo.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.corpo.setAngvel({ x: 0, y: 0, z: 0 }, true);
    if (this.parcheggiato || this.trasportato) this.parcheggia(false);
    this.distrutto = this.vuoto = false;
    this.carburante = this.carattere.carburante;
    this.motore.salute = 1;
    this.motore.stato = 'spento';
    this.motore.giri = 0;
    this.motore.erogata = 0;
    this.urto = this.inAria = this.toccaDa = this.bagnato = this.imbarcata = 0;
    this.spintaCoda = 0;
    this.disturbo.set(0, 0, 0);
    this.trazione.set(0, 0, 0);
    this.tiro.forza.set(0, 0, 0);
    this.tiro.momento.set(0, 0, 0);
    Object.assign(this.comandi, comandiFermi());
    this.eventi.length = 0;
    this.controllo.azzera();
    for (const r of this.rotori) {
      r.disco = new Disco();
      r.passo = r.spinta = 0;
    }
    this.pesa();
    if (alto > 0) {
      this.motore.pronto();
      this.controllo.inVolo(prua, inclina);
      this.comandi.collettivo = this.massa / this.carattere.reggeKg;
      for (const r of this.rotori) r.passo = this.comandi.collettivo;
      this.inAria = 10;
    }
    this.adesso = this.posa();
    this.prima = this.posa();
    this.leggi();
  }

  /** Inclinazione in avanti della spinta rispetto alla fusoliera, in radianti. */
  private alberoMedio(aria: number): number {
    let a = 0;
    for (const r of this.rotori) a += r.albero / this.rotori.length;
    return a + this.correzioneInAvanti(aria);
  }

  /** Il Chinook, prendendo velocità, inclina da solo i dischi in avanti e tiene la fusoliera più piatta. */
  private correzioneInAvanti(aria: number): number {
    return this.rotori.length > 1 ? 4 * RAD * gradino(aria, 15, 55) : 0;
  }

  private posa(): Posa {
    const t = this.corpo.translation();
    const q = this.corpo.rotation();
    return {
      posizione: new Vector3(t.x, t.y, t.z),
      rotazione: new Quaternion(q.x, q.y, q.z, q.w),
      fase: this.fase,
      faseCoda: this.faseCoda,
      dischi: this.rotori.map((r) => ({ avanti: r.disco.avanti, destra: r.disco.destra, carico: r.spinta / r.massima, passo: r.passo })),
      ruote: this.ruote.map((r) => ({ schiaccia: r.schiaccia, gira: r.gira })),
    };
  }

  private leggi(): void {
    const { posizione, rotazione } = this.adesso;
    const l = this.letture;
    const v = this.corpo.linvel();
    const w = this.corpo.angvel();
    const inversa = rotazione.clone().invert();
    l.velocita.set(v.x, v.y, v.z);
    l.omega.set(w.x, w.y, w.z).applyQuaternion(inversa);
    const muso = new Vector3(0, 0, -1).applyQuaternion(rotazione);
    if (Math.hypot(muso.x, muso.z) > 0.05) l.prua = Math.atan2(muso.x, -muso.z);
    this.vento.a(posizione, this.tempo, this.mondo.rilievo, l.vento);
    l.suolo = Math.hypot(v.x, v.z);
    l.aria = Math.hypot(v.x - l.vento.x, v.z - l.vento.z);
    l.verticale = v.y;
    l.quota = posizione.y + this.dati.suolo;
    const sotto = this.mondo.sotto(posizione.x, posizione.y, posizione.z, this.corpo);
    l.altezza = l.quota - sotto.quota;
    l.suAcqua = !!sotto.acqua;
  }

  /** Lascia l'elicottero dov'è, con il motore che si spegne, oppure riprende i comandi. */
  parcheggia(si: boolean): void {
    this.trasportato = false;
    this.appeso(false);
    if (!si) this.vuoto = false;
    this.parcheggiato = si;
    this.corpo.setBodyType(si ? RAPIER.RigidBodyType.Fixed : RAPIER.RigidBodyType.Dynamic, true);
    if (si) this.motore.spegni();
    Object.assign(this.comandi, comandiFermi());
  }

  /** Pende da una corda: chi lo porta non deve prenderlo per il suolo. */
  appeso(si: boolean): void {
    for (const s of this.scafo) s.setCollisionGroups(si ? SCAFI_APPESI : SCAFI);
  }

  /** Diventa un carico, oppure torna parcheggiato dov'è. */
  trasporta(si: boolean): void {
    this.parcheggia(!si);
    this.vuoto = true;
    this.motore.spegni();
    this.trasportato = si;
    this.pesa();
  }

  /** Messo a mezz'aria, dritto e fermo: serve ad appenderlo subito al gancio dell'altro. */
  sospeso(p: Vector3, prua: number): void {
    this.riparti({ x: p.x, z: p.z });
    this.corpo.setTranslation(p, true);
    this.corpo.setRotation(new Quaternion().setFromEuler(new Euler(0, -prua, 0, 'YXZ')), true);
    this.adesso = this.posa();
    this.prima = this.posa();
    this.leggi();
  }

  /** Metri tra un punto e la fusoliera. */
  distanza(p: Vector3): number {
    let vicino = Infinity;
    for (const s of this.scafo) {
      const t = s.isEnabled() ? s.projectPoint(p, true) : null;
      if (t) vicino = Math.min(vicino, Math.hypot(t.point.x - p.x, t.point.y - p.y, t.point.z - p.z));
    }
    return vicino;
  }

  /** Calcola e applica le forze. Poi va fatto avanzare il mondo e chiamato `dopo`. */
  passo(dt: number): void {
    if (this.parcheggiato) {
      this.tempo += dt;
      this.prima = this.adesso;
      this.motore.passo(dt, 0, true);
      this.gira(dt);
      this.adesso = this.posa();
      this.tiro.forza.set(0, 0, 0);
      this.tiro.momento.set(0, 0, 0);
      return;
    }
    const c = this.carattere;
    const l = this.letture;
    this.tempo += dt;
    this.passi++;
    this.prima = this.adesso;
    this.leggi();
    const { posizione, rotazione } = this.adesso;
    const inversa = rotazione.clone().invert();
    const centro = this.baricentro.clone().applyQuaternion(rotazione).add(posizione);
    const densita = densitaRelativa(posizione.y);

    // --- pilota
    const s: Strumenti = {
      posizione, rotazione, velocita: l.velocita, omega: l.omega, prua: l.prua, aria: l.aria, altezza: l.altezza,
      suolo: l.quota - l.altezza, appoggio: l.appoggio, massa: this.massaAttuale, disturbo: this.disturbo,
      albero: this.alberoMedio(l.aria),
      potenza: l.potenza,
      trazione: this.trazione,
      sottoCarico: this.traino?.altezza ?? null,
      pende: this.traino?.sotto ?? 0,
      davanti: (t) => this.mondo.superficie(posizione.x + l.velocita.x * t, posizione.z + l.velocita.z * t),
      pronto: !this.distrutto && this.motore.giri > 0.88 && (this.motore.stato === 'acceso' || l.appoggio < 0.2),
      sostegno: this.distrutto || this.motore.stato === 'acceso' || l.appoggio > 0.2 || this.motore.giri < 0.3 ? null : this.sostegno,
    };
    const ordini = this.controllo.passo(dt, s, this.comandi);

    // --- aria sui rotori
    const suRotore = (r: RotoreVivo): void => {
      const p = r.centro.clone().applyQuaternion(rotazione).add(posizione);
      const v = this.corpo.velocityAtPoint(p);
      const rel = new Vector3(v.x - l.vento.x, v.y - l.vento.y, v.z - l.vento.z).applyQuaternion(inversa);
      const f = r.flusso;
      f.assiale = rel.y * Math.cos(r.albero) - rel.z * Math.sin(r.albero);
      f.traverso = Math.hypot(rel.x, rel.z);
      f.densita = densita;
      const sotto = this.mondo.sotto(p.x, p.y, p.z, this.corpo);
      f.suolo = p.y - sotto.quota;
      f.acqua = !!sotto.acqua;
    };
    const giri = this.motore.giri;
    const pieno = Math.max(giri * giri, 0.0025);
    this.rotori.forEach(suRotore);

    const forza = new Vector3();
    const momento = new Vector3();
    const applica = (f: Vector3, punto: Vector3): void => {
      forza.add(f);
      momento.add(punto.clone().sub(this.baricentro).cross(f));
    };

    // --- ripartizione della spinta tra i rotori
    const inAvanti = this.correzioneInAvanti(l.aria);
    let totale = ordini.spinta ?? 0;
    if (ordini.spinta === null) for (const r of this.rotori) totale += spinta(ordini.passo, giri, r.massima, r.raggio, c.riferimento, r.flusso);
    const coda = this.dati.volo.coda;
    const vuole = ordini.momento.clone();
    // limitatore di carico: con un peso oltre il massimo i rotori non danno più di quanto il gancio può reggere
    if (this.traino?.troppo) totale = Math.min(totale, (this.massaAttuale + this.traino.capacita) * GRAVITA);
    const quote = this.rotori.map(() => totale / this.rotori.length);
    // il tiro della corda fa ruotare la fusoliera: i comandi lo compensano mentre succede
    vuole.sub(this.tiro.momento.clone().applyQuaternion(inversa));
    const protezione = ordini.spinta === null || ordini.tutto ? 1 : limita(1 - (0.965 - giri) * 3, 0.6, 1);
    if (this.rotori.length === 2) {
      const [a, p] = this.rotori as [RotoreVivo, RotoreVivo];
      const la = this.baricentro.z - a.centro.z;
      const lp = p.centro.z - this.baricentro.z;
      // l'inclinazione in avanti dei dischi tira giù il muso: la differenza di spinta lo compensa
      const tira = (r: RotoreVivo) => Math.sin(r.albero + inAvanti) * (r.centro.y - this.baricentro.y) + (c.rigidezza * inAvanti) / Math.max(totale, 1);
      const compensa = (totale * (tira(a) + tira(p))) / 2;
      const serve = vuole.x + compensa;
      // a tutta potenza prima viene l'assetto, poi la salita: si toglie spinta finché la differenza tra i rotori ci sta
      const [ma, mp] = this.rotori.map((r) => spinta(1.06 * protezione, giri, r.massima, r.raggio, c.riferimento, r.flusso)) as [number, number];
      if (ordini.spinta !== null) totale = Math.max(0.5 * totale, Math.min(totale, ma + Math.max(0, (ma * la - serve) / lp), mp + Math.max(0, (mp * lp + serve) / la)));
      const davanti = limita((serve + totale * lp) / (la + lp), 0.12 * totale, 0.88 * totale);
      quote[0] = davanti;
      quote[1] = totale - davanti;
    }
    let richiesta = 0;
    let vortice = 0;
    this.rotori.forEach((r, i) => {
      const voluto = limita(passoPerSpinta(quote[i]!, giri, r.massima, r.raggio, c.riferimento, r.flusso), -0.05, 1.08 * protezione);
      r.passo = insegui(r.passo, totale > 0 || ordini.spinta === null ? voluto : 0, this.rotori.length > 1 ? 0.12 : 0.07, dt);
      const anello = this.controllo.modalita === 'realistica' && l.altezza > 3 ? anelloDiVortice(r.flusso) * (this.comandi.hovering ? CONFIG.volo.vortice.conHovering : 1) : 0;
      vortice = Math.max(vortice, anello);
      r.spinta = this.distrutto ? 0 : spinta(r.passo, giri, r.massima, r.raggio, c.riferimento, r.flusso) * (1 - CONFIG.volo.vortice.perdita * anello);
      richiesta += potenza(r.spinta, giri, r.raggio, r.profilo, (this.dati.volo.giri * Math.PI) / 30, r.flusso);
    });
    l.vortice = vortice;
    if (vortice > 0) {
      const t = this.tempo * 3.1;
      vuole.x += vortice * CONFIG.volo.vortice.scossa * c.inerzia[0]! * rumore1(t, this.seme + 40);
      vuole.z += vortice * CONFIG.volo.vortice.scossa * c.inerzia[2]! * 2 * rumore1(t, this.seme + 41);
    }

    // --- coppia sul corpo e rotore di coda
    const omega = (this.dati.volo.giri * Math.PI) / 30;
    const coppia = Math.min(this.motore.erogata, this.motore.massima) / (omega * Math.max(giri, 0.35));
    const reazione = this.rotori.length === 1 ? -this.rotori[0]!.senso * coppia * 0.9 : 0;
    momento.y += reazione;
    if (coda && !this.distrutto) {
      const p = new Vector3(...coda.centro);
      const braccio = p.z - this.baricentro.z;
      const massima = coda.spinta * giri * giri * densita;
      const voluta = limita((vuole.y - (ordini.compensaCoppia ? reazione : 0)) / braccio, -massima, massima);
      this.spintaCoda = insegui(this.spintaCoda, voluta, 0.08, dt);
      applica(new Vector3(this.spintaCoda, 0, 0), p);
      richiesta += Math.abs(this.spintaCoda) * 14 + 40_000 * giri ** 3;
    }

    // --- piatto oscillante: quanto inclinare i dischi per avere il momento voluto
    const rigida = c.rigidezza * pieno;
    const massimo = c.disco * RAD;
    const base = new Vector3();
    for (const r of this.rotori) {
      const f = new Vector3(0, Math.cos(r.albero), -Math.sin(r.albero)).multiplyScalar(r.spinta);
      base.add(r.centro.clone().sub(this.baricentro).cross(f));
    }
    const mx = vuole.x - base.x;
    const mz = vuole.z - base.z - (coda ? momento.z : 0);
    if (this.rotori.length === 1) {
      const r = this.rotori[0]!;
      const presa = Math.max(r.spinta, 0) * (r.centro.y - this.baricentro.y) + rigida;
      const attivo = this.distrutto || giri < 0.3 ? 0 : 1;
      r.disco.passo(dt, attivo * limita(-mx / presa, -massimo, massimo), attivo * limita(-mz / presa, -massimo, massimo), c.ritardo, massimo * 1.2);
    } else {
      const [a, p] = this.rotori as [RotoreVivo, RotoreVivo];
      const ga = Math.max(a.spinta, 0) * a.centro.y + rigida;
      const gp = Math.max(p.spinta, 0) * p.centro.y + rigida;
      const ya = (this.baricentro.z - a.centro.z) * Math.max(a.spinta, 0);
      const yp = (p.centro.z - this.baricentro.z) * Math.max(p.spinta, 0);
      const det = ga * yp + gp * ya;
      const attivo = this.distrutto || giri < 0.3 || det < 1e8 ? 0 : 1;
      const ba = attivo ? (-mz * yp - vuole.y * gp) / det : 0;
      const bp = attivo ? (-mz * ya + vuole.y * ga) / det : 0;
      a.disco.passo(dt, attivo * inAvanti, limita(ba, -massimo, massimo), c.ritardo, massimo * 1.2);
      p.disco.passo(dt, attivo * inAvanti, limita(bp, -massimo, massimo), c.ritardo, massimo * 1.2);
    }
    for (const r of this.rotori) {
      const av = r.albero + r.disco.avanti;
      const de = r.disco.destra;
      applica(new Vector3(Math.sin(de), Math.cos(av) * Math.cos(de), -Math.sin(av) * Math.cos(de)).multiplyScalar(r.spinta), r.centro);
      momento.x -= rigida * r.disco.avanti;
      momento.z -= rigida * r.disco.destra;
    }

    // --- resistenza dell'aria: diversa di lato, da sotto e di fronte
    const aria = l.velocita.clone().sub(l.vento).applyQuaternion(inversa);
    const veloce = aria.length();
    const q = 0.5 * ARIA * densita * veloce;
    const [sl, sv, sf] = c.resistenza as [number, number, number];
    const freno = new Vector3(-q * sl * aria.x, -q * sv * aria.y, -q * sf * aria.z);
    forza.add(freno);
    // impennaggi: in velocità la coda si mette in scia e il muso segue la direzione di volo
    const [cv, co, lungo] = c.coda as [number, number, number];
    const lato = aria.x + l.omega.y * lungo;
    const alto = aria.y - l.omega.x * lungo;
    momento.y -= q * cv * lato * lungo * 1.6;
    momento.x += q * co * alto * lungo;
    momento.addScaledVector(l.omega.clone().multiply(new Vector3(...(c.inerzia as [number, number, number]))), -0.25);

    // --- motore e carburante
    const regge = Math.max(this.rotori.reduce((t, r) => t + r.spinta, 0), 0.3 * this.massaAttuale * GRAVITA);
    this.sostegno = (richiesta + 2 * this.dati.volo.energia * (CONFIG.volo.planata.giri - giri)) / regge;
    // in Assistita le pale si tengono i giri più a lungo del vero: anche da pochi metri si arriva a terra interi
    this.motore.passo(dt, ordini.tutto && richiesta > 0 ? richiesta / CONFIG.volo.planata.riserva : richiesta, l.appoggio > 0.2);
    l.potenza = insegui(l.potenza, richiesta / this.motore.massima, 0.25, dt);
    l.passo = this.rotori.reduce((t, r) => t + r.passo, 0) / this.rotori.length;
    if (this.consumaCarburante && this.carburante > 0) {
      this.carburante = Math.max(0, this.carburante - (this.motore.erogata / 3.6e6) * CONFIG.volo.consumo * dt);
      if (this.carburante === 0) {
        this.motore.spegni();
        this.eventi.push({ tipo: 'senzaCarburante' });
      }
    }
    this.pesa();
    this.gira(dt);

    // --- accelerazioni note, che il pilota automatico compensa in anticipo
    const k = 1 - Math.exp(-dt / 0.3);
    this.trazione.lerp(this.tiro.forza, 1 - Math.exp(-dt / 0.22));
    this.disturbo.lerp(new Vector3(freno.x + (coda ? this.spintaCoda : 0), 0, freno.z).divideScalar(this.massaAttuale), k);

    forza.applyQuaternion(rotazione);
    momento.applyQuaternion(rotazione);

    // --- ruote
    let peso = 0;
    let contatto = false;
    let schianto = 0;
    const frena = this.controllo.posato || this.motore.stato !== 'acceso' || this.comandi.hovering;
    const vAt = (p: Vector3) => {
      const v = this.corpo.velocityAtPoint(p);
      return new Vector3(v.x, v.y, v.z);
    };
    for (const r of this.ruote) {
      const t = r.passo(dt, posizione, rotazione, vAt, (p) => this.mondo.solido(p.x, p.y + 1.5, p.z, this.corpo), frena);
      if (!t) continue;
      contatto = true;
      schianto = Math.max(schianto, t.impatto);
      peso += r.carico;
      forza.add(t.forza);
      momento.add(t.punto.clone().sub(centro).cross(t.forza));
    }
    peso += this.galleggia(dt, centro, forza, momento);
    l.appoggio = insegui(l.appoggio, peso / (this.massaAttuale * GRAVITA), 0.05, dt);
    l.carico = forza.clone().applyQuaternion(inversa).y / (this.massaAttuale * GRAVITA);
    this.terra(dt, contatto, schianto);
    forza.add(this.tiro.forza);
    momento.add(this.tiro.momento);
    this.tiro.forza.set(0, 0, 0);
    this.tiro.momento.set(0, 0, 0);

    this.corpo.resetForces(false);
    this.corpo.resetTorques(false);
    this.corpo.addForce(forza, true);
    this.corpo.addTorque(momento, true);
    this.attesa = l.velocita.clone().addScaledVector(forza, dt / this.massaAttuale);
    this.attesa.y -= GRAVITA * dt;
  }

  /** In acqua la pancia galleggia, ma non per sempre: entra acqua e, se le pale la toccano, è finita. Restituisce il peso sostenuto, in newton. */
  private galleggia(dt: number, centro: Vector3, forza: Vector3, momento: Vector3): number {
    const { acqua } = this.mondo;
    const { posizione, rotazione } = this.adesso;
    const livelloQui = acqua?.(posizione.x, posizione.z) ?? null;
    if (!acqua || livelloQui === null || posizione.y > livelloQui + 8) {
      this.bagnato = 0;
      return 0;
    }
    const a = CONFIG.volo.acqua;
    const pancia = this.dati.volo.scafo.reduce((x, y) => (y.mezzi[0] * y.mezzi[1] * y.mezzi[2] > x.mezzi[0] * x.mezzi[1] * x.mezzi[2] ? y : x));
    const [mx, my, mz] = pancia.mezzi;
    let sostiene = 0;
    let bagnate = 0;
    for (let i = 0; i < 6; i++) {
      const p = new Vector3(pancia.centro[0] + ((i & 1) * 2 - 1) * mx * 0.9, pancia.centro[1] - my, pancia.centro[2] + ((i >> 1) - 1) * mz * 0.95).applyQuaternion(rotazione).add(posizione);
      const livello = acqua(p.x, p.z);
      if (livello === null || livello <= p.y) continue;
      const sotto = Math.min(1, (livello - p.y) / (2 * my));
      const v = this.corpo.velocityAtPoint(p);
      if (bagnate++ === 0 && this.bagnato === 0 && !this.distrutto && (-v.y > a.regge || Math.hypot(v.x, v.z) > a.reggeAvanti)) this.rompi('acqua');
      // con la pancia intera a metà regge tutto il peso; quando è piena d'acqua non regge più
      const m = this.massaAttuale / 6;
      const su = Math.max(0, m * GRAVITA * sotto * 2.6 * (1 - this.imbarcata * (this.distrutto ? 0.95 : 0.8)) - v.y * m * 2.2);
      const f = new Vector3(-v.x * m * 0.5, su, -v.z * m * 0.5);
      forza.add(f);
      momento.add(p.sub(centro).cross(f));
      sostiene += su;
    }
    this.bagnato = bagnate ? this.bagnato + dt : 0;
    this.imbarcata = limita(this.imbarcata + (bagnate ? dt / (this.distrutto ? a.affondaRotto : a.affonda) : -dt / 20), 0, 1);
    if (this.imbarcata > 0.98) this.rompi('acqua');
    return sostiene;
  }
  /** Secondi da quando la pancia tocca l'acqua, e quanta ne è entrata, da 0 a 1. */
  bagnato = 0;
  imbarcata = 0;

  private gira(dt: number): void {
    const passo = 2 * Math.PI * dt * this.motore.giri;
    this.fase = (this.fase + (this.dati.volo.giri / 60) * passo) % (2 * Math.PI * 1000);
    this.faseCoda = (this.faseCoda + ((this.dati.volo.coda?.giri ?? 0) / 60) * passo) % (2 * Math.PI * 1000);
  }

  /** Decolli e atterraggi: il voto dipende dalla velocità contro il suolo al primo contatto. */
  private terra(dt: number, contatto: boolean, velocita: number): void {
    if (!contatto) {
      this.toccaDa = 0;
      if (this.inAria < 0.6 && this.inAria + dt >= 0.6) this.eventi.push({ tipo: 'decollo' });
      this.inAria += dt;
      return;
    }
    if (this.inAria >= 0.6 && !this.distrutto) this.impatto(velocita, true);
    this.inAria = 0;
    this.toccaDa += dt;
  }

  private impatto(velocita: number, ruote: boolean): void {
    const a = CONFIG.volo.atterraggio;
    if (this.distrutto || (!ruote && velocita < a.perfetto)) return;
    if (velocita > a.danni) return this.rompi('schianto');
    const voto: Voto = velocita <= a.perfetto ? 'perfetto' : velocita <= a.duro ? 'duro' : 'danni';
    if (voto === 'danni') this.motore.salute = Math.max(0.6, this.motore.salute - 0.15);
    this.eventi.push({ tipo: 'atterraggio', voto, velocita: Math.max(0, velocita) });
  }

  private rompi(causa: 'schianto' | 'pale' | 'acqua'): void {
    if (this.distrutto) return;
    this.distrutto = true;
    this.motore.spegni();
    this.eventi.push({ tipo: 'incidente', causa });
  }

  /** Dopo il passo del mondo: urti della fusoliera e delle pale. */
  dopo(dt: number): void {
    this.scia.aggiorna(this);
    if (this.parcheggiato) return;
    const v = this.corpo.linvel();
    const colpo = Math.hypot(v.x - this.attesa.x, v.y - this.attesa.y, v.z - this.attesa.z);
    this.urto = this.urto * Math.exp(-dt / 0.08) + (colpo > 0.02 ? colpo : 0);
    if (this.urto > CONFIG.volo.atterraggio.perfetto) {
      this.impatto(this.urto, false);
      if (this.urto < CONFIG.volo.atterraggio.danni) this.urto = 0;
    }
    // le pale contro terreno, alberi ed edifici: basta controllare 30 volte al secondo
    if (!this.distrutto && this.passi % 4 === 0 && this.giri > 0.15) {
      const t = this.corpo.translation();
      const q = this.corpo.rotation();
      const rot = new Quaternion(q.x, q.y, q.z, q.w);
      const pos = new Vector3(t.x, t.y, t.z);
      const tocca = (centro: Vector3, raggio: number, giro: Quaternion) => this.mondo.tocca(centro.applyQuaternion(rot).add(pos), rot.clone().multiply(giro), raggio, this.corpo);
      let colpito = this.rotori.some((r) => tocca(r.centro.clone(), r.raggio, new Quaternion().setFromEuler(new Euler(-r.albero - r.disco.avanti, 0, -r.disco.destra))));
      const coda = this.dati.volo.coda;
      const { acqua } = this.mondo;
      if (!colpito && acqua && t.y < (acqua(t.x, t.z) ?? -Infinity) + 12) {
        // la punta più bassa di ogni disco contro la superficie
        const inAcqua = this.rotori.some((r) => {
          const giu = new Quaternion().setFromEuler(new Euler(-r.albero - r.disco.avanti, 0, -r.disco.destra)).premultiply(rot);
          const n = new Vector3(0, 1, 0).applyQuaternion(giu);
          const largo = Math.hypot(n.x, n.z);
          const punta = r.centro.clone().applyQuaternion(rot).add(pos).add(new Vector3(n.x * n.y, -largo * largo, n.z * n.y).multiplyScalar(r.raggio / Math.max(largo, 1e-3)));
          return punta.y < (acqua(punta.x, punta.z) ?? -Infinity);
        });
        if (inAcqua) return this.rompi('acqua'), void (this.adesso = this.posa());
      }
      if (!colpito && coda) colpito = tocca(new Vector3(...coda.centro), coda.raggio, new Quaternion().setFromEuler(new Euler(0, 0, Math.PI / 2)));
      if (colpito) this.rompi('pale');
    }
    this.adesso = this.posa();
  }

  libera(): void {
    this.mondo.rapier.removeRigidBody(this.corpo);
  }
}
