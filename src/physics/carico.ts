import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three/webgpu';
import { CONFIG } from '../config';
import type { DatiCarico } from '../loads/dati';
import { ARIA } from './rotore';
import type { Corda } from './corda';
import { APPESI, SOLLEVABILI, type MondoFisico } from './mondo';
import { GRAVITA, gradino, limita, rumore1 } from './numeri';
import { soffioRotore } from './ventoRotore';

/** Da quanti metri sopra la superficie si lascia andare un oggetto quando lo si posa. */
export const SOPRA = 0.02;

/** Qualunque cosa si possa appendere al gancio: un oggetto oppure l'altro elicottero. */
export interface Agganciabile {
  readonly nome: string;
  readonly massa: number;
  readonly corpo: RAPIER.RigidBody;
  /** È una persona: la prende solo il verricello, e il gancio dei carichi non la vede. */
  readonly persona?: boolean;
  /** Perché adesso non si può agganciare: è il messaggio per il pilota. */
  readonly impedimento?: string | null;
  /** Punto in cui le cinghie si riuniscono sul gancio, rispetto all'oggetto. */
  readonly apice: Vector3;
  /** Dove il gancio va a prendere le cinghie quando l'oggetto è posato, rispetto all'oggetto. Se manca, l'apice. */
  anello?: Vector3;
  /** Corda a cui è appeso. */
  corda: Corda | null;
  /** Metri tra il punto più basso e la superficie sotto. */
  readonly altezza: number;
  /** Distanza del punto dalla superficie dell'oggetto. */
  distanza(p: Vector3): number;
  /** Inverso della massa che si oppone a una spinta nel punto `p` lungo `n`. */
  inversa(p: Vector3, n: Vector3): number;
  /** Tiro della corda in questo passo, applicato nel punto `p`. */
  tira(f: Vector3, p: Vector3): void;
  sospendi(c: Corda | null): void;
  /** Lasciato in corsa a fine planata: striscia fino a fermarsi. */
  striscia?(): void;
}

const v3 = (v: { x: number; y: number; z: number }) => new Vector3(v.x, v.y, v.z);
export const rotazioneDi = (c: RAPIER.RigidBody): Quaternion => {
  const q = c.rotation();
  return new Quaternion(q.x, q.y, q.z, q.w);
};

/** Inverso della massa "sentita" spingendo un corpo rigido in un punto lungo una direzione. */
export function inversaMassa(massa: number, inerzia: readonly number[], rotazione: Quaternion, braccio: Vector3, n: Vector3): number {
  const r = braccio.clone().cross(n).applyQuaternion(rotazione.clone().invert());
  return 1 / massa + (r.x * r.x) / inerzia[0]! + (r.y * r.y) / inerzia[1]! + (r.z * r.z) / inerzia[2]!;
}

export interface PosaCarico {
  posizione: Vector3;
  rotazione: Quaternion;
}

/** Attrito con il suolo. */
const ATTRITO = 0.65;

/** Un oggetto sollevabile: peso, urti, aria, acqua e danni. */
export class Carico implements Agganciabile {
  readonly corpo: RAPIER.RigidBody;
  readonly apice: Vector3;
  anello?: Vector3;
  corda: Corda | null = null;
  altezza = 0;
  /** 1 = intatto, 0 = distrutto. */
  salute = 1;
  /** Velocità dell'ultimo urto che ha fatto danni: chi disegna la legge e la azzera. */
  colpo = 0;
  prima: PosaCarico;
  adesso: PosaCarico;
  /** Metri di scafo sott'acqua, e quanti ne ha quando galleggia fermo. */
  immersione = 0;
  readonly immersioneFerma: number;

  private readonly inerzia: [number, number, number];
  private readonly scafo: RAPIER.Collider[];
  private readonly mezzi: Vector3;
  private readonly baricentro: Vector3;
  private readonly forza = new Vector3();
  private readonly momento = new Vector3();
  private readonly attesa = new Vector3();
  private readonly acquaPrima: (number | null)[] = Array(8).fill(null);
  /** Velocità persa toccando qualcosa in questo istante, in m/s: si spegne in un decimo di secondo. */
  urto = 0;
  private tempo: number;
  /** Secondi da quando è stato messo lì: nei primi istanti si assesta di qualche centimetro. */
  messoDa = 0;
  private riposa = false;
  /** Secondi in cui striscia ancora sulla base dopo una planata: vedi `striscia`. */
  private strisciata = 0;

  constructor(private readonly mondo: MondoFisico, readonly id: string, readonly dati: DatiCarico) {
    this.corpo = mondo.rapier.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setAngularDamping(0.1));
    const alto = new Vector3();
    this.scafo = dati.scafo.map((s) => {
      alto.max(new Vector3(Math.abs(s.centro[0]) + s.mezzi[0], s.centro[1] + s.mezzi[1], Math.abs(s.centro[2]) + s.mezzi[2]));
      return mondo.rapier.createCollider(RAPIER.ColliderDesc.cuboid(...s.mezzi).setTranslation(...s.centro).setDensity(0).setFriction(ATTRITO).setRestitution(0.08).setCollisionGroups(SOLLEVABILI), this.corpo);
    });
    this.mezzi = new Vector3(alto.x, alto.y / 2, alto.z);
    this.baricentro = new Vector3(0, dati.baricentro, 0);
    this.apice = new Vector3(0, dati.apice, 0);
    const [a, b, c] = [2 * alto.x, alto.y, 2 * alto.z];
    const m = dati.massa / 12;
    this.inerzia = [m * (b * b + c * c), m * (a * a + c * c), m * (a * a + b * b)];
    this.corpo.setAdditionalMassProperties(dati.massa, this.baricentro, { x: this.inerzia[0], y: this.inerzia[1], z: this.inerzia[2] }, { x: 0, y: 0, z: 0, w: 1 }, true);
    this.immersioneFerma = (dati.massa / dati.volume) * alto.y;
    this.tempo = dati.massa % 97;
    this.prima = this.adesso = this.posa();
    mondo.carichi.add(this);
  }

  get nome(): string {
    return this.dati.nome;
  }

  get massa(): number {
    return this.dati.massa;
  }

  /** Appoggiato e immobile: non serve calcolare nulla. */
  get fermo(): boolean {
    return this.riposa;
  }

  private posa(): PosaCarico {
    return { posizione: v3(this.corpo.translation()), rotazione: rotazioneDi(this.corpo) };
  }

  /** Lo posa in un punto, sopra il terreno o a una quota data. `rotazione` = prua in gradi oppure assetto completo. */
  metti(p: { x: number; z: number }, quota?: number, rotazione: number | Quaternion = 0): void {
    const q = typeof rotazione === 'number' ? new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (-rotazione * Math.PI) / 180) : rotazione;
    this.corpo.setTranslation({ x: p.x, y: quota ?? this.mondo.appoggio(p.x, p.z, this.corpo).quota + SOPRA, z: p.z }, true);
    this.corpo.setRotation(q, true);
    this.corpo.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.corpo.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.salute = 1;
    this.urto = this.colpo = this.messoDa = 0;
    this.riposa = false;
    this.finisciStriscia();
    this.prima = this.adesso = this.posa();
    // i raggi vedono i nuovi posti solo dopo un aggiornamento
    this.mondo.rapier.propagateModifiedBodyPositionsToColliders();
  }

  /** Lo appende subito alla corda, fermo, con la corda inclinata di tot gradi verso est. */
  appendi(c: Corda, gradi = 0): void {
    const a = (gradi * Math.PI) / 180;
    const giu = new Vector3(Math.sin(a), -Math.cos(a), 0);
    const q = new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), giu);
    const cima = c.alto.clone().addScaledVector(giu, c.lunghezza);
    const p = cima.sub(this.apice.clone().applyQuaternion(q));
    this.metti(p, p.y, q);
    c.appendi(this);
  }

  distanza(p: Vector3): number {
    let vicino = Infinity;
    for (const s of this.scafo) {
      const t = s.projectPoint(p, true);
      if (t) vicino = Math.min(vicino, Math.hypot(t.point.x - p.x, t.point.y - p.y, t.point.z - p.z));
    }
    return vicino;
  }

  inversa(p: Vector3, n: Vector3): number {
    return inversaMassa(this.massa, this.inerzia, rotazioneDi(this.corpo), p.clone().sub(this.centro()), n);
  }

  private centro(): Vector3 {
    return v3(this.corpo.worldCom());
  }

  tira(f: Vector3, p: Vector3): void {
    this.forza.add(f);
    this.momento.add(p.clone().sub(this.centro()).cross(f));
  }

  /** Planando a motori spenti si arriva a terra in corsa: se la discesa è giusta il carico striscia sulla base e si ferma da solo. */
  striscia(): void {
    const s = CONFIG.carichi.striscia;
    if (-this.corpo.linvel().y > s.discesa) return;
    this.strisciata = s.secondi;
    for (const x of this.scafo) x.setFriction(s.attrito);
  }

  private finisciStriscia(): void {
    if (this.strisciata === 0) return;
    this.strisciata = 0;
    for (const x of this.scafo) x.setFriction(ATTRITO);
  }

  sospendi(c: Corda | null): void {
    if (c) this.finisciStriscia();
    this.corda = c;
    for (const s of this.scafo) s.setCollisionGroups(c ? APPESI : SOLLEVABILI);
    this.corpo.enableCcd(true);
    this.corpo.wakeUp();
    this.riposa = false;
  }

  /** Aria, soffio del rotore e acqua. Il tiro della corda è già stato aggiunto con `tira`. */
  passo(dt: number): void {
    this.prima = this.adesso;
    const c = this.corpo;
    if (!this.corda && c.isSleeping()) {
      this.riposa = true;
      this.forza.set(0, 0, 0);
      this.momento.set(0, 0, 0);
      return;
    }
    this.riposa = false;
    this.tempo += dt;
    this.messoDa += dt;
    const volo = this.corda?.volo ?? null;
    const v = v3(c.linvel());
    const q = rotazioneDi(c);
    const inversa = q.clone().invert();
    const centro = this.centro();
    const w = v3(c.angvel()).applyQuaternion(inversa);

    // --- aria: vento, velocità e soffio del rotore quando la corda è corta
    const aria = new Vector3();
    let soffio = 0;
    if (volo) {
      volo.vento.a(centro, volo.tempo, this.mondo.rilievo, aria);
      soffio = soffioRotore(volo, centro) * CONFIG.carichi.soffio;
      aria.y -= soffio;
      aria.x += soffio * 0.3 * rumore1(this.tempo * 0.7, 501);
      aria.z += soffio * 0.3 * rumore1(this.tempo * 0.7, 502);
    }
    const rel = aria.sub(v).applyQuaternion(inversa);
    const veloce = rel.length();
    if (veloce > 1) {
      const m = this.mezzi;
      const k = 0.5 * ARIA * this.dati.resistenza * veloce * 4;
      const spinge = new Vector3(rel.x * m.y * m.z, rel.y * m.x * m.z, rel.z * m.x * m.y).multiplyScalar(k);
      if (!this.corda) spinge.clampLength(0, this.massa * GRAVITA * 1.5);
      this.forza.add(spinge.applyQuaternion(q));
      // le raffiche lo fanno girare piano su se stesso
      if (this.corda) this.momento.y += CONFIG.carichi.gira * k * veloce * m.y * m.z * m.z * 0.05 * (rumore1(this.tempo * 0.13, 503) + 0.35);
    }
    if (this.corda) {
      const freno = CONFIG.carichi.frenaGiro;
      this.momento.add(new Vector3(-w.x * this.inerzia[0] * freno * 3, -w.y * this.inerzia[1] * freno, -w.z * this.inerzia[2] * freno * 3).applyQuaternion(q));
    }
    if (this.strisciata > 0) {
      this.strisciata = Math.max(1e-6, this.strisciata - dt);
      if (this.strisciata < 0.01 || Math.hypot(v.x, v.y, v.z) < 0.4) this.finisciStriscia();
      else {
        // la base larga lo tiene dritto: spinge verso il verticale e smorza, senza toccare la prua
        const k = CONFIG.carichi.striscia.dritto;
        const su = new Vector3(0, 1, 0).applyQuaternion(inversa);
        const e = new Vector3(0, 1, 0).cross(su);
        this.momento.add(new Vector3((e.x * k * k - w.x * 2 * k) * this.inerzia[0], 0, (e.z * k * k - w.z * 2 * k) * this.inerzia[2]).applyQuaternion(q));
      }
    }
    this.acqua(dt, q);

    c.resetForces(false);
    c.resetTorques(false);
    c.addForce(this.forza, true);
    c.addTorque(this.momento, true);
    this.attesa.copy(v).addScaledVector(this.forza, dt / this.massa);
    this.attesa.y -= GRAVITA * dt;
    this.forza.set(0, 0, 0);
    this.momento.set(0, 0, 0);
  }

  /** Otto colonnine d'acqua spostata: galleggia dritto, segue le onde e fa resistenza. */
  private acqua(dt: number, q: Quaternion): void {
    const { acqua } = this.mondo;
    if (!acqua) return;
    const p0 = v3(this.corpo.translation());
    const alto = this.mezzi.y * 2;
    const volume = this.dati.volume / 8;
    let sotto = 0;
    let bagnate = 0;
    for (let i = 0; i < 8; i++) {
      const p = new Vector3(((i & 1) * 2 - 1) * this.mezzi.x * 0.7, 0, (((i >> 1) & 3) / 3 - 0.5) * this.mezzi.z * 1.7).applyQuaternion(q).add(p0);
      const livello = acqua(p.x, p.z);
      const prima = this.acquaPrima[i] ?? null;
      this.acquaPrima[i] = livello;
      if (livello === null) continue;
      const parte = limita((livello - p.y) / alto, 0, 1);
      sotto += livello - p.y;
      if (parte <= 0) continue;
      bagnate++;
      const vp = v3(this.corpo.velocityAtPoint(p));
      const sale = prima === null ? 0 : limita((livello - prima) / dt, -5, 5);
      const m = this.massa / 8;
      const presa = gradino(parte * alto, 0, 0.12);
      const f = new Vector3(-vp.x * m * 0.6 * presa, volume * GRAVITA * parte - (vp.y - sale) * m * 3 * presa, -vp.z * m * 0.6 * presa);
      this.tira(f, p);
    }
    this.immersione = bagnate ? sotto / 8 : 0;
  }

  dopo(dt: number): void {
    if (this.riposa) return;
    const v = this.corpo.linvel();
    // da fermo il suolo restituisce solo il peso: quello non è un urto
    // strisciando, i sobbalzi dal basso contano poco; contro un muro invece ci si fa male come sempre
    const basso = this.strisciata > 0 ? CONFIG.carichi.striscia.colpi : 1;
    const colpo = Math.hypot(v.x - this.attesa.x, (v.y - this.attesa.y) * basso, v.z - this.attesa.z) - GRAVITA * dt * 2.5;
    this.urto = this.urto * Math.exp(-dt / 0.06) + Math.max(0, colpo);
    if (this.urto > this.dati.regge) {
      this.salute = Math.max(0, this.salute - 0.4 * (this.urto / this.dati.regge - 1));
      this.colpo = Math.max(this.colpo, this.urto);
      this.urto = 0;
    }
    this.adesso = this.posa();
    if (this.corda) this.altezza = this.dalSuolo();
    // rete di sicurezza: niente può sprofondare
    const { posizione: p } = this.adesso;
    const suolo = this.mondo.rilievo.altezza(p.x, p.z);
    if (p.y < suolo - 4 || !Number.isFinite(p.y)) this.metti({ x: Number.isFinite(p.x) ? p.x : 0, z: Number.isFinite(p.z) ? p.z : 0 });
  }

  private dalSuolo(): number {
    const { posizione, rotazione } = this.adesso;
    let basso = Infinity;
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const p = new Vector3(x * this.mezzi.x, 0, z * this.mezzi.z).applyQuaternion(rotazione).add(posizione);
      basso = Math.min(basso, p.y - this.mondo.sotto(p.x, p.y + 1.5, p.z, this.corpo).quota);
    }
    return Math.max(0, basso);
  }

  libera(): void {
    this.mondo.carichi.delete(this);
    this.mondo.rapier.removeRigidBody(this.corpo);
  }
}
