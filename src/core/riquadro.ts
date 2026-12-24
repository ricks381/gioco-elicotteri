import * as THREE from 'three/webgpu';
import { positionGeometry, texture, uniform, uv, vec2, vec4 } from 'three/tsl';
import { CONFIG } from '../config';
import { limita } from '../physics/numeri';
import type { Corda } from '../physics/corda';
import type { Motore } from './motore';

/** Zona dello schermo occupata dal riquadro, in frazioni: angolo in alto a sinistra, larghezza e altezza. */
export interface Zona {
  x: number;
  y: number;
  l: number;
  a: number;
}

/** Vista dal gancio in un angolo dello schermo: una seconda telecamera sotto la pancia, disegnata ogni due fotogrammi. */
export class Riquadro {
  /** Dove mostrarlo; null = spento. Lo decide l'interfaccia. */
  zona: Zona | null = null;
  /** Ciò che qui non si vede o non serve (erba vista di taglio, orizzonte, gabbiani…): si salta, vale 200.000 triangoli. */
  superflui: THREE.Object3D[] = [];
  readonly camera = new THREE.PerspectiveCamera(45, 4 / 3, CONFIG.disegno.vicino, 3000);
  /**
   * Deve avere le stesse caratteristiche dell'immagine grande, spazio colore compreso: se ne cambia anche una sola,
   * Three.js butta e ricostruisce tutti i programmi della scheda video a ogni passaggio da una all'altra (sull'iPad: 2 fps).
   * Lo controlla `tools/fluido.mjs`.
   */
  private readonly immagine = new THREE.RenderTarget(4, 3, { type: THREE.HalfFloatType, samples: 4, colorSpace: THREE.LinearSRGBColorSpace });
  private readonly posto = uniform(new THREE.Vector4());
  private readonly quadro: THREE.Mesh;
  private turno = 0;
  private pronta = false;

  constructor(private readonly motore: Motore) {
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, fog: false, name: 'riquadro' });
    // un rettangolo incollato allo schermo: niente telecamera, solo la sua zona
    const p = positionGeometry.xy.mul(0.5).add(0.5);
    m.vertexNode = vec4(this.posto.xy.add(vec2(p.x, p.y).mul(this.posto.zw)).mul(2).sub(1), 0.5, 1);
    m.colorNode = texture(this.immagine.texture, vec2(uv().x, motore.webgpu ? uv().y.oneMinus() : uv().y));
    this.quadro = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
    this.quadro.frustumCulled = false;
    this.quadro.renderOrder = 1e6;
    this.quadro.visible = false;
    motore.scena.add(this.quadro);
  }

  /** Dalla pancia guarda il gancio, con il muso in alto; più la corda è lunga, più stringe. `da` è un po' più avanti dell'uscita della corda, altrimenti la si vedrebbe d'infilata. */
  static punta(camera: THREE.PerspectiveCamera, corda: Corda, da: THREE.Vector3, gancio: THREE.Vector3, prua: number, zoom = 1): number {
    camera.position.copy(da);
    const avanti = new THREE.Vector3(Math.sin(prua), 0, -Math.cos(prua));
    camera.up.copy(avanti);
    camera.lookAt(corda.riposto ? da.clone().setY(da.y - 10) : gancio);
    camera.up.set(0, 1, 0);
    const giu = Math.max(1, da.y - gancio.y + (corda.carico ? corda.carico.apice.y * 0.6 : 0));
    // una persona è piccola: al verricello si stringe di più
    const cavo = corda.tipo === 'verricello';
    const largo = cavo ? 1.5 : corda.carico ? 6.5 : 3.2;
    return limita(THREE.MathUtils.radToDeg(2 * Math.atan((largo + giu * (cavo ? 0.05 : 0.12)) / giu)) * zoom, cavo ? 5 : 14, 74);
  }

  /** Prima del disegno grande. Vero se ha disegnato anche la vista piccola. */
  disegna(corda: Corda | null, gancio: THREE.Vector3, prua: number, da: THREE.Vector3): boolean {
    const { zona } = this;
    const { renderer, scena } = this.motore;
    this.quadro.visible = false;
    if (!zona || !corda) {
      this.pronta = false;
      return false;
    }
    this.posto.value.set(zona.x, 1 - zona.y - zona.a, zona.l, zona.a);
    const { width, height } = renderer.domElement;
    const [l, a] = [Math.max(16, Math.round(zona.l * width)), Math.max(16, Math.round(zona.a * height))];
    const nuova = this.immagine.width !== l || this.immagine.height !== a;
    if (nuova) this.immagine.setSize(l, a);
    const tocca = !this.pronta || nuova || this.turno++ % 2 === 0;
    if (tocca) {
      this.camera.fov = Riquadro.punta(this.camera, corda, da, gancio, prua);
      this.camera.aspect = l / a;
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
      // le ombre sono già quelle dell'immagine grande: rifarle costerebbe il doppio
      const luci: THREE.DirectionalLight[] = [];
      if (this.pronta) scena.traverseVisible((o) => o instanceof THREE.DirectionalLight && o.castShadow && o.shadow.autoUpdate && luci.push(o));
      for (const s of luci) s.shadow.autoUpdate = false;
      const prima = renderer.getRenderTarget();
      renderer.setRenderTarget(this.immagine);
      const tolti = this.superflui.filter((o) => o.visible);
      for (const o of tolti) o.visible = false;
      renderer.render(scena, this.camera);
      for (const o of tolti) o.visible = true;
      renderer.setRenderTarget(prima);
      for (const s of luci) s.shadow.autoUpdate = true;
      this.pronta = true;
    }
    this.quadro.visible = true;
    return tocca;
  }
}
