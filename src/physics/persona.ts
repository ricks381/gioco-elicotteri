import RAPIER from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three/webgpu';
import { CONFIG } from '../config';
import type { Agganciabile } from './carico';
import { soffioRotore } from './ventoRotore';
import type { Corda } from './corda';
import { PERSONE, type MondoFisico } from './mondo';
import { ARIA } from './rotore';
import { insegui, limita, rumore1 } from './numeri';

/** Altezza dell'anello dell'imbracatura sopra i piedi, come disegnata in tools/blender/persone.py. */
export const ANELLO = 2.02;
const ALTA = 1.75;
const LARGA = 0.24;
const v3 = (v: { x: number; y: number; z: number }) => new Vector3(v.x, v.y, v.z);

/**
 * Una persona: a terra sta in piedi, al cavo del verricello pende.
 * Per la fisica non si inclina mai, così non cade; quanto pende e quanto gira lo decide chi la disegna, con `giro`.
 */
export class Persona implements Agganciabile {
  readonly nome = 'Persona';
  readonly persona = true;
  readonly massa = CONFIG.soccorso.massa;
  readonly corpo: RAPIER.RigidBody;
  readonly apice = new Vector3(0, ANELLO, 0);
  corda: Corda | null = null;
  altezza = 0;
  /** Con il giubbotto di salvataggio galleggia più in alto. */
  giubbotto = false;
  /** Prua, in radianti in senso orario visti da sopra, e velocità con cui gira. */
  giro = 0;
  gira = 0;
  prima: { posizione: Vector3; giro: number };
  adesso: { posizione: Vector3; giro: number };
  private readonly forza = new Vector3();
  private tempo = 0;

  constructor(private readonly mondo: MondoFisico) {
    this.corpo = mondo.rapier.createRigidBody(RAPIER.RigidBodyDesc.dynamic().lockRotations().setLinearDamping(0.05));
    mondo.rapier.createCollider(RAPIER.ColliderDesc.capsule(ALTA / 2 - LARGA, LARGA).setTranslation(0, ALTA / 2, 0).setMass(this.massa).setFriction(1).setCollisionGroups(PERSONE), this.corpo);
    this.prima = this.adesso = this.posa();
  }

  private posa(): { posizione: Vector3; giro: number } {
    return { posizione: v3(this.corpo.translation()), giro: this.giro };
  }

  /** In piedi in un punto, voltata verso `prua` (radianti in senso orario da nord). */
  metti(x: number, z: number, prua: number, sopra = 2000): void {
    this.corpo.setEnabled(true);
    this.corpo.setTranslation({ x, y: this.mondo.sotto(x, sopra, z, this.corpo).quota + 0.01, z }, true);
    this.corpo.setLinvel({ x: 0, y: 0, z: 0 }, true);
    // in acqua comincia già a galla, non in piedi sulla superficie
    const livello = this.mondo.acqua?.(x, z) ?? null;
    if (livello !== null && livello - this.mondo.rilievo.altezza(x, z) > ALTA) this.corpo.setTranslation({ x, y: livello - CONFIG.soccorso.immersa[this.giubbotto ? 1 : 0]!, z }, true);
    this.livello = livello;
    this.giro = prua;
    this.gira = 0;
    this.prima = this.adesso = this.posa();
    this.mondo.carichi.add(this);
  }

  /** A bordo non c'è più niente da calcolare. */
  togli(): void {
    this.mondo.carichi.delete(this);
    this.corpo.setEnabled(false);
  }

  distanza(p: Vector3): number {
    const t = v3(this.corpo.translation());
    return Math.max(0, p.distanceTo(t.setY(limita(p.y, t.y + LARGA, t.y + ALTA - LARGA))) - LARGA);
  }

  inversa(): number {
    return 1 / this.massa;
  }

  tira(f: Vector3): void {
    this.forza.add(f);
  }

  sospendi(c: Corda | null): void {
    this.corda = c;
    this.corpo.wakeUp();
  }

  /** In acqua resta a galla con la testa fuori. */
  private nuota(dt: number): void {
    const p = this.corpo.translation();
    const livello = this.mondo.acqua?.(p.x, p.z) ?? null;
    const sotto = livello === null ? 0 : livello - p.y;
    this.inAcqua = sotto > 0.4;
    if (sotto <= 0) {
      this.livello = null;
      return;
    }
    const v = this.corpo.linvel();
    const m = this.massa;
    // sale e scende con l'onda, non contro
    const sale = this.livello === null ? 0 : limita((livello! - this.livello) / dt, -3, 3);
    this.livello = livello;
    this.forza.add(new Vector3(-v.x * m * 0.8, m * 9.81 * Math.min(1.25, sotto / (this.giubbotto ? CONFIG.soccorso.immersa[1]! : CONFIG.soccorso.immersa[0]!)) - (v.y - sale) * m * 2.5, -v.z * m * 0.8));
  }
  inAcqua = false;
  private livello: number | null = null;

  /** `verso` = prua a cui l'addetto la fa voltare quando è quasi arrivata; altrimenti gira piano da sola. */
  passo(dt: number, verso: number | null): void {
    this.prima = this.adesso;
    const c = this.corpo;
    if (!c.isEnabled()) return;
    if (!this.corda && c.isSleeping() && !this.inAcqua) return;
    this.nuota(dt);
    const volo = this.corda?.volo;
    if (volo) {
      this.tempo += dt;
      const p = v3(c.translation()).setY(c.translation().y + 1);
      const aria = volo.vento.a(p, volo.tempo, this.mondo.rilievo, new Vector3());
      aria.y -= soffioRotore(volo, p) * CONFIG.carichi.soffio;
      const rel = aria.sub(v3(c.linvel()));
      this.forza.add(rel.multiplyScalar(0.5 * ARIA * 0.75 * rel.length()));
      if (this.altezza > 0.15) {
        const scarto = verso === null ? 0 : Math.atan2(Math.sin(verso - this.giro), Math.cos(verso - this.giro));
        const vuole = verso === null ? CONFIG.soccorso.gira * (0.75 + 0.5 * rumore1(this.tempo * 0.11, 541)) : limita(scarto * 1.6, -1.1, 1.1);
        this.gira = insegui(this.gira, vuole, verso === null ? 1.4 : 0.35, dt);
      } else this.gira = insegui(this.gira, 0, 0.15, dt);
      this.giro += this.gira * dt;
    } else this.gira = 0;
    c.resetForces(false);
    c.addForce(this.forza, true);
    this.forza.set(0, 0, 0);
  }

  dopo(): void {
    if (!this.corpo.isEnabled()) return;
    this.adesso = this.posa();
    const { posizione: p } = this.adesso;
    this.altezza = Math.max(0, p.y - this.mondo.sotto(p.x, p.y + 1.2, p.z, this.corpo).quota);
    if (!Number.isFinite(p.y) || p.y < this.mondo.rilievo.altezza(p.x, p.z) - 3) this.metti(Number.isFinite(p.x) ? p.x : 0, Number.isFinite(p.z) ? p.z : 0, this.giro);
  }
}
