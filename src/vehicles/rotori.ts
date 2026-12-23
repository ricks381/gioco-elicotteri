import * as THREE from 'three/webgpu';
import { atan, color, cos, float, fract, max, mix, positionLocal, positionViewDirection, pow, sin, smoothstep, transformNormalToView, uniform, varying, vec3 } from 'three/tsl';
import { CONFIG } from '../config';
import { gradino, limita } from '../physics/numeri';
import { allinea, fase as avanti, piegaPala } from './impianti';

/** Assetto del disco di un rotore, come lo calcola la fisica. */
export interface AssettoDisco {
  avanti: number;
  destra: number;
  /** Spinta rispetto alla massima. */
  carico: number;
}

export interface Pala {
  nodo: THREE.Object3D;
  riposo: THREE.Quaternion;
  direzione: THREE.Vector3;
}

const SU = new THREE.Vector3(0, 1, 0);
/** Il rotore di coda gira attorno all'asse X. */
const DI_FIANCO = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);

/** Materiale che non si vede ma fa ombra: sostituisce le pale quando girano veloci. */
const FANTASMA = new THREE.MeshStandardNodeMaterial({ colorWrite: false, depthWrite: false });

/** Un rotore visto dagli occhi: pale ferme e pendenti, poi tese, poi disco sfocato. */
export class RotoreVisivo {
  /** Sfasamento aggiunto al modello, per ingranare i due rotori del Chinook. */
  sfasamento = 0;
  private readonly disco: THREE.Mesh;
  private readonly fase = uniform(0);
  private readonly scia = uniform(0);
  private readonly pieno = uniform(0);
  private readonly cono = uniform(0);
  private readonly quanto = uniform(0);
  private readonly mesh: { mesh: THREE.Mesh; materiale: THREE.Material | THREE.Material[] }[] = [];
  private fantasma = false;
  private nascosto = false;

  constructor(
    private readonly mozzo: THREE.Object3D,
    private readonly riposo: THREE.Quaternion,
    private readonly pale: Pala[],
    private readonly raggio: number,
    corda: number,
    private readonly giriMinuto: number,
    /** 1 = antiorario visto dall'alto (o dal lato destro per il rotore di coda). */
    private readonly senso: 1 | -1,
    private readonly coda = false,
  ) {
    for (const p of pale) p.nodo.traverse((o) => o instanceof THREE.Mesh && this.mesh.push({ mesh: o, materiale: o.material }));
    this.disco = new THREE.Mesh(new THREE.RingGeometry(raggio * 0.1, raggio, 96, 8).rotateX(-Math.PI / 2), this.materiale(corda));
    this.disco.renderOrder = 5;
    this.disco.visible = false;
    this.disco.frustumCulled = false;
    this.disco.name = 'disco';
    this.disco.position.copy(mozzo.position);
    mozzo.parent!.add(this.disco);
  }

  /** Angolo della prima pala nel piano del rotore, in radianti. */
  get primaPala(): number {
    const d = this.pale[0]!.direzione;
    return this.coda ? Math.atan2(d.y, d.z) : Math.atan2(d.x, d.z);
  }

  private materiale(corda: number): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.75 });
    const r = max(positionLocal.xz.length(), 0.05);
    const passo = (2 * Math.PI) / this.pale.length;
    const theta = atan(positionLocal.x, positionLocal.z);
    // distanza angolare dalla pala più vicina, nel verso di rotazione
    const d = fract(theta.sub(this.fase).div(passo).add(0.5)).sub(0.5).mul(passo).mul(this.senso);
    const mezza = float(corda / 2).div(r);
    // la pala lascia una scia lunga quanto il giro fatto durante lo scatto
    const bordo = max(mezza.mul(0.5), 0.012);
    const settore = smoothstep(mezza.negate().sub(this.scia).sub(bordo), mezza.negate().sub(this.scia).add(bordo), d).mul(smoothstep(mezza.sub(bordo), mezza.add(bordo), d).oneMinus());
    const copertura = float(corda).div(this.scia.mul(r).add(corda));
    const uniforme = float(corda * this.pale.length).div(r.mul(2 * Math.PI)).clamp(0, 0.55);
    const punta = smoothstep(this.raggio * 0.985, this.raggio, r).oneMinus();
    const radice = smoothstep(this.raggio * 0.1, this.raggio * 0.2, r);
    // visto di taglio lo sguardo attraversa più pala: il disco si fa più scuro, non sparisce
    const normale = varying(transformNormalToView(vec3(sin(this.cono).negate().mul(sin(theta)), cos(this.cono), sin(this.cono).negate().mul(cos(theta)))));
    const spessore = float(1).div(max(normale.normalize().dot(positionViewDirection).abs(), CONFIG.rotori.taglio));
    const vista = mix(settore.mul(copertura).mul(0.95).add(uniforme.mul(0.4)), uniforme.mul(0.8), this.pieno);
    m.opacityNode = pow(vista.oneMinus(), spessore).oneMinus().mul(punta).mul(radice).mul(this.quanto);
    // un filo più chiaro in punta, come le strisce di sicurezza
    m.colorNode = mix(color(0x1b1d20), color(0x6d6a55), smoothstep(this.raggio * 0.94, this.raggio * 0.955, r).mul(smoothstep(this.raggio * 0.975, this.raggio * 0.985, r).oneMinus()));
    const s = sin(this.cono);
    m.positionNode = vec3(positionLocal.x.mul(cos(this.cono)), r.mul(s), positionLocal.z.mul(cos(this.cono)));
    return m;
  }

  /** Angolo di una pala dal muso (o dalla verticale, in coda), con il rotore girato di `angolo`. */
  private azimut(p: Pala, angolo: number): number {
    const d = p.direzione;
    return this.coda ? Math.atan2(d.y, d.z) - angolo : Math.atan2(d.x, -d.z) - angolo;
  }

  /** Gira una pala attorno alla cerniera vicino al mozzo, non attorno al centro del rotore. */
  private piegaPala(p: Pala, angolo: number, t: number): void {
    const { gira, alza, taglio } = piegaPala(this.azimut(p, angolo), t);
    const q = new THREE.Quaternion()
      .setFromAxisAngle(SU, gira)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().crossVectors(p.direzione, SU), alza))
      .multiply(new THREE.Quaternion().setFromAxisAngle(p.direzione, taglio));
    const cerniera = p.direzione.clone().multiplyScalar(CONFIG.rotori.cerniera);
    p.nodo.position.copy(cerniera).sub(cerniera.clone().applyQuaternion(q));
    p.nodo.quaternion.copy(p.riposo).premultiply(q);
  }

  nascondi(si: boolean): void {
    this.nascosto = si;
    for (const p of this.pale) p.nodo.visible = !si;
    if (si) this.disco.visible = false;
  }

  /** Rimette le pale com'erano nel modello. */
  ferma(): void {
    this.mozzo.quaternion.copy(this.riposo);
    for (const p of this.pale) {
      p.nodo.quaternion.copy(p.riposo);
      p.nodo.position.set(0, 0, 0);
    }
    this.aspetto(false);
    this.disco.visible = false;
  }

  private aspetto(fantasma: boolean): void {
    if (fantasma === this.fantasma) return;
    this.fantasma = fantasma;
    for (const { mesh, materiale } of this.mesh) mesh.material = fantasma ? FANTASMA : materiale;
  }

  /** `fase` = angolo percorso; `giri` = 1 a regime; `piega` = 0 aperto, 1 ripiegato (solo da fermo). */
  anima(fase: number, giri: number, d: AssettoDisco, piega = 0): void {
    let angolo = fase * this.senso + this.sfasamento;
    // per ripiegarsi il rotore gira piano fino ad avere le pale a X
    if (piega > 0) angolo -= allinea(this.azimut(this.pale[0]!, angolo), this.pale.length) * avanti('rotore', piega);
    const asse = this.coda ? new THREE.Vector3(1, 0, 0) : SU;
    this.mozzo.quaternion.copy(this.riposo).multiply(new THREE.Quaternion().setFromAxisAngle(asse, angolo));
    if (this.nascosto) return;

    // da ferme pendono (il modello è già così), girando si tendono e il carico le alza a cono
    const teso = gradino(giri, 0.12, 0.8);
    const cono = this.coda ? 0 : (CONFIG.rotori.pendenza * teso + CONFIG.rotori.cono * limita(d.carico, 0, 1.2) * giri * giri) * THREE.MathUtils.DEG2RAD;
    if (!this.coda) {
      const giro = new THREE.Quaternion().setFromAxisAngle(SU, angolo);
      for (const p of this.pale) {
        const v = p.direzione.clone().applyQuaternion(giro);
        const flappeggio = cono + d.avanti * v.z - d.destra * v.x;
        p.nodo.quaternion.copy(p.riposo).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().crossVectors(p.direzione, SU), flappeggio));
        p.nodo.position.set(0, 0, 0);
        if (piega > 0) this.piegaPala(p, angolo, piega);
      }
    }

    // passaggio graduale: prima le pale vere, poi anche la scia, infine solo la scia
    const c = CONFIG.rotori;
    const vede = gradino(giri, this.coda ? 0.1 : c.sfocaDa, this.coda ? 0.3 : c.sfocaA);
    this.disco.visible = vede > 0;
    this.aspetto(vede >= 1);
    if (!vede) return;
    const omega = (this.giriMinuto / 60) * 2 * Math.PI * giri;
    const passo = (2 * Math.PI) / this.pale.length;
    this.quanto.value = vede;
    this.scia.value = Math.min(omega * c.otturatore, passo * 0.8);
    this.pieno.value = this.coda ? gradino(omega * c.otturatore, passo * 0.2, passo * 0.55) : 0;
    this.fase.value = (this.primaPala + angolo) % (2 * Math.PI);
    this.cono.value = this.coda ? 0 : cono - (CONFIG.rotori.pendenza * THREE.MathUtils.DEG2RAD);
    if (this.coda) this.disco.quaternion.copy(this.riposo).multiply(DI_FIANCO);
    else this.disco.rotation.set(-d.avanti, 0, -d.destra);
  }
}
