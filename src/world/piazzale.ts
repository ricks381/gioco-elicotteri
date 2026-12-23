import * as THREE from 'three/webgpu';
import { abs, color, float, floor, fog, fract, hash, max, mix, mx_noise_float, normalMap, normalize, pmremTexture, positionWorld, cameraPosition, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { CONFIG } from '../config';
import { scarica } from '../core/errori';
import { direzioneSole } from './sole';

/** Piazzale di cemento con cielo, sole e foschia: l'ambiente della Fase 0. */
export class Piazzale {
  readonly gruppo = new THREE.Group();
  private readonly sole = new THREE.DirectionalLight(0xffffff, 1);
  private readonly cielo = new SkyMesh();
  private readonly pmrem: THREE.PMREMGenerator;
  private riflessi: THREE.CubeRenderTarget | null = null;

  private constructor(renderer: THREE.WebGPURenderer, private readonly scena: THREE.Scene, mappe: THREE.Texture[]) {
    this.pmrem = new THREE.PMREMGenerator(renderer);

    const c = CONFIG.cielo;
    this.cielo.scale.setScalar(CONFIG.disegno.lontano * 0.9);
    this.cielo.rayleigh.value = c.azzurro;
    this.cielo.mieCoefficient.value = c.foschia;
    this.cielo.mieDirectionalG.value = 0.78;
    this.cielo.cloudCoverage.value = c.copertura;
    this.cielo.cloudDensity.value = c.densita;
    this.cielo.cloudElevation.value = c.quota;
    this.nuvole(c.velocitaNuvole);

    const o = CONFIG.ombre;
    this.sole.castShadow = true;
    this.sole.shadow.mapSize.setScalar(o.risoluzione);
    this.sole.shadow.radius = o.raggio;
    this.sole.shadow.bias = -0.0004;
    this.sole.shadow.normalBias = 0.03;
    const cam = this.sole.shadow.camera;
    cam.left = cam.bottom = -o.area / 2;
    cam.right = cam.top = o.area / 2;
    cam.near = 1;
    cam.far = 260;

    this.gruppo.add(this.cielo, this.sole, this.sole.target, this.creaSuolo(mappe));
    scena.add(this.gruppo);
  }

  static async crea(renderer: THREE.WebGPURenderer, scena: THREE.Scene): Promise<Piazzale> {
    const loader = new THREE.TextureLoader();
    const mappe = await Promise.all(
      ['colore', 'normali', 'ruvidita'].map(async (n) => {
        const t = await scarica('il cemento del piazzale', loader.loadAsync(`${import.meta.env.BASE_URL}texture/cemento_${n}.webp`));
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        if (n === 'colore') t.colorSpace = THREE.SRGBColorSpace;
        return t;
      }),
    );
    return new Piazzale(renderer, scena, mappe);
  }

  private creaSuolo([colore, normali, ruvidita]: THREE.Texture[]): THREE.Mesh {
    const p = CONFIG.piazzale;
    const suolo = positionWorld.xz;
    const uv = suolo.div(p.texture);
    const lastra = floor(suolo.div(p.lastra));
    const caso = hash(lastra.x.mul(57).add(lastra.y.mul(131)).add(4096));
    // distanza dal bordo della lastra: disegna le fughe e lo sporco che vi si raccoglie
    const q = abs(fract(suolo.div(p.lastra)).sub(0.5)).mul(p.lastra);
    const bordo = float(p.lastra / 2).sub(max(q.x, q.y));
    const lontano = smoothstep(60, 260, positionWorld.distance(cameraPosition));
    const fuga = smoothstep(p.fuga * 0.5, p.fuga, bordo).oneMinus().mul(lontano.oneMinus());
    const macchie = mx_noise_float(vec3(suolo.mul(0.11), 0)).mul(0.5).add(mx_noise_float(vec3(suolo.mul(0.55), 7)).mul(0.25));

    const m = new THREE.MeshStandardNodeMaterial();
    const grana = texture(colore!, uv.add(vec2(caso, caso.mul(3.1)))).rgb;
    const chiaro = grana.mul(color(0xe9f0ff)).mul(float(1.75).add(caso.sub(0.5).mul(0.32)).add(macchie.mul(0.55)));
    const sporco = smoothstep(0, 0.35, bordo).mul(0.14).add(0.86);
    m.colorNode = mix(chiaro.mul(mix(sporco, float(1), lontano)), vec3(0.03), fuga.mul(0.85));
    m.roughnessNode = texture(ruvidita!, uv).g.mul(0.35).add(0.6);
    m.normalNode = normalMap(texture(normali!, uv), vec2(0.7));
    const mesh = new THREE.Mesh(new THREE.CircleGeometry(p.raggio, 64).rotateX(-Math.PI / 2), m);
    mesh.receiveShadow = true;
    mesh.name = 'piazzale';
    return mesh;
  }

  /** Ferma o fa scorrere le nuvole: ferme servono a confrontare due foto. */
  nuvole(velocita: number): void {
    this.cielo.cloudSpeed.value = velocita;
  }

  /** Sposta il sole all'ora indicata e aggiorna luce, riflessi e foschia. */
  ora(ora: number): void {
    const d = new THREE.Vector3(...direzioneSole(ora));
    const c = CONFIG.cielo;
    this.cielo.sunPosition.value.copy(d);
    this.sole.position.copy(d).multiplyScalar(130);
    const alto = Math.max(0, d.y);
    // basso sull'orizzonte: più debole e più caldo
    this.sole.intensity = c.forzaSole * THREE.MathUtils.smoothstep(alto, -0.02, 0.35);
    this.sole.color.setRGB(1, 0.55 + 0.4 * Math.min(1, alto / 0.8), 0.2 + 0.66 * Math.min(1, alto / 0.9));

    // i riflessi si ricavano dal cielo stesso, senza il disco del sole (altrimenti farebbe macchie)
    const scenaCielo = new THREE.Scene();
    this.gruppo.remove(this.cielo);
    scenaCielo.add(this.cielo);
    this.cielo.showSunDisc.value = 0;
    this.riflessi = this.pmrem.fromScene(scenaCielo, 0.02, 1, CONFIG.disegno.lontano, this.riflessi ? { renderTarget: this.riflessi } : {});
    this.cielo.showSunDisc.value = 1;
    this.gruppo.add(this.cielo);
    this.scena.environment = this.riflessi.texture;
    this.scena.environmentIntensity = c.forzaCielo;

    // foschia del colore del cielo in quella direzione, così l'orizzonte non ha un bordo netto
    const v = positionWorld.sub(cameraPosition);
    const versoOrizzonte = normalize(vec3(v.x, max(v.y, v.length().mul(0.015)), v.z));
    const quanta = v.length().div(c.distanzaFoschia).negate().exp().oneMinus();
    this.scena.fogNode = fog(pmremTexture(this.riflessi.texture, versoOrizzonte, float(0.12)), quanta);
  }
}
