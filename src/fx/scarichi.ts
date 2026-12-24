import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { limita } from '../physics/numeri';
import type { Volo } from '../physics/volo';
import type { Composizione } from './composizione';
import type { Polvere } from './polvere';

const VERSI = [1, -1] as const;

/** Ciò che esce dagli scarichi dei motori: aria calda che fa tremolare lo sfondo e, all'accensione, un po' di fumo. */
export class Scarichi {
  private attesa = 0;
  private readonly da = new THREE.Vector3();
  private readonly verso = new THREE.Vector3();

  constructor(private readonly composizione: Composizione) {}

  /** Bocca di uno scarico e direzione del getto nel mondo. */
  private bocca(volo: Volo, radice: THREE.Object3D, lato: 1 | -1): void {
    const s = volo.dati.scarico;
    this.da.set(s.da[0] * lato, s.da[1], s.da[2]).applyQuaternion(radice.quaternion).add(radice.position);
    this.verso.set(s.verso[0] * lato, s.verso[1], s.verso[2]).normalize().applyQuaternion(radice.quaternion);
  }

  /** Fumo leggero dei primi secondi, quando la turbina prende. */
  passo(dt: number, volo: Volo, radice: THREE.Object3D, polvere: Polvere): void {
    const c = CONFIG.scarichi;
    if (volo.motore.stato !== 'avviamento' || volo.giri > c.fumoFinoA) return;
    this.attesa += dt * c.sbuffi;
    for (; this.attesa >= 1; this.attesa--) {
      const forza = 1 - volo.giri / c.fumoFinoA;
      for (const lato of VERSI) {
        this.bocca(volo, radice, lato);
        polvere.sbuffo(this.da, this.verso.multiplyScalar(c.getto * 0.35), volo.dati.scarico.raggio * 1.3, c.fumo * forza, c.vitaFumo);
      }
    }
  }

  /** Dove sta sullo schermo l'aria calda di ciascuno scarico. */
  aggiorna(camera: THREE.PerspectiveCamera, tempo: number, volo: Volo | null, radice: THREE.Object3D | null): void {
    const { calore } = this.composizione;
    const c = CONFIG.scarichi;
    const caldo = volo && radice ? limita(volo.giri * 1.4 - 0.2, 0, 1) * (0.55 + 0.45 * limita(volo.letture.potenza, 0, 1)) : 0;
    calore.tempo.value = tempo % 512;
    calore.quanto.value = 0;
    if (!volo || !radice || caldo < 0.02) return;
    const spinge = new THREE.Vector3();
    const occhio = new THREE.Vector3();
    VERSI.forEach((lato, i) => {
      this.bocca(volo, radice, lato);
      const getto = calore.getti[i]!;
      const raggi = calore.raggi[i]!;
      // il getto rallenta e l'aria attorno lo porta via: quella della corsa e quella che scende dal rotore
      spinge.copy(volo.letture.vento).sub(volo.letture.velocita).multiplyScalar(0.35);
      spinge.y -= volo.scia.forza * 0.25;
      const fine = this.verso.multiplyScalar(c.getto).add(spinge).setLength(c.lungo).add(this.da);
      const vicino = -occhio.copy(this.da).applyMatrix4(camera.matrixWorldInverse).z;
      const lontano = -occhio.copy(fine).applyMatrix4(camera.matrixWorldInverse).z;
      if (Math.min(vicino, lontano) < 0.5) return void raggi.value.set(0, 0, 0, 0);
      const a = this.da.project(camera);
      const b = fine.project(camera);
      // in altezze di schermo, così un metro è uguale in tutte le direzioni
      const metro = camera.projectionMatrix.elements[5]! / 2;
      getto.value.set((a.x / 2 + 0.5) * camera.aspect, 0.5 - a.y / 2, (b.x / 2 + 0.5) * camera.aspect, 0.5 - b.y / 2);
      raggi.value.set((volo.dati.scarico.raggio * metro) / vicino, (c.largo * metro) / lontano, Math.min(vicino, lontano), metro / vicino);
      calore.quanto.value = caldo;
    });
    calore.aspetto.value = camera.aspect;
  }
}
