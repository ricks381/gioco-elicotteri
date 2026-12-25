import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three/webgpu';
import { CONFIG } from '../config';
import type { Agganciabile } from './carico';
import { APPESI, type MondoFisico } from './mondo';
import { GRAVITA, avvicina, gradino, limita, mescola } from './numeri';
import type { Volo } from './volo';

const v3 = (v: { x: number; y: number; z: number }) => new Vector3(v.x, v.y, v.z);
const LINEARE = 0.05;

export interface PosaCorda {
  /** Punto da cui esce dall'elicottero e punto in cui finisce: il gancio, oppure l'apice delle cinghie. */
  alto: Vector3;
  basso: Vector3;
  lunghezza: number;
  /** Dove si piega sullo spigolo di un edificio, se ne ha trovato uno. */
  perno?: Vector3 | null;
}

/**
 * La corda per la fisica: un filo che tira e non spinge, con una molla vera (1,2% al peso massimo) e il suo smorzamento.
 * La forza si calcola in forma implicita, così resta stabile con un gancio da 25 kg come con 10 tonnellate.
 * Come si piega e vibra lo decide `Filo`, che serve solo all'immagine.
 */
export class Corda {
  /** Metri di corda srotolata, a riposo. 0 = tutta raccolta. */
  lunghezza = 0;
  /** Quanto si sta allungando, in m/s. */
  velocita = 0;
  /** Comando del pilota: 1 = cala, -1 = recupera. */
  comando = 0;
  /** Tiro, in newton. */
  tensione = 0;
  carico: Agganciabile | null = null;
  /** Oggetto a portata del gancio vuoto. */
  vicino: Agganciabile | null = null;
  /** Aggancio in corso: da 0 a 1. */
  presa: { chi: Agganciabile; t: number; da: Vector3 } | null = null;
  /** Dove è piegata sullo spigolo di un edificio. */
  perno: Vector3 | null = null;
  private spigolo: ReturnType<MondoFisico['spigolo']> = null;
  readonly massima: number;
  /** Peso massimo in kg. */
  readonly capacita: number;
  readonly pesoGancio: number;
  /** Con un carico appeso non si accorcia più di così. */
  readonly minima: number;
  prima: PosaCorda;
  adesso: PosaCorda;

  /** Da dove esce, rispetto all'elicottero. */
  readonly punto: Vector3;
  private readonly rapida: number;
  private readonly corpo: RAPIER.RigidBody;
  private readonly palla: RAPIER.Collider;
  private passi = 0;
  /** Ciò che questa corda ha detto all'elicottero: gancio e verricello non si pestano i piedi. */
  private mio: Volo['traino'] = null;

  constructor(readonly mondo: MondoFisico, readonly volo: Volo, readonly tipo: 'gancio' | 'verricello') {
    const c = CONFIG.corda;
    const v = volo.dati.volo;
    const cavo = tipo === 'verricello';
    this.punto = new Vector3(...(cavo && v.verricello ? v.verricello : v.corda));
    this.massima = cavo ? c.verricello.lunga : c.lunga;
    this.capacita = cavo ? c.verricello.massimo : volo.dati.reale.gancio;
    this.minima = cavo ? c.verricello.minima : c.minima;
    this.rapida = cavo ? c.verricello.velocita : c.velocita;
    this.pesoGancio = cavo ? c.verricello.pesoGancio : c.pesoGancio;
    this.corpo = mondo.rapier.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true).setAngularDamping(6).setLinearDamping(LINEARE));
    this.palla = mondo.rapier.createCollider(RAPIER.ColliderDesc.ball(0.14).setMass(this.pesoGancio).setFriction(0.9).setRestitution(0.05).setCollisionGroups(APPESI), this.corpo);
    this.corpo.setEnabled(false);
    this.prima = this.adesso = this.posa();
  }

  /** Punto da cui esce, nel mondo. */
  get alto(): Vector3 {
    const { posizione, rotazione } = this.volo.adesso;
    return this.punto.clone().applyQuaternion(rotazione).add(posizione);
  }

  /** Estremità in basso: gancio o apice delle cinghie. */
  get fine(): Vector3 {
    if (this.riposto) return this.alto;
    const k = this.carico;
    if (!k) return v3(this.corpo.translation());
    const q = k.corpo.rotation();
    return k.apice.clone().applyQuaternion(q as never).add(v3(k.corpo.translation()));
  }

  get riposto(): boolean {
    return this.lunghezza === 0;
  }

  get velocitaGancio(): Vector3 {
    return this.carico ? v3(this.carico.corpo.velocityAtPoint(this.fine)) : v3(this.corpo.linvel());
  }

  /** Allungamento elastico: 0,01 = 1%. */
  get allungamento(): number {
    return this.riposto ? 0 : Math.max(0, this.strada(this.fine) / this.lunghezza - 1);
  }

  /** Gradi tra la corda e la verticale. */
  get inclinazione(): number {
    if (this.riposto) return 0;
    const d = this.fine.sub(this.alto);
    return (Math.atan2(Math.hypot(d.x, d.z), -d.y) * 180) / Math.PI;
  }

  /** Metri tra il gancio, o il fondo del carico, e ciò che c'è sotto. */
  get altezza(): number {
    if (this.carico) return this.carico.altezza;
    const f = this.fine;
    return Math.max(0, f.y - 0.14 - this.mondo.sotto(f.x, f.y, f.z, this.corpo).quota);
  }

  /** Chili appesi rispetto al massimo. */
  get sforzo(): number {
    return this.carico ? this.carico.massa / this.capacita : 0;
  }

  /** Il carico è troppo pesante: il limitatore non lascia salire. */
  get troppo(): boolean {
    return this.sforzo > CONFIG.corda.tolleranza;
  }

  /** Metri di corda che servono per arrivare a un punto, passando dallo spigolo se è piegata. */
  private strada(basso: Vector3, perno = this.perno): number {
    return perno ? this.alto.distanceTo(perno) + perno.distanceTo(basso) : this.alto.distanceTo(basso);
  }

  private posa(): PosaCorda {
    return { alto: this.alto, basso: this.fine, lunghezza: this.lunghezza, perno: this.perno?.clone() ?? null };
  }

  /** Srotola subito tot metri, con il gancio fermo sotto l'elicottero. */
  cala(metri: number): void {
    const l = limita(metri, 0, this.massima);
    this.velocita = 0;
    if (l < 0.3) return this.raccogli();
    this.lunghezza = l;
    this.mondo.aggiorna();
    const p = this.alto;
    p.y = Math.max(p.y - l, this.mondo.sotto(p.x, p.y, p.z, this.volo.corpo).quota + 0.15);
    this.liberaGancio(p, v3(this.volo.corpo.linvel()));
    this.prima = this.adesso = this.posa();
  }

  private liberaGancio(p: Vector3, v: Vector3): void {
    this.corpo.setEnabled(true);
    this.palla.setEnabled(true);
    this.corpo.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    this.corpo.setTranslation(p, true);
    this.corpo.setLinvel(v, true);
    this.corpo.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  /** Gancio dentro, corda tutta raccolta. */
  raccogli(): void {
    this.carico?.sospendi(null);
    this.carico = this.vicino = this.presa = null;
    this.perno = this.spigolo = null;
    this.lunghezza = this.velocita = this.tensione = 0;
    this.corpo.setEnabled(false);
    this.molla();
    this.prima = this.adesso = this.posa();
  }

  /** Comincia l'aggancio: il gancio va da solo sull'attacco. Falso se la corda non ci arriva. */
  attacca(chi: Agganciabile): boolean {
    if (this.riposto || this.carico || this.presa) return false;
    if (Math.max(this.alto.distanceTo(this.presaDi(chi)), this.alto.distanceTo(this.apiceDi(chi))) > this.massima) return false;
    this.presa = { chi, t: 0, da: this.fine };
    this.corpo.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    this.palla.setEnabled(false);
    return true;
  }

  private molla(): void {
    if (this.volo.traino === this.mio) this.volo.traino = null;
    this.mio = null;
  }

  private apiceDi(k: Agganciabile, p = k.apice): Vector3 {
    return p.clone().applyQuaternion(k.corpo.rotation() as never).add(v3(k.corpo.translation()));
  }

  /** Dove il gancio va a prendere le cinghie: l'anello posato sull'oggetto. */
  private presaDi(k: Agganciabile): Vector3 {
    return this.apiceDi(k, k.anello);
  }

  /** Appende subito, senza movimento. */
  appendi(chi: Agganciabile): void {
    this.presa = this.vicino = null;
    this.perno = this.spigolo = null;
    this.carico = chi;
    chi.sospendi(this);
    this.corpo.setEnabled(false);
    // se il gancio è arrivato di lato, la corda si srotola quel che basta
    this.lunghezza = limita(Math.max(this.lunghezza, this.alto.distanceTo(this.fine) * 1.002), this.minima, this.massima * 1.02);
    this.prima = this.adesso = this.posa();
  }

  /** Sgancio immediato: il carico conserva la sua velocità. `punta` = dove si vede il gancio, che a corda lenta non è sull'apice delle cinghie. */
  sgancia(punta?: Vector3): void {
    if (this.presa) {
      this.liberaGancio(this.fine, new Vector3());
      this.presa = null;
    }
    const k = this.carico;
    if (!k) return;
    const p = punta ?? this.fine;
    const v = this.velocitaGancio;
    // la corda era tesa: si dà per rilassata, così il gancio non schizza verso le pale
    this.lunghezza = Math.min(this.massima, Math.max(this.lunghezza, this.alto.distanceTo(p)));
    this.perno = this.spigolo = null;
    k.sospendi(null);
    this.carico = null;
    this.tensione = 0;
    this.liberaGancio(p, v);
  }

  /** Va chiamato prima dei passi del carico e del volo: calcola il tiro e lo consegna ai due estremi. */
  passo(dt: number): void {
    this.prima = this.adesso;
    this.passi++;
    this.molla();
    const eraRiposta = this.riposto;
    this.srotola(dt);
    if (this.riposto) {
      this.tensione = 0;
      this.vicino = null;
      return;
    }
    if (eraRiposta) this.liberaGancio(this.alto.setY(this.alto.y - this.lunghezza), v3(this.volo.corpo.velocityAtPoint(this.alto)));
    if (this.presa && this.muoviPresa(dt)) return;
    this.tiro(dt);
    if (!this.carico && this.passi % 6 === 0) this.cerca();
  }

  private srotola(dt: number): void {
    const c = CONFIG.corda;
    const peso = this.tensione / (this.capacita * GRAVITA);
    let meta = this.presa ? 0 : limita(this.comando, -1, 1) * this.rapida * mescola(1, c.lentaConPeso, limita(peso, 0, 1));
    // il motorino non ce la fa a tirare su più del massimo
    if (meta < 0 && peso > 1.15) meta = 0;
    const minimo = this.carico ? Math.min(this.minima, this.lunghezza) : 0;
    const resta = meta > 0 ? this.massima - this.lunghezza : this.lunghezza - minimo;
    const frena = Math.sqrt(2 * c.rampa * 0.9 * Math.max(0, resta));
    meta = limita(meta, -frena, frena);
    if (this.riposto && meta <= 0) {
      this.velocita = 0;
      return;
    }
    this.velocita = avvicina(this.velocita, meta, c.rampa * dt);
    this.lunghezza = limita(this.lunghezza + this.velocita * dt, minimo, this.massima * 1.02);
    if (this.carico || this.presa) return;
    if (this.velocita <= 0 && this.lunghezza < 0.05) this.raccogli();
  }

  /** Il gancio si avvicina all'attacco con un movimento morbido. Vero finché dura. */
  private muoviPresa(dt: number): boolean {
    const p = this.presa!;
    p.t = Math.min(1, p.t + dt / CONFIG.corda.tempoAggancio);
    const meta = this.presaDi(p.chi);
    this.lunghezza = limita(Math.max(this.lunghezza, this.alto.distanceTo(this.fine) * 1.004), 0, this.massima * 1.02);
    this.corpo.setNextKinematicTranslation(p.da.clone().lerp(meta, gradino(p.t, 0, 1)));
    this.tensione = 0;
    if (p.t < 1) return true;
    this.appendi(p.chi);
    return true;
  }

  /**
   * Corda tesa contro lo spigolo di un edificio: si piega lì, e da lì tira i due estremi. Un solo spigolo alla volta.
   * Si piega solo quando lo sfiora, e si stacca quando la linea dritta torna libera: in tutti e due i momenti la strada più corta
   * è uguale a quella dritta, quindi il tiro non fa salti.
   */
  private piega(alto: Vector3, basso: Vector3): void {
    if (!this.carico || this.tipo !== 'gancio') return void (this.perno = this.spigolo = null);
    if (this.passi % 2 === 0) {
      if (this.spigolo && !this.mondo.attraversa(alto, basso, this.spigolo.edificio)) this.perno = this.spigolo = null;
      if (!this.spigolo && this.tensione > 0) {
        this.spigolo = this.mondo.spigolo(alto, basso);
        if (this.spigolo && this.strada(basso, this.scivola(alto, basso)) - alto.distanceTo(basso) > CONFIG.corda.spigolo) this.spigolo = null;
      }
    }
    this.perno = this.spigolo ? this.scivola(alto, basso) : null;
  }

  /** Il punto dello spigolo da cui la corda fa meno strada: è lì che scivola da sola. */
  private scivola(alto: Vector3, basso: Vector3): Vector3 {
    const { punto, verso } = this.spigolo!;
    const [a, b] = [alto, basso].map((p) => {
      const r = p.clone().sub(punto);
      const t = r.dot(verso);
      return { t, d: r.addScaledVector(verso, -t).length() };
    }) as [{ t: number; d: number }, { t: number; d: number }];
    return punto.clone().addScaledVector(verso, (a.t * b.d + b.t * a.d) / Math.max(a.d + b.d, 1e-3));
  }

  private tiro(dt: number): void {
    const k = this.carico;
    const alto = this.alto;
    const basso = this.fine;
    this.piega(alto, basso);
    const { perno } = this;
    // `n` e `su` = da che parte tira in basso e in alto: opposti, se la corda è dritta
    const n = (perno ?? alto).clone().sub(basso);
    const ultimo = n.length();
    const d = this.strada(basso);
    this.tensione = 0;
    const appeso = { massa: (k?.massa ?? 0) + this.pesoGancio, altezza: k ? this.altezza : null, sotto: (perno ? alto.y - basso.y : d) + (k ? k.apice.y : 0), troppo: this.troppo, capacita: this.capacita, tiro: 0 };
    const su = new Vector3();
    if (ultimo > 1e-3) {
      n.divideScalar(ultimo);
      if (perno) su.copy(alto).sub(perno).normalize();
      else su.copy(n);
      const vAlto = v3(this.volo.corpo.velocityAtPoint(alto));
      const vBasso = k ? v3(k.corpo.velocityAtPoint(basso)) : v3(this.corpo.linvel());
      const senso = vAlto.dot(su) - vBasso.dot(n) - this.velocita + GRAVITA * dt * n.y;
      const oltre = d - this.lunghezza;
      if (oltre + dt * senso > 0) {
        const inversa = this.volo.inversa(alto, su) + (k ? k.inversa(basso, n) : 1 / this.pesoGancio);
        const c = CONFIG.corda;
        const molla = (this.capacita * GRAVITA) / c.cede / Math.max(this.lunghezza, 0.8);
        const freno = 2 * c.smorza * Math.sqrt(molla / inversa);
        this.tensione = Math.max(0, (molla * (oltre + dt * senso) + freno * senso) / (1 + dt * (molla * dt + freno) * inversa));
      }
    }
    const forza = n.clone().multiplyScalar(this.tensione);
    this.volo.tira(su.multiplyScalar(-this.tensione), alto);
    appeso.tiro = this.tensione / GRAVITA;
    this.volo.traino = this.mio = appeso;
    // aiuto dell'assistita: l'oscillazione rispetto all'elicottero si spegne da sola
    const aiuto = new Vector3();
    if (this.tensione > 0 && !perno && (this.volo.controllo.modalita === 'assistita' || this.volo.comandi.hovering)) {
      const massa = k?.massa ?? this.pesoGancio;
      const v = k ? v3(k.corpo.linvel()) : v3(this.corpo.linvel());
      const w = Math.sqrt(GRAVITA / Math.max(d + (k ? k.apice.y / 2 : 0), 1));
      const smorza = -Math.log(CONFIG.corda.restaAssistita) / Math.PI;
      const e = this.volo.letture.velocita;
      aiuto.set(e.x - v.x, 0, e.z - v.z).multiplyScalar(massa * smorza * w).clampLength(0, massa * 1.2);
    }
    if (k) {
      k.tira(forza, basso);
      if (aiuto.lengthSq()) k.tira(aiuto, v3(k.corpo.worldCom()));
    } else {
      const v = this.corpo.linvel();
      const w = this.volo.letture.vento;
      this.corpo.resetForces(false);
      const veloce = Math.hypot(v.x - w.x, v.y, v.z - w.z);
      this.corpo.addForce(forza.add(aiuto).add(new Vector3(w.x - v.x, -v.y, w.z - v.z).multiplyScalar(0.03 * veloce)), true);
    }
  }

  /** Oggetto più vicino al gancio, entro la portata. */
  private cerca(): void {
    const p = this.fine;
    let meglio: number = CONFIG.corda.portata;
    this.vicino = null;
    for (const k of this.mondo.carichi) {
      if (k.corda || !!k.persona !== (this.tipo === 'verricello') || k.corpo.handle === this.volo.corpo.handle) continue;
      // ciò che sta precipitando non si riprende al volo
      if (k.corpo.linvel().y < -CONFIG.corda.cade) continue;
      const d = k.distanza(p);
      if (d < meglio) {
        meglio = d;
        this.vicino = k;
      }
    }
  }

  dopo(_dt: number): void {
    this.adesso = this.posa();
  }

  libera(): void {
    this.raccogli();
    this.mondo.rapier.removeCollider(this.palla, false);
    this.mondo.rapier.removeRigidBody(this.corpo);
  }
}
