import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Elicottero } from '../vehicles/elicottero';
import { metri, type Modelli } from './modelli';

/** Le parti che disegnano il profilo di un elicottero: fusoliera, coda e pale. */
const PROFILO = /^(corpo|coda_pieghevole|pala_\d)(_mesh)?_lod1/;

/** Il contorno giallo di un elicottero che si può agganciare. Si prepara la prima volta che serve, con le pale come stanno in quel momento. */
export class Sagoma {
  private bordo: THREE.Mesh | null = null;
  private posa = '';

  constructor(private readonly elicottero: Elicottero, private readonly modelli: Modelli) {}

  segnala(si: boolean): void {
    if (si) this.prepara();
    if (this.bordo) this.bordo.visible = si;
  }

  private prepara(): void {
    const { radice, modello } = this.elicottero;
    radice.updateWorldMatrix(true, true);
    const inversa = radice.matrixWorld.clone().invert();
    const parti: { o: THREE.Mesh; m: THREE.Matrix4 }[] = [];
    modello.traverse((o) => {
      if (o instanceof THREE.Mesh && PROFILO.test(o.name)) parti.push({ o, m: inversa.clone().multiply(o.matrixWorld) });
    });
    const posa = parti.map(({ m }) => m.elements.map((x) => x.toFixed(2)).join()).join();
    if (posa === this.posa) return;
    this.posa = posa;
    if (this.bordo) {
      this.bordo.geometry.dispose();
      this.bordo.removeFromParent();
    }
    this.bordo = this.modelli.contorno(mergeGeometries(parti.map(({ o, m }) => metri(o, m))));
    radice.add(this.bordo);
  }
}
