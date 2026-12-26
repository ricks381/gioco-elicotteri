import * as THREE from 'three/webgpu';

/** Lato, in metri, dei quadrati in cui si divide un disegno fermo. */
const LATO = 40;

/** Le scatole che contengono i triangoli di una geometria ferma, una per ogni quadrato di terreno occupato. */
export function scatole(g: THREE.BufferGeometry, lato = LATO): THREE.Box3[] {
  const p = g.getAttribute('position');
  const indice = g.getIndex();
  const quanti = indice ? indice.count : p.count;
  const celle = new Map<string, THREE.Box3>();
  const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
  for (let t = 0; t < quanti; t += 3) {
    v.forEach((w, k) => w.fromBufferAttribute(p, indice ? indice.getX(t + k) : t + k));
    const chiave = `${Math.floor((v[0].x + v[1].x + v[2].x) / 3 / lato)},${Math.floor((v[0].z + v[1].z + v[2].z) / 3 / lato)}`;
    let c = celle.get(chiave);
    if (!c) celle.set(chiave, (c = new THREE.Box3()));
    for (const w of v) c.expandByPoint(w);
  }
  return [...celle.values()];
}

/** Un disegno fatto di pezzi sparsi: sa dire se da un certo punto di vista ce n'è almeno uno. */
export interface Sparso {
  pezzo: THREE.Object3D;
  dentro(vista: THREE.Frustum): boolean;
}

/** Un disegno fermo, diviso in quadrati. */
export function fermo(mesh: THREE.Mesh): Sparso {
  const celle = scatole(mesh.geometry);
  return { pezzo: mesh, dentro: (vista) => celle.some((c) => vista.intersectsBox(c)) };
}

/**
 * Auto, barche, edifici dell'aeroporto: ognuno è un disegno solo, sparso per mezza mappa. La scheda video lo rifarebbe tutto
 * anche nella mappa delle ombre o nella vista dal gancio, dove di solito non ce n'è nemmeno un pezzo: lì si salta.
 */
export class Presenze {
  private readonly voci: { sparso: Sparso; vera: boolean }[] = [];
  private readonly vista = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private livello = 0;

  aggiungi(...sparsi: Sparso[]): void {
    this.voci.push(...sparsi.map((sparso) => ({ sparso, vera: true })));
  }

  /** Disegna con `fai` mostrando solo chi è nella vista di `camera`. Una vista dentro l'altra (le ombre) riparte da chi c'era davvero. */
  per<T>(camera: THREE.Camera, fai: () => T): T {
    const prima = this.voci.map((v) => v.sparso.pezzo.visible);
    if (!this.livello) this.voci.forEach((v, i) => (v.vera = prima[i]!));
    this.livello++;
    this.vista.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    for (const v of this.voci) v.sparso.pezzo.visible = v.vera && v.sparso.dentro(this.vista);
    try {
      return fai();
    } finally {
      this.voci.forEach((v, i) => (v.sparso.pezzo.visible = prima[i]!));
      this.livello--;
    }
  }
}

/** Ce n'è uno solo, come la scena. */
export const presenze = new Presenze();
