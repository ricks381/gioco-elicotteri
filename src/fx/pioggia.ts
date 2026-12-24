import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cameraWorldMatrix, cross, float, Fn, hash, If, instanceIndex, max, property, select, smoothstep, uint, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { CONFIG } from '../config';
import { luce } from '../world/luce';
import { luceFaro } from '../world/faro';
import type { Coppia, Numero } from './tipi';

/** Lato e altezza, in metri, della scatola di pioggia che segue la telecamera. */
const LATO = 34;
const ALTO = 18;
/** Raggio degli schizzi a terra. */
const TERRA = 26;

/**
 * Pioggia attorno alla telecamera: strisce che cadono inclinate dal vento (e dalla velocità di chi guarda) e schizzi dove toccano terra.
 * Nessuna memoria: posizione e vita si calcolano nei vertici, come per i granelli.
 */
export class Pioggia {
  readonly gruppo = new THREE.Group();
  private readonly gocce: THREE.Mesh;
  private readonly schizzi: THREE.Mesh;
  /** Strada già fatta dalle gocce: si somma a ogni fotogramma, così il vento può cambiare senza salti. */
  private readonly scorsa = uniform(new THREE.Vector3());
  /** Velocità delle gocce viste da chi guarda. */
  private readonly vista = uniform(new THREE.Vector3(0, -1, 0));
  private readonly quanta = uniform(0);
  private readonly tempo = uniform(0);
  /** Dentro l'elicottero non piove: passaggio dal mondo alla fusoliera, e mezzi lati di ciò che è al coperto. */
  private readonly inverso = uniform(new THREE.Matrix4());
  private readonly tetto = uniform(new THREE.Vector3());
  private readonly prima = new THREE.Vector3();
  private readonly veloce = new THREE.Vector3();

  constructor(quota: (p: Coppia) => Numero) {
    this.gocce = this.crea('pioggia', CONFIG.pioggia.gocce, this.cadono());
    this.schizzi = this.crea('schizzi', CONFIG.pioggia.schizzi, this.saltano(quota));
    this.gruppo.name = 'pioggia';
    this.gruppo.add(this.gocce, this.schizzi);
  }

  private crea(nome: string, quante: number, m: THREE.Material): THREE.Mesh {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    g.instanceCount = quante;
    const mesh = new THREE.Mesh(g, m);
    mesh.name = nome;
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    return mesh;
  }

  private materiale(nome: string): THREE.MeshBasicNodeMaterial {
    const m = new THREE.MeshBasicNodeMaterial({ name: nome, side: THREE.DoubleSide, transparent: true, depthWrite: false });
    m.forceSinglePass = true;
    return m;
  }

  private cadono(): THREE.Material {
    const m = this.materiale('pioggia');
    const { forza, scia } = CONFIG.pioggia;
    const angolo = attribute<'vec3'>('position', 'vec3');
    const vede = property('float', 'vedeGoccia');
    const chiara = property('vec3', 'luceGoccia');
    m.positionNode = Fn(() => {
      const id = uint(instanceIndex);
      const caso = (k: number) => hash(id.mul(uint(31)).add(uint(k * 7919 + 13))) as unknown as Numero;
      const lati = vec3(LATO, ALTO, LATO);
      const casa = vec3(caso(1), caso(2), caso(3)).mul(lati).add(this.scorsa.mul(caso(4).mul(0.3).add(0.85)));
      const da = casa.sub(cameraPosition).div(lati).add(0.5).fract().sub(0.5).mul(lati).toVar();
      const p = cameraPosition.add(da).toVar();
      const d = da.length().toVar();
      const coperto = this.inverso.mul(vec4(p, 1)).xyz.abs().toVar();
      const fuori = coperto.x.greaterThan(this.tetto.x).or(coperto.y.greaterThan(this.tetto.y)).or(coperto.z.greaterThan(this.tetto.z));
      const esce = vec3(0, -1e4, 0).toVar();
      If(fuori.and(caso(5).lessThan(this.quanta)).and(d.greaterThan(0.7)), () => {
        const v = this.vista.toVar();
        const lunga = v.length().mul(scia).clamp(0.12, 1.3).toVar();
        const verso = v.normalize().toVar();
        const lato = cross(verso, da.div(d)).toVar();
        // guardando nel verso della caduta la striscia diventa un punto
        const taglio = lato.length().toVar();
        const largo = max(float(0.002), d.mul(0.00115));
        const q = p.add(lato.div(taglio.max(0.05)).mul(angolo.x).mul(largo)).add(verso.mul(angolo.y).mul(lunga));
        vede.assign(smoothstep(0.7, 2.2, d).mul(smoothstep(LATO * 0.5, LATO * 0.3, d)).mul(float(0.002).div(largo).pow(0.4)).mul(caso(6).mul(0.6).add(0.4)));
        const contro = smoothstep(0.2, 1, da.div(d).dot(luce.verso)).mul(1.6).add(0.25);
        chiara.assign(luce.cielo.mul(1.5).add(luce.diretta.mul(contro).mul(0.2)).add(vec3(luceFaro(p as never)).mul(2)));
        esce.assign(q);
      });
      return esce;
    })();
    m.colorNode = varying(chiara, 'vLuceGoccia');
    // la striscia sfuma ai due capi
    m.opacityNode = varying(vede, 'vGoccia').mul(forza).mul(varying(angolo.y, 'vLungoGoccia').mul(Math.PI).sin()).mul(varying(angolo.x, 'vLatoGoccia').abs().mul(2).oneMinus());
    return m;
  }

  private saltano(quota: (p: Coppia) => Numero): THREE.Material {
    const m = this.materiale('schizzi');
    const angolo = attribute<'vec3'>('position', 'vec3');
    const eta = property('float', 'etaSchizzo');
    const vede = property('float', 'vedeSchizzo');
    m.positionNode = Fn(() => {
      const id = uint(instanceIndex);
      const caso = (k: number, altro: unknown = uint(0)) => hash(id.mul(uint(31)).add(uint(k * 7919 + 13)).add(altro as never)) as unknown as Numero;
      const vita = caso(1).mul(0.14).add(0.2);
      const giro = this.tempo.div(vita).add(caso(2).mul(37)).toVar();
      const volta = uint(giro.floor()).mul(uint(104729)).toVar();
      const casa = vec2(caso(3, volta), caso(4, volta)).mul(TERRA * 2);
      const da = casa.sub(cameraPosition.xz).div(TERRA * 2).add(0.5).fract().sub(0.5).mul(TERRA * 2).toVar();
      const xz = cameraPosition.xz.add(da).toVar();
      const p = vec3(xz.x, max(quota(xz as unknown as Coppia), 0).add(0.03), xz.y).toVar();
      const via = cameraPosition.sub(p).toVar();
      const d = via.length().toVar();
      const coperto = this.inverso.mul(vec4(p, 1)).xyz.abs();
      const fuori = coperto.x.greaterThan(this.tetto.x.mul(0.9)).or(coperto.z.greaterThan(this.tetto.z.mul(0.9)));
      const f = giro.fract().toVar();
      eta.assign(f);
      vede.assign(smoothstep(TERRA, TERRA * 0.5, d).mul(f.oneMinus()));
      const grande = caso(5, volta).mul(0.06).add(0.05).mul(f.mul(0.7).add(0.5)).toVar();
      const destra = cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz;
      const q = p.add(destra.mul(angolo.x).mul(grande)).add(vec3(0, angolo.y.mul(grande).mul(0.8), 0));
      return select(fuori.and(caso(6).lessThan(this.quanta)), q, vec3(0, -1e4, 0));
    })();
    // una coroncina che si apre: due archi sottili ai lati e qualche goccia in cima
    const q = varying(angolo.xy, 'vQuiSchizzo');
    const arco = q.x.mul(2).abs().sub(q.y.mul(0.5).add(varying(eta, 'vEtaSchizzo').mul(0.35)).add(0.1)).abs();
    m.opacityNode = smoothstep(0.2, 0, arco).mul(smoothstep(1, 0.4, q.y)).mul(varying(vede, 'vSchizzo')).mul(CONFIG.pioggia.forza);
    m.colorNode = luce.cielo.mul(1.2).add(luce.diretta.mul(0.1));
    return m;
  }

  /** `coperto` = elicottero sotto cui non piove. */
  aggiorna(camera: THREE.PerspectiveCamera, vento: THREE.Vector3, quanta: number, tempo: number, dt: number, coperto: { inverso: THREE.Matrix4; tetto: THREE.Vector3 } | null): void {
    this.gruppo.visible = quanta > 0.01;
    if (dt > 0) {
      // salti di telecamera a parte, chi corre vede le gocce venirgli incontro
      const corre = camera.position.clone().sub(this.prima).divideScalar(dt);
      this.veloce.lerp(corre.lengthSq() > 120 ** 2 ? corre.set(0, 0, 0) : corre, Math.min(1, dt * 8));
      const cade = new THREE.Vector3(vento.x, -CONFIG.pioggia.cade, vento.z);
      this.scorsa.value.addScaledVector(cade, dt);
      this.vista.value.copy(cade).sub(this.veloce);
    }
    this.prima.copy(camera.position);
    this.quanta.value = quanta;
    this.tempo.value = tempo % 4096;
    if (coperto) {
      this.inverso.value.copy(coperto.inverso);
      this.tetto.value.copy(coperto.tetto);
    } else this.tetto.value.set(0, 0, 0);
  }
}
