import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import type { Visitatore } from './costruzioni';
import { Figura, PEZZI, pezzi, type Segnale, type Vestito } from './figura';
import { LUOGHI } from './luoghi';
import { Mobili } from './mobili';
import type { Muratura } from './muratura';

interface Dove {
  x: number;
  z: number;
}
const { base, porto, rifugio, segheria, paese } = LUOGHI;
/** Dove c'è sempre qualcuno, anche in Volo libero: al massimo tre persone per posto. */
const RITROVI: readonly (readonly Dove[])[] = [
  [{ x: base.x + 16, z: base.z - 34 }, { x: base.x + 18, z: base.z - 35.5 }],
  [{ x: porto.x + 114, z: porto.z - 158 }, { x: porto.piazzola.x + 21, z: porto.piazzola.z - 12 }],
  [{ x: rifugio.x + 12, z: rifugio.z - 13 }, { x: rifugio.x + 16, z: rifugio.z - 12 }],
  [{ x: segheria.x + 26, z: segheria.z + 40 }],
  [{ x: paese.campo.x + 22, z: paese.campo.z - 6 }, { x: paese.campo.x + 23.5, z: paese.campo.z - 4 }],
  // sulla spiaggia, dove finisce il primo volo
  [{ x: -331, z: 2448 }, { x: -329, z: 2450 }, { x: -324, z: 2447 }],
];

const VESTITI: readonly Vestito[] = [
  { giacca: '#a83a2c', calzoni: '#2e3a4d', testa: '#e0b84a', pelle: '#c08e6b' },
  { giacca: '#2f6f8f', calzoni: '#57503f', testa: '#3a2a20', pelle: '#a87452', capelli: '#2a1d15', barba: true },
  { giacca: '#d8a02e', calzoni: '#33363b', testa: '#6d7f86', pelle: '#cf9f7e', capelli: '#7a5a38' },
];

/** Le persone a terra che salutano chi vola: tre in tutto, in un disegno solo, spostate dove si sta andando. */
export class Persone {
  readonly mobili: Mobili;
  private readonly figure: Figura[];
  private dove: readonly Dove[] = [];
  /** In missione stanno dove dice la missione; `festa` = è andata bene. */
  missione: readonly Dove[] | null = null;
  festa = false;
  private tempo = 0;

  constructor(muratura: Muratura) {
    this.mobili = new Mobili(muratura, 'persone', VESTITI.flatMap(pezzi));
    this.figure = VESTITI.map((_, i) => new Figura(this.mobili, i * PEZZI, i * 1.7));
    this.mobili.mesh.visible = false;
  }

  aggiorna(camera: THREE.Vector3, dt: number, chi: Visitatore | null): void {
    const { mesh } = this.mobili;
    const c = CONFIG.persone;
    if (!chi) return void (mesh.visible = false);
    const vicino = (d: Dove) => Math.hypot(d.x - chi.p.x, d.z - chi.p.z);
    const dove = this.missione ?? RITROVI.reduce((a, b) => (vicino(b[0]!) < vicino(a[0]!) ? b : a));
    if (dove !== this.dove) {
      this.dove = dove;
      this.figure.forEach((f, i) => {
        const d = dove[i];
        if (!d) return f.nascondi();
        f.posto.set(d.x, Math.max(0, chi.mondo.appoggio(d.x, d.z).quota), d.z);
        f.giro = Math.atan2(d.x - chi.p.x, d.z - chi.p.z);
      });
    }
    mesh.visible = dove.some((_, i) => camera.distanceTo(this.figure[i]!.posto) < c.vista);
    if (!mesh.visible) return;
    this.tempo += dt;
    dove.forEach((d, i) => {
      const f = this.figure[i]!;
      const m = vicino(d);
      let s: Segnale = 'riposo';
      if (this.festa) s = 'chiama';
      else if (m < c.vede && m > c.zitto) {
        // salutano un po' per volta, non tutti insieme e non di continuo
        const giro = (this.tempo + i * 2.3) % c.ogni;
        if (giro < c.per) s = this.missione && m > c.chiama ? 'chiama' : 'saluta';
      }
      f.muovi(dt, s, Math.atan2(d.x - chi.p.x, d.z - chi.p.z), chi.soffio(d.x, d.z));
    });
  }
}
