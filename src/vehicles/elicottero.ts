import * as THREE from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CONFIG } from '../config';
import { scarica } from '../core/errori';
import type { Volo } from '../physics/volo';
import { gradino, limita } from '../physics/numeri';
import { ELICOTTERI, type GruppoParti, type IdElicottero } from './dati';
import { RotoreVisivo, type Pala } from './rotori';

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
  private readonly rotori: RotoreVisivo[] = [];
  private coda: RotoreVisivo | null = null;
  private stabilizzatore = 1;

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
    this.creaRotori();
  }

  private creaRotori(): void {
    const v = this.dati.volo;
    const corda = CONFIG.rotori.corda;
    const crea = (mozzo: string, raggio: number, larga: number, giri: number, senso: 1 | -1, coda: boolean): RotoreVisivo => {
      const m = this.mobili.get(mozzo)!;
      const pale: Pala[] = m.nodo.children
        .filter((o) => Array.isArray(o.userData.direzione))
        .map((o) => ({ nodo: o, riposo: o.quaternion.clone(), direzione: new THREE.Vector3().fromArray(o.userData.direzione as number[]).normalize() }));
      return new RotoreVisivo(m.nodo, m.riposo, pale, raggio, larga, giri, senso, coda);
    };
    for (const r of v.rotori) this.rotori.push(crea(r.mozzo, r.raggio, corda[this.id], v.giri, r.senso, false));
    if (v.coda) this.coda = crea(v.coda.mozzo, v.coda.raggio, corda.seahawkCoda, v.coda.giri, 1, true);
    if (this.rotori.length === 2) {
      // quando una pala davanti punta all'indietro, quelle dietro stanno a 60° da lei: così non si toccano mai
      const [a, p] = this.rotori as [RotoreVisivo, RotoreVisivo];
      const terzo = (2 * Math.PI) / 3;
      const ora = (((a.primaPala + p.primaPala + Math.PI) % terzo) + terzo) % terzo;
      p.sfasamento = Math.PI / 3 - ora;
    }
  }

  /** Mette l'elicottero nello stato calcolato dalla fisica. `k` = quanto manca al prossimo passo (0-1). */
  anima(volo: Volo, k: number, dt: number): void {
    const { prima: a, adesso: b } = volo;
    const misto = (x: number, y: number) => x + (y - x) * k;
    this.radice.quaternion.slerpQuaternions(a.rotazione, b.rotazione, k);
    this.radice.position.set(0, this.dati.suolo, 0).applyQuaternion(this.radice.quaternion).add(new THREE.Vector3().lerpVectors(a.posizione, b.posizione, k));

    // la fase riparte da zero ogni mille giri: in quel passo non si interpola
    const fase = (x: number, y: number) => (y < x ? y : misto(x, y));
    this.rotori.forEach((r, i) => {
      const [da, db] = [a.dischi[i]!, b.dischi[i]!];
      r.anima(fase(a.fase, b.fase), volo.giri, { avanti: misto(da.avanti, db.avanti), destra: misto(da.destra, db.destra), carico: misto(da.carico, db.carico) });
    });
    this.coda?.anima(fase(a.faseCoda, b.faseCoda), volo.giri, { avanti: 0, destra: 0, carico: 0 });

    const ruote = this.dati.volo.ruote;
    ruote.forEach((r, i) => {
      // da fermo l'ammortizzatore è schiacciato come nel modello; in volo la ruota scende
      const scende = r.corsa - misto(a.ruote[i]!.schiaccia, b.ruote[i]!.schiaccia);
      const ruota = this.mobili.get(r.ruota)!;
      const gamba = this.mobili.get(r.ammortizzatore)!;
      ruota.nodo.position.copy(ruota.posizione);
      ruota.nodo.position.y -= scende;
      ruota.nodo.quaternion.copy(ruota.riposo).multiply(new THREE.Quaternion().setFromAxisAngle(ruota.asse, -misto(a.ruote[i]!.gira, b.ruote[i]!.gira)));
      if (r.braccio) gamba.nodo.quaternion.copy(gamba.riposo).multiply(new THREE.Quaternion().setFromAxisAngle(gamba.asse, Math.atan2(scende, r.braccio)));
      else gamba.nodo.position.copy(gamba.posizione).setY(gamba.posizione.y - scende);
    });

    // il piatto oscillante segue i comandi del disco
    const piatto = this.mobili.get('piatto_oscillante');
    const d = b.dischi[0]!;
    if (piatto) piatto.nodo.quaternion.copy(piatto.riposo).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-d.avanti, 0, -d.destra)));
    const c = volo.comandi;
    for (const n of [1, 2]) {
      this.gira(`cloche_${n}`, new THREE.Euler(-0.16 * c.avanti, 0, -0.16 * c.destra));
      this.gira(`collettivo_${n}`, new THREE.Euler(0.35 * limita(volo.letture.passo, 0, 1), 0, 0));
    }
    // stabilizzatore del Seahawk: giù da fermo, in linea oltre i 70 km/h; il motore elettrico ci mette un momento
    const meta = volo.motore.stato === 'spento' ? this.stabilizzatore : 1 - gradino(volo.letture.aria * 3.6, 45, 95);
    this.stabilizzatore += limita(meta - this.stabilizzatore, -0.35 * dt, 0.35 * dt);
    this.gira('stabilizzatore', new THREE.Euler(CONFIG.rotori.stabilizzatore * THREE.MathUtils.DEG2RAD * this.stabilizzatore, 0, 0));
  }

  private gira(nome: string, e: THREE.Euler): void {
    const p = this.mobili.get(nome);
    if (p) p.nodo.quaternion.copy(p.riposo).multiply(new THREE.Quaternion().setFromEuler(e));
  }

  /** Rimette rotori e pale com'erano nel modello (vetrina). */
  fermaPale(): void {
    for (const r of this.rotori) r.ferma();
    this.coda?.ferma();
  }

  /** Dopo un urto le pale si staccano dal mozzo. */
  nascondiPale(si: boolean): void {
    for (const r of this.rotori) r.nascondi(si);
  }

  /** Pale come oggetti separati, nella posizione in cui si trovano ora nel mondo. */
  copiaPale(): THREE.Object3D[] {
    this.radice.updateWorldMatrix(true, true);
    const copie: THREE.Object3D[] = [];
    for (const [nome, p] of this.mobili) {
      if (!nome.startsWith('pala_') || nome.startsWith('pala_coda')) continue;
      const copia = p.nodo.clone();
      copia.traverse((o) => {
        const vera = p.nodo.getObjectByName(o.name) as THREE.Mesh | undefined;
        if (o instanceof THREE.Mesh && vera) o.material = this.originali.get(vera) ?? o.material;
      });
      p.nodo.matrixWorld.decompose(copia.position, copia.quaternion, copia.scale);
      copia.visible = true;
      copie.push(copia);
    }
    return copie;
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
