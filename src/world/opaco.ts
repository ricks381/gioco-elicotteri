import * as THREE from 'three/webgpu';
import { specularColor, specularColorBlended, specularF90, vec3 } from 'three/tsl';

/**
 * Terra, erba e cemento: quasi nessun riflesso di sbieco. Il materiale normale, controluce, li imbianca come fossero lucidi,
 * perché non sa che fili d'erba e granelli si fanno ombra tra loro.
 */
export class MaterialeOpaco extends THREE.MeshStandardNodeMaterial {
  /** Quanto riflette di sbieco: 1 = come un materiale liscio. */
  riflesso = 0.12;

  override setupSpecular(): void {
    specularColor.assign(vec3(0.02));
    specularColorBlended.assign(vec3(0.02));
    specularF90.assign(this.riflesso);
  }

  override copy(m: this): this {
    super.copy(m);
    this.riflesso = m.riflesso;
    return this;
  }
}
