import * as THREE from 'three/webgpu';
import { Cantiere } from './cantiere';
import type { Muratura } from './muratura';
import type { Sparso } from './presenze';

/** Pezzi rigidi che si muovono ognuno per conto suo (auto, barche, arti di una persona) in un solo disegno. */
export class Mobili implements Sparso {
  readonly mesh: THREE.Mesh;
  /** Quanto è grande ogni pezzo, dal suo centro. */
  private readonly raggi: number[];
  private readonly palla = new THREE.Sphere();
  private readonly posti: THREE.Vector4[];
  private readonly giri: THREE.Vector4[];

  constructor(muratura: Muratura, nome: string, pezzi: readonly Cantiere[]) {
    const c = new Cantiere();
    const quale: number[] = [];
    pezzi.forEach((p, i) => {
      c.innesta(p);
      while (quale.length < c.vertici) quale.push(i);
    });
    this.posti = pezzi.map(() => new THREE.Vector4(0, -500, 0, 1));
    this.giri = pezzi.map(() => new THREE.Vector4(0, 0, 0, 1));
    this.mesh = c.mesh(muratura.mosso(this.posti, this.giri), nome);
    this.mesh.geometry.setAttribute('quale', new THREE.BufferAttribute(new Uint8Array(quale), 1));
    this.mesh.frustumCulled = false;
    this.raggi = pezzi.map(() => 0);
    const p = this.mesh.geometry.getAttribute('position');
    quale.forEach((k, i) => (this.raggi[k] = Math.max(this.raggi[k]!, Math.hypot(p.getX(i), p.getY(i), p.getZ(i)))));
  }

  get pezzo(): THREE.Object3D {
    return this.mesh;
  }

  dentro(vista: THREE.Frustum): boolean {
    return this.posti.some((p, i) => p.w > 0 && vista.intersectsSphere(this.palla.set(this.palla.center.set(p.x, p.y, p.z), this.raggi[i]! * p.w)));
  }

  /** `scala` 0 = nascosto. */
  poni(i: number, p: THREE.Vector3, q: THREE.Quaternion, scala = 1): void {
    this.posti[i]!.set(p.x, p.y, p.z, scala);
    this.giri[i]!.set(q.x, q.y, q.z, q.w);
  }

  posto(i: number): THREE.Vector4 {
    return this.posti[i]!;
  }
}
