import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { insegui, limita, rumore1 } from '../physics/numeri';
import type { Stato } from './materiali';

/** Impugnature a riposo rispetto al centro del sedile, come le ha disegnate tools/blender/pilota.py. */
const CLOCHE = { perno: new THREE.Vector3(0.032, -0.785, -3.136), mano: new THREE.Vector3(0.045, -0.358, -2.956) };
const COLLETTIVO = { perno: new THREE.Vector3(-0.328, -0.735, -2.47), mano: new THREE.Vector3(-0.34, -0.488, -2.845) };

export interface Gesti {
  /** Rotazioni di cloche e collettivo, le stesse applicate alle leve. */
  cloche: THREE.Quaternion;
  collettivo: THREE.Quaternion;
  /** Pedaliera: 1 = tutto a destra. */
  pedali: number;
  /** Verso dove si gira: 1 = virata stretta a destra. */
  virata: number;
  fermo: boolean;
}

/** I due piloti: le mani seguono le leve, i piedi i pedali, la testa guarda dove si va. */
export class Piloti {
  /** A bordo c'è qualcuno? */
  presenti = true;
  private readonly corpi: THREE.Object3D[] = [];
  private readonly teste: { nodo: THREE.Object3D; giro: number; alto: number }[] = [];
  private tempo = 0;

  constructor(modello: THREE.Object3D, private readonly stato: Stato) {
    for (const n of [1, 2]) {
      const nodo = modello.getObjectByName(`testa_${n}`);
      if (nodo) this.teste.push({ nodo, giro: 0, alto: 0 });
      const corpo = modello.getObjectByName(`pilota_${n}`);
      if (corpo) this.corpi.push(corpo);
    }
  }

  /** Dall'abitacolo la testa del pilota di destra è la telecamera: non si deve vedere. */
  inCabina(si: boolean): void {
    for (const c of this.corpi) c.visible = this.presenti;
    this.teste.forEach((t, i) => (t.nodo.visible = this.presenti && !(si && i === 1)));
    this.stato.busto.value = si ? CONFIG.piloti.busto : 0;
  }

  anima(dt: number, g: Gesti): void {
    if (!this.teste.length) return;
    this.tempo += dt;
    const sposta = (l: typeof CLOCHE, q: THREE.Quaternion, v: THREE.Vector3) => {
      const braccio = l.mano.clone().sub(l.perno);
      v.copy(braccio).applyQuaternion(q).sub(braccio);
    };
    const [cloche, collettivo, destro, sinistro] = this.stato.arti;
    sposta(CLOCHE, g.cloche, cloche.value);
    sposta(COLLETTIVO, g.collettivo, collettivo.value);
    destro.value.set(0, 0, -0.045 * g.pedali);
    sinistro.value.set(0, 0, 0.045 * g.pedali);
    const c = CONFIG.piloti;
    this.teste.forEach((t, i) => {
      // ognuno si guarda attorno coi suoi tempi; in virata tutti e due guardano dentro la curva
      const curioso = rumore1(this.tempo * 0.21, 301 + i) * rumore1(this.tempo * 0.5, 311 + i) * 2.2;
      const giro = limita(g.virata, -1, 1) * c.virata + limita(curioso, -1, 1) * c.curiosi * (g.fermo ? 1 : 0.55);
      const alto = -4 + 7 * rumore1(this.tempo * 0.33, 321 + i) - 7 * Math.max(0, rumore1(this.tempo * 0.27, 331 + i));
      t.giro = insegui(t.giro, giro, c.ritardo, dt);
      t.alto = insegui(t.alto, alto, c.ritardo * 1.3, dt);
      t.nodo.rotation.set(THREE.MathUtils.degToRad(t.alto), -THREE.MathUtils.degToRad(t.giro), -THREE.MathUtils.degToRad(t.giro) * 0.08, 'YXZ');
    });
  }
}
