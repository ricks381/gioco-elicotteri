import * as THREE from 'three/webgpu';
import { leggiKtx2 } from '../core/glb';

/** Le immagini che si vedono solo da vicino: nel modello ce n'è una copia piccola, quella vera arriva durante il menu (tools/dettagli.mjs). */
const DA_VICINO = ['seahawk-cabina-colore', 'seahawk-cabina-dettaglio', 'seahawk-abitacolo-colore', 'seahawk-abitacolo-dettaglio', 'ch47-fodera', 'ch47-fodera-dettaglio', 'ch47-plancia', 'ch47-plancia-dettaglio', 'pilota-colore', 'pilota-normali', 'pilota-orm'];

/** Tiene il conto delle immagini piccole dei modelli e le cambia con quelle grandi, nello stesso oggetto: i materiali non se ne accorgono. */
export class Dettagli {
  private readonly attese = new Map<string, Set<THREE.CompressedTexture>>();

  /** Va chiamato sul modello appena letto, prima che i suoi materiali vengano sostituiti. */
  raccogli(scena: THREE.Object3D): void {
    scena.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (const m of [o.material].flat() as THREE.MeshStandardMaterial[]) {
        for (const t of [m.map, m.normalMap, m.aoMap, m.roughnessMap, m.metalnessMap]) {
          if (!t || !DA_VICINO.includes(t.name)) continue;
          if (!this.attese.has(t.name)) this.attese.set(t.name, new Set());
          this.attese.get(t.name)!.add(t as THREE.CompressedTexture);
        }
      }
    });
  }

  /** Quante immagini mancano ancora. */
  get mancano(): number {
    return this.attese.size;
  }

  /** Scarica le immagini grandi, una alla volta per non rallentare il menu. Se manca la rete si ferma, e la volta dopo riprende da lì. */
  async scarica(renderer: () => THREE.WebGPURenderer): Promise<void> {
    for (const [nome, piccole] of [...this.attese]) {
      const grande = await leggiKtx2(`modelli/dettagli/${nome}.ktx2`, renderer(), () => {});
      for (const t of piccole) {
        // la scheda video tiene la vecchia finché non le si dice di buttarla: le misure cambiano, quindi va rifatta
        t.dispose();
        t.source = grande.source;
        t.mipmaps = grande.mipmaps;
        t.format = grande.format;
        t.needsUpdate = true;
      }
      this.attese.delete(nome);
    }
  }
}
