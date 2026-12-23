import * as THREE from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CONFIG } from '../config';
import { scarica } from '../core/errori';
import { ELICOTTERI, type GruppoParti, type IdElicottero } from './dati';

interface ParteMobile {
  nodo: THREE.Object3D;
  riposo: THREE.Quaternion;
  posizione: THREE.Vector3;
  asse: THREE.Vector3;
  /** Metri di corsa se la parte scorre invece di ruotare. */
  scorre: number | null;
}

/** Un elicottero caricato, con le parti mobili raggiungibili per nome. */
export class Elicottero {
  readonly radice = new THREE.Group();
  readonly dati;
  private readonly mobili = new Map<string, ParteMobile>();
  private readonly originali = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private colori: Map<THREE.Mesh, THREE.Material> | null = null;
  private readonly tinte = new Map<GruppoParti, THREE.MeshStandardMaterial>();

  private constructor(readonly id: IdElicottero, modello: THREE.Object3D) {
    this.dati = ELICOTTERI[id];
    modello.position.y = -this.dati.suolo;
    this.radice.name = id;
    this.radice.add(modello);
    modello.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        this.originali.set(o, o.material);
        const m = o.material as THREE.MeshStandardMaterial;
        const vetro = m.transparent;
        o.castShadow = !vetro;
        o.receiveShadow = !vetro;
        if (m.map) m.map.anisotropy = 8;
      }
      if (Array.isArray(o.userData.asse)) {
        this.mobili.set(o.name, {
          nodo: o,
          riposo: o.quaternion.clone(),
          posizione: o.position.clone(),
          asse: new THREE.Vector3().fromArray(o.userData.asse as number[]),
          scorre: typeof o.userData.scorre === 'number' ? o.userData.scorre : null,
        });
      }
    });
  }

  static async carica(id: IdElicottero, avanzamento: (byte: number) => void): Promise<Elicottero> {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const gltf = await scarica(`il modello ${ELICOTTERI[id].nome}`, loader.loadAsync(import.meta.env.BASE_URL + ELICOTTERI[id].file, (e) => avanzamento(e.loaded)));
    return new Elicottero(id, gltf.scene);
  }

  /** Muove le parti di un gruppo: `gradi` attorno al perno, oppure una frazione della corsa se la parte scorre. */
  muovi(gruppo: GruppoParti, gradi: number, massimo: number): void {
    for (const nome of gruppo.nodi) {
      const p = this.mobili.get(nome);
      // le pale seguono già il loro mozzo: si muovono da sole solo se il mozzo non è nel gruppo
      if (!p || (p.nodo.parent && gruppo.nodi.includes(p.nodo.parent.name))) continue;
      if (p.scorre !== null) p.nodo.position.copy(p.posizione).addScaledVector(p.asse, -(p.scorre * Math.abs(gradi)) / massimo);
      else p.nodo.quaternion.copy(p.riposo).multiply(new THREE.Quaternion().setFromAxisAngle(p.asse, THREE.MathUtils.degToRad(gradi)));
    }
  }

  /** Fa brillare un gruppo di parti: 0 = normale, 1 = al massimo. */
  evidenzia(gruppo: GruppoParti, quanto: number): void {
    const m = this.tinte.get(gruppo);
    if (m) m.emissiveIntensity = CONFIG.vetrina.bagliore * (1 + 2 * quanto);
  }

  /** Colora ogni gruppo di parti mobili; il corpo diventa grigio. */
  mostraParti(attivo: boolean): void {
    if (!this.colori) {
      const corpo = new THREE.MeshStandardMaterial({ color: 0x5d656b, roughness: 0.75 });
      const daNodo = new Map(this.dati.parti.flatMap((g) => {
        const m = new THREE.MeshStandardMaterial({ color: g.colore, emissive: g.colore, emissiveIntensity: CONFIG.vetrina.bagliore, roughness: 0.6 });
        this.tinte.set(g, m);
        return g.nodi.map((n) => [n, m] as const);
      }));
      this.colori = new Map([...this.originali.keys()].map((mesh) => {
        let o: THREE.Object3D | null = mesh;
        while (o && !daNodo.has(o.name)) o = o.parent;
        return [mesh, (o && daNodo.get(o.name)) ?? corpo];
      }));
    }
    for (const [mesh, m] of this.originali) mesh.material = attivo ? this.colori.get(mesh)! : m;
  }
}
