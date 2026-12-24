import * as THREE from 'three/webgpu';
import { atan, color, cos, float, fract, max, mix, positionLocal, positionViewDirection, pow, sin, smoothstep, transformNormalToView, uniform, varying, vec3 } from 'three/tsl';
import { CONFIG } from '../config';
import { gradino, limita } from '../physics/numeri';
import type { DiscoOmbra } from '../fx/ombre';
import { allinea, fase as avanti, piegaPala } from './impianti';

/** Assetto del disco di un rotore, come lo calcola la fisica. */
export interface AssettoDisco {
  avanti: number;
  destra: number;
  /** Spinta rispetto alla massima. */
  carico: number;
  /** Passo collettivo delle pale: 0 = minimo, 1 = massimo. */
  passo: number;
}

/** Piatto oscillante con le sue aste: gira con il mozzo, sale e si inclina quanto serve per dare il passo alle pale. */
export interface Piatto {
  nodo: THREE.Object3D;
  riposo: THREE.Quaternion;
  posizione: THREE.Vector3;
}

export interface Pala {
  nodo: THREE.Object3D;
  riposo: THREE.Quaternion;
  direzione: THREE.Vector3;
}

const SU = new THREE.Vector3(0, 1, 0);
/** Il rotore di coda gira attorno all'asse X. */
const DI_FIANCO = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);

/**
 * I bulloni all'attacco delle pale sono dentro il pezzo del mozzo: quando le pale diventano un disco resterebbero sospesi nell'aria.
 * Li mette in fondo all'elenco dei triangoli e restituisce quanti indici disegnare per lasciarli fuori.
 */
export function bulloniInFondo(g: THREE.BufferGeometry, distanza: (p: THREE.Vector3) => number, oltre: number): number {
  const indice = g.getIndex();
  if (!indice) return Infinity;
  const p = g.getAttribute('position');
  // i vertici nello stesso punto sono lo stesso pezzo, anche se hanno normali diverse
  const padre = new Int32Array(p.count);
  const primo = new Map<string, number>();
  const v = new THREE.Vector3();
  const lontano = Float32Array.from({ length: p.count }, (_, i) => distanza(v.fromBufferAttribute(p, i)));
  if (!lontano.some((d) => d > oltre)) return indice.count;
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(5)},${p.getY(i).toFixed(5)},${p.getZ(i).toFixed(5)}`;
    const gia = primo.get(k);
    if (gia === undefined) primo.set(k, i);
    padre[i] = gia ?? i;
  }
  const capo = (i: number): number => {
    while (padre[i] !== i) i = padre[i] = padre[padre[i]!]!;
    return i;
  };
  for (let t = 0; t < indice.count; t += 3) {
    const a = capo(indice.getX(t));
    for (const o of [1, 2]) padre[capo(indice.getX(t + o))] = a;
  }
  const vicino = new Map<number, number>();
  for (let i = 0; i < p.count; i++) vicino.set(capo(i), Math.min(vicino.get(capo(i)) ?? Infinity, lontano[i]!));
  const [tengo, sposto]: [number[], number[]] = [[], []];
  for (let t = 0; t < indice.count; t += 3) (vicino.get(capo(indice.getX(t)))! > oltre ? sposto : tengo).push(indice.getX(t), indice.getX(t + 1), indice.getX(t + 2));
  if (sposto.length) (indice.array as Uint16Array).set([...tengo, ...sposto]);
  return tengo.length;
}

/** Un rotore visto dagli occhi: pale ferme e pendenti, poi tese, poi disco sfocato. */
export class RotoreVisivo {
  private readonly disco: THREE.Mesh;
  private readonly fase = uniform(0);
  private readonly scia = uniform(0);
  private readonly pieno = uniform(0);
  private readonly cono = uniform(0);
  private readonly quanto = uniform(0);
  /** A regime le pale vere non si disegnano: c'è solo il disco, che ha anche la sua ombra (vedi `ombra`). */
  private soloDisco = false;
  private readonly bulloni: { forma: THREE.BufferGeometry; senza: number }[] = [];
  private nascosto = false;

  constructor(
    private readonly mozzo: THREE.Object3D,
    private readonly riposo: THREE.Quaternion,
    private readonly pale: Pala[],
    private readonly raggio: number,
    private readonly corda: number,
    private readonly giriMinuto: number,
    /** 1 = antiorario visto dall'alto (o dal lato destro per il rotore di coda). */
    private readonly senso: 1 | -1,
    private readonly coda = false,
    /** Distanza dal centro della cerniera su cui la pala si alza e si abbassa. */
    private readonly battimento = 0,
    private readonly piatto: Piatto | null = null,
  ) {
    this.disco = new THREE.Mesh(new THREE.RingGeometry(raggio * 0.1, raggio, 96, 8).rotateX(-Math.PI / 2), this.materiale(corda));
    this.disco.renderOrder = 5;
    this.disco.visible = false;
    this.disco.frustumCulled = false;
    this.disco.name = 'disco';
    this.disco.position.copy(mozzo.position);
    mozzo.parent!.add(this.disco);
    if (coda) return;
    mozzo.parent!.updateWorldMatrix(true, true);
    const alMozzo = mozzo.matrixWorld.clone().invert();
    mozzo.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh || pale.some((p) => p.nodo === o || p.nodo.getObjectById(o.id))) return;
      const m = alMozzo.clone().multiply(o.matrixWorld);
      const forma = (o as THREE.Mesh).geometry;
      const senza = bulloniInFondo(forma, (p) => Math.hypot(p.applyMatrix4(m).x, p.z), CONFIG.rotori.bulloni);
      if (senza < forma.getIndex()!.count) this.bulloni.push({ forma, senza });
    });
    // qualcuno è finito nella fusoliera: lì resterebbe fermo mentre le pale girano, quindi non si disegna mai
    const { bulloni } = CONFIG.rotori;
    for (const o of mozzo.parent!.children) o.traverse((q) => {
      if (!(q as THREE.Mesh).isMesh || o === mozzo || q === this.disco) return;
      const m = alMozzo.clone().multiply(q.matrixWorld);
      const forma = (q as THREE.Mesh).geometry;
      const suoi = (p: THREE.Vector3) => (Math.abs(p.applyMatrix4(m).y) < 0.2 && Math.hypot(p.x, p.z) < bulloni * 2 ? Math.hypot(p.x, p.z) : 0);
      const senza = bulloniInFondo(forma, suoi, bulloni);
      if (senza < (forma.getIndex()?.count ?? 0)) forma.setDrawRange(0, senza);
    });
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
    this.mostraPale();
    if (si) this.disco.visible = false;
  }

  /** Rimette le pale com'erano nel modello. */
  ferma(): void {
    this.mozzo.quaternion.copy(this.riposo);
    for (const p of this.pale) {
      p.nodo.quaternion.copy(p.riposo);
      p.nodo.position.set(0, 0, 0);
    }
    this.sistemaPiatto([]);
    this.aspetto(false);
    this.disco.visible = false;
  }

  /** Mette il piatto sul piano che passa per i piedi delle aste: ogni asta è lunga sempre uguale, quindi sale quanto il suo attacco sulla pala. */
  private sistemaPiatto(pale: Pala[]): void {
    const t = this.piatto;
    if (!t) return;
    const [lungo, davanti] = CONFIG.rotori.passo.asta as [number, number];
    let sale = 0;
    let x = 0;
    let z = 0;
    for (const p of pale) {
      const attacco = p.direzione.clone().multiplyScalar(lungo).addScaledVector(new THREE.Vector3().crossVectors(SU, p.direzione), this.senso * davanti);
      const q = p.nodo.quaternion.clone().multiply(p.riposo.clone().invert());
      const su = attacco.clone().applyQuaternion(q).add(p.nodo.position).y - attacco.y;
      const r2 = attacco.x ** 2 + attacco.z ** 2;
      sale += su / pale.length;
      x += (2 * su * attacco.x) / (pale.length * r2);
      z += (2 * su * attacco.z) / (pale.length * r2);
    }
    t.nodo.position.copy(t.posizione);
    t.nodo.position.y += sale;
    t.nodo.quaternion.setFromUnitVectors(SU, new THREE.Vector3(-x, 1, -z).normalize()).multiply(t.riposo);
  }

  private aspetto(soloDisco: boolean): void {
    if (soloDisco === this.soloDisco) return;
    this.soloDisco = soloDisco;
    this.mostraPale();
  }

  private mostraPale(): void {
    for (const p of this.pale) p.nodo.visible = !this.nascosto && !this.soloDisco;
    for (const b of this.bulloni) b.forma.setDrawRange(0, this.soloDisco ? b.senza : Infinity);
  }

  /** L'ombra del disco, o niente se il rotore è fermo. Da chiamare con le posizioni nel mondo già aggiornate. */
  ombra(): DiscoOmbra | null {
    if (!this.disco.visible) return null;
    const m = this.disco.matrixWorld;
    const f = this.fase.value;
    const prima = new THREE.Vector3(Math.sin(f), 0, Math.cos(f)).transformDirection(m);
    return {
      centro: new THREE.Vector3().setFromMatrixPosition(m),
      normale: new THREE.Vector3().setFromMatrixColumn(m, 1).normalize(),
      raggio: this.raggio,
      pale: this.pale.length,
      corda: this.corda,
      quanto: this.quanto.value,
      fase: Math.atan2(prima.x, prima.z),
      piano: !this.coda,
    };
  }

  /** `fase` = angolo percorso; `giri` = 1 a regime; `piega` = 0 aperto, 1 ripiegato (solo da fermo). */
  anima(fase: number, giri: number, d: AssettoDisco, piega = 0): void {
    let angolo = fase * this.senso;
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
        const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().crossVectors(p.direzione, SU), flappeggio);
        if (this.piatto) {
          // il passo ciclico precede di un quarto di giro il punto in cui la pala si alza
          const c = CONFIG.rotori.passo;
          const dopo = v.applyAxisAngle(SU, (this.senso * Math.PI) / 2);
          const passo = c.collettivo * THREE.MathUtils.DEG2RAD * limita(d.passo, -0.1, 1.1) + c.ciclico * (d.avanti * dopo.z - d.destra * dopo.x);
          q.multiply(new THREE.Quaternion().setFromAxisAngle(p.direzione, this.senso * passo));
        }
        p.nodo.quaternion.copy(p.riposo).premultiply(q);
        const cerniera = p.direzione.clone().multiplyScalar(this.battimento);
        p.nodo.position.copy(cerniera).sub(cerniera.clone().applyQuaternion(q));
        if (piega > 0) this.piegaPala(p, angolo, piega);
      }
      this.sistemaPiatto(this.pale);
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
