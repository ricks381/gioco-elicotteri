import * as THREE from 'three/webgpu';
import { cameraPosition, float, fog, max, normalize, pmremTexture, positionWorld, vec3 } from 'three/tsl';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { CONFIG } from '../config';
import { direzioneSole } from './sole';

/** Intensità del disco del sole: a 1 supera il massimo dei colori a 16 bit e al centro esce un buco nero. */
const DISCO = 0.12;

/** Cielo, sole, riflessi e foschia. Le ombre stanno in `src/fx/ombre.ts`. */
export class Cielo {
  readonly sole = new THREE.DirectionalLight(0xffffff, 1);
  /** Direzione verso il sole. */
  readonly direzione = new THREE.Vector3(0, 1, 0);
  private readonly gruppo = new THREE.Group();
  private readonly cielo = new SkyMesh();
  private readonly pmrem: THREE.PMREMGenerator;
  private riflessi: THREE.CubeRenderTarget | null = null;

  constructor(renderer: THREE.WebGPURenderer, private readonly scena: THREE.Scene) {
    this.pmrem = new THREE.PMREMGenerator(renderer);

    const c = CONFIG.cielo;
    // una sfera fitta al posto della scatola di serie: le facce enormi, tagliate accanto alla telecamera, da certe angolazioni diventavano di un colore solo
    this.cielo.geometry.dispose();
    (this.cielo as THREE.Mesh).geometry = new THREE.IcosahedronGeometry(0.5, 4);
    this.cielo.scale.setScalar(CONFIG.disegno.lontano * 0.9);
    this.cielo.rayleigh.value = c.azzurro;
    this.cielo.mieCoefficient.value = c.foschia;
    this.cielo.mieDirectionalG.value = 0.78;
    this.cielo.cloudCoverage.value = c.copertura;
    this.cielo.cloudDensity.value = c.densita;
    this.cielo.cloudElevation.value = c.quota;
    this.cielo.frustumCulled = false;
    this.cielo.showSunDisc.value = DISCO;
    this.nuvole(c.velocitaNuvole);

    this.gruppo.add(this.cielo, this.sole, this.sole.target);
    scena.add(this.gruppo);
  }

  /** Ferma o fa scorrere le nuvole: ferme servono a confrontare due foto. */
  nuvole(velocita: number): void {
    this.cielo.cloudSpeed.value = velocita;
  }

  /** Tiene il cielo attorno alla telecamera. */
  segui(camera: THREE.Vector3): void {
    this.cielo.position.copy(camera);
  }

  /** Sposta il sole all'ora indicata e aggiorna luce, riflessi e foschia. */
  ora(ora: number): void {
    const d = this.direzione.set(...direzioneSole(ora));
    const c = CONFIG.cielo;
    this.cielo.sunPosition.value.copy(d);
    this.sole.position.copy(d);
    const alto = Math.max(0, d.y);
    // basso sull'orizzonte: più debole e più caldo
    this.sole.intensity = c.forzaSole * THREE.MathUtils.smoothstep(alto, -0.02, 0.35);
    this.sole.color.setRGB(1, 0.55 + 0.4 * Math.min(1, alto / 0.8), 0.2 + 0.66 * Math.min(1, alto / 0.9));

    // i riflessi si ricavano dal cielo stesso, senza il disco del sole (altrimenti farebbe macchie)
    const scenaCielo = new THREE.Scene();
    const dove = this.cielo.position.clone();
    this.gruppo.remove(this.cielo);
    this.cielo.position.set(0, 0, 0);
    scenaCielo.add(this.cielo);
    this.cielo.showSunDisc.value = 0;
    this.riflessi = this.pmrem.fromScene(scenaCielo, 0.02, 1, CONFIG.disegno.lontano, this.riflessi ? { renderTarget: this.riflessi } : {});
    this.cielo.showSunDisc.value = DISCO;
    this.cielo.position.copy(dove);
    this.gruppo.add(this.cielo);
    this.scena.environment = this.riflessi.texture;
    this.scena.environmentIntensity = c.forzaCielo;

    // la foschia legge i riflessi, che cambiano da soli: rifarla obbligherebbe la scheda video a preparare di nuovo tutti i programmi
    if (this.scena.fogNode) return;
    // foschia del colore del cielo in quella direzione, così l'orizzonte non ha un bordo netto
    const v = positionWorld.sub(cameraPosition);
    const versoOrizzonte = normalize(vec3(v.x, max(v.y, v.length().mul(0.015)), v.z));
    const quanta = v.length().div(c.distanzaFoschia).negate().exp().oneMinus();
    this.scena.fogNode = fog(pmremTexture(this.riflessi.texture, versoOrizzonte, float(0.32)), quanta);
  }
}
