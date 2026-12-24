import * as THREE from 'three/webgpu';
import type { Ostacolo } from '../physics/mondo';
import { aeroporto, antennaRadar } from './aeroporto';
import type { Campo } from './campo';
import type { Cantiere } from './cantiere';
import { Luci, type Luce } from './luci';
import { Muratura } from './muratura';
import type { Superfici } from './superfici';

/** Oltre questa distanza dal bordo di un quartiere si vedono solo i pezzi grandi. */
interface Zona {
  pezzi: THREE.Mesh[];
  centro: THREE.Vector3;
  raggio: number;
  /** Metri oltre i quali non si disegna più. */
  fino: number;
}

/** Tutto ciò che l'uomo ha costruito sulla mappa: aeroporto, isolotto, paese, porto e gli altri luoghi. */
export class Costruzioni {
  readonly gruppo = new THREE.Group();
  readonly ostacoli: Ostacolo[] = [];
  readonly muratura: Muratura;
  private readonly luci: Luci;
  private readonly zone: Zona[] = [];
  private readonly radar: THREE.Mesh;

  constructor(superfici: Superfici, campo: Campo) {
    this.muratura = new Muratura(superfici);
    const luci: Luce[] = [];
    const a = aeroporto(luci);
    this.zona('aeroporto-terra', a.terra, 9000, true);
    this.zona('aeroporto', a.muri, 6500);
    for (const m of a.maniche) campo.manicaAVento(...m);
    const r = antennaRadar(this.muratura.materiale);
    r.ferma.ostacoli.forEach((o) => this.ostacoli.push({ ...o, x: o.x + a.radar[0], y: o.y + a.radar[1], z: o.z + a.radar[2] }));
    const base = r.ferma.mesh(this.muratura.materiale, 'radar-base');
    base.position.set(...a.radar);
    base.updateMatrix();
    r.gira.position.set(a.radar[0], a.radar[1] + 10, a.radar[2]);
    this.radar = r.gira;
    this.gruppo.add(base, r.gira);

    this.luci = new Luci(luci, this.muratura.notte);
    this.gruppo.add(this.luci.mesh);
  }

  private zona(nome: string, c: Cantiere, fino: number, terra = false): void {
    const m = c.mesh(terra ? this.muratura.aTerra : this.muratura.materiale, nome, !terra);
    this.ostacoli.push(...c.ostacoli);
    this.gruppo.add(m);
    const s = m.geometry.boundingSphere!;
    this.zone.push({ pezzi: [m], centro: s.center, raggio: s.radius, fino });
  }

  /** `sole` = altezza del sole, da −1 a 1: al tramonto si accendono finestre e lampioni. */
  aggiorna(camera: THREE.Vector3, sole: number, tempo: number): void {
    this.muratura.notte.value = THREE.MathUtils.smoothstep(-sole, -0.16, 0.03);
    for (const z of this.zone) {
      const vicino = camera.distanceTo(z.centro) - z.raggio < z.fino;
      for (const p of z.pezzi) p.visible = vicino;
    }
    this.radar.rotation.y = -tempo * 1.25;
    this.luci.aggiorna(tempo);
  }
}
