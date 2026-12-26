import * as THREE from 'three/webgpu';
import { positionGeometry, texture, uniform, uv, vec2, vec4 } from 'three/tsl';
import { CONFIG } from '../config';
import { vedeTutto } from '../fx/ombre';
import { presenze } from '../world/presenze';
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

/** Lo sguardo verso il basso arriva fuori da una mappa larga `lato` metri, centrata nell'origine? Si guardano i quattro angoli dell'immagine, fino alla quota del mare. */
export function vedeOltre(camera: THREE.PerspectiveCamera, lato: number): boolean {
  const { position: p } = camera;
  return [[-1, -1], [1, -1], [-1, 1], [1, 1]].some(([x, y]) => {
    const v = new THREE.Vector3(x, y, 0.5).unproject(camera).sub(p);
    if (v.y >= 0) return true;
    p.y > 0 ? v.multiplyScalar(-p.y / v.y) : v.set(0, 0, 0);
    return Math.max(Math.abs(p.x + v.x), Math.abs(p.z + v.z)) > lato / 2;
  });
}

/** Da qui si vede solo terra asciutta? Si guarda il suolo sotto l'inquadratura, a quadretti, con un margine attorno. */
export function soloTerra(camera: THREE.PerspectiveCamera, altezza: (x: number, z: number) => number): boolean {
  const { position: p } = camera;
  const v = new THREE.Vector3();
  const lati = [Infinity, -Infinity, Infinity, -Infinity] as [number, number, number, number];
  for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
    v.set(x, y, 0.5).unproject(camera).sub(p);
    if (v.y >= 0 || p.y <= 0) return false;
    v.multiplyScalar(-p.y / v.y);
    if (v.length() > 900) return false;
    lati[0] = Math.min(lati[0], p.x + v.x);
    lati[1] = Math.max(lati[1], p.x + v.x);
    lati[2] = Math.min(lati[2], p.z + v.z);
    lati[3] = Math.max(lati[3], p.z + v.z);
  }
  const [x0, x1, z0, z1] = [lati[0] - 10, lati[1] + 10, lati[2] - 10, lati[3] + 10];
  const n = 9;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) if (altezza(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * j) / n) < 2.5) return false;
  return true;
}

/** Vista dal gancio in un angolo dello schermo: una seconda telecamera sotto la pancia, disegnata ogni due fotogrammi. */
export class Riquadro {
  /** Dove mostrarlo; null = spento. Lo decide l'interfaccia. */
  zona: Zona | null = null;
  /** Ciò che qui non si vede o non serve (erba vista di taglio, gabbiani…): si salta. Con l'orizzonte vale 200.000 triangoli. */
  superflui: THREE.Object3D[] = [];
  /** Il terreno oltre la mappa, larga `lato` metri: si disegna solo se da qui si vede, altrimenti sul bordo ci sarebbe un buco nero. */
  orizzonte: { terra: THREE.Object3D; lato: number } | null = null;
  /** Il mare, e la quota del suolo in un punto: sopra la terraferma si salta. */
  mare: { acqua: THREE.Object3D; altezza: (x: number, z: number) => number } | null = null;
  readonly camera = new THREE.PerspectiveCamera(45, 4 / 3, CONFIG.disegno.vicino, 3000);
  /**
   * Deve avere le stesse caratteristiche dell'immagine grande, spazio colore compreso: se ne cambia anche una sola,
   * Three.js butta e ricostruisce tutti i programmi della scheda video a ogni passaggio da una all'altra (sull'iPad: 2 fps).
   * Lo controlla `tools/fluido.mjs`.
   */
  private readonly immagine = new THREE.RenderTarget(4, 3, { type: THREE.HalfFloatType, samples: 4, colorSpace: THREE.LinearSRGBColorSpace });
  private readonly posto = uniform(new THREE.Vector4());
  private readonly quadro: THREE.Mesh;
  private pronta = false;

  constructor(private readonly motore: Motore) {
    vedeTutto(this.camera);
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

  /**
   * Punta la telecamera; null = spento. Va fatto prima di scegliere quale suolo disegnare: dall'alto, quello che si vede da qui
   * alla telecamera grande resta fuori dallo schermo, e il riquadro sarebbe nero.
   */
  inquadra(corda: Corda | null, gancio: THREE.Vector3, prua: number, da: THREE.Vector3): THREE.PerspectiveCamera | null {
    const { zona, camera } = this;
    const { renderer } = this.motore;
    this.quadro.visible = !!(zona && corda);
    if (!zona || !corda) {
      this.pronta = false;
      return null;
    }
    this.posto.value.set(zona.x, 1 - zona.y - zona.a, zona.l, zona.a);
    const { width, height } = renderer.domElement;
    const [l, a] = [Math.max(16, Math.round(zona.l * width)), Math.max(16, Math.round(zona.a * height))];
    if (this.immagine.width !== l || this.immagine.height !== a) {
      this.immagine.setSize(l, a);
      this.pronta = false;
    }
    camera.fov = Riquadro.punta(camera, corda, da, gancio, prua);
    camera.aspect = l / a;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return camera;
  }

  /** Dopo un'interruzione della scheda video l'immagine è vuota: va rifatta subito. */
  rinasci(): void {
    this.pronta = false;
  }

  /** C'è qualcosa da mostrare in questo fotogramma. */
  get acceso(): boolean {
    return this.quadro.visible;
  }

  /** Prima del disegno grande, un fotogramma sì e uno no: `tocca` = è il suo turno. */
  disegna(tocca: boolean): void {
    if (!this.quadro.visible) return;
    if (this.pronta && !tocca) return;
    const { renderer, scena } = this.motore;
    // le ombre sono quelle dell'immagine grande: ogni mappa si disegna una volta sola per fotogramma
    const prima = renderer.getRenderTarget();
    renderer.setRenderTarget(this.immagine);
    const { orizzonte: o, mare: m } = this;
    const tolti = [this.quadro, ...this.superflui, ...(o && !vedeOltre(this.camera, o.lato) ? [o.terra] : []), ...(m && soloTerra(this.camera, m.altezza) ? [m.acqua] : [])].filter((x) => x.visible);
    for (const o of tolti) o.visible = false;
    presenze.per(this.camera, () => renderer.render(scena, this.camera));
    for (const o of tolti) o.visible = true;
    renderer.setRenderTarget(prima);
    this.pronta = true;
  }
}
