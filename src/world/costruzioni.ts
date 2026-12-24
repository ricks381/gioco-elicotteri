import * as THREE from 'three/webgpu';
import type { Ostacolo } from '../physics/mondo';
import { aeroporto, antennaRadar } from './aeroporto';
import type { Campo } from './campo';
import type { Cantiere } from './cantiere';
import { deserto, rifugio, segheria, vetta } from './fuorimano';
import { Fascio, isolotto } from './isolotto';
import { Luci, type Luce } from './luci';
import { Muratura } from './muratura';
import { paese } from './paese';
import { porto } from './porto';
import type { Rilievo } from './rilievo';
import { Rocce } from './rocce';
import { strade, Torrente } from './strade';
import type { Superfici } from './superfici';

/** Un quartiere: un solo disegno, nascosto quando è troppo lontano per vedersi. */
interface Zona {
  pezzo: THREE.Mesh;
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
  readonly rocce: Rocce;
  private readonly fascio: Fascio;
  private readonly torrente: Torrente;

  constructor(superfici: Superfici, terreno: Superfici, campo: Campo, rilievo: Rilievo) {
    this.muratura = new Muratura(superfici);
    this.rocce = new Rocce(terreno);
    this.gruppo.add(this.rocce.gruppo);
    const luci: Luce[] = [];
    const a = aeroporto(luci);
    this.zona('aeroporto-terra', a.terra, 9000, true);
    this.zona('aeroporto', a.muri, 6500);
    const i = isolotto(luci, rilievo);
    this.zona('isolotto', i.muri, 6000);
    this.zona('isolotto-terra', i.terra, 1500, true);
    const p = porto(luci, rilievo);
    this.zona('porto', p.muri, 6000);
    this.zona('porto-terra', p.terra, 5000, true);
    const c = paese(luci, rilievo);
    c.muri.forEach((m, k) => this.zona(`paese-${k}`, m, 5500));
    this.zona('paese-terra', c.terra, 3500, true);
    this.zona('rifugio', rifugio(luci, rilievo), 3500);
    this.zona('vetta', vetta(luci, rilievo), 2500);
    this.zona('segheria', segheria(luci, rilievo), 3000);
    this.zona('deserto', deserto(luci, rilievo), 3500);
    for (const s of strade(rilievo)) this.zona('strada', s, 1300, true);
    for (const m of [...a.maniche, ...i.maniche]) campo.manicaAVento(...m);
    const r = antennaRadar(this.muratura.materiale);
    r.ferma.ostacoli.forEach((o) => this.ostacoli.push({ ...o, x: o.x + a.radar[0], y: o.y + a.radar[1], z: o.z + a.radar[2] }));
    const base = r.ferma.mesh(this.muratura.materiale, 'radar-base');
    base.position.set(...a.radar);
    base.updateMatrix();
    r.gira.position.set(a.radar[0], a.radar[1] + 10, a.radar[2]);
    this.radar = r.gira;
    this.gruppo.add(base, r.gira);

    this.fascio = new Fascio(this.muratura.notte);
    this.torrente = new Torrente(rilievo, this.muratura.grana);
    this.zona('tombini', this.torrente.tombini, 1500);
    this.gruppo.add(this.fascio.gruppo, this.torrente.mesh);
    this.luci = new Luci(luci, this.muratura.notte);
    this.gruppo.add(this.luci.mesh);
  }

  private zona(nome: string, c: Cantiere, fino: number, terra = false): void {
    const m = c.mesh(terra ? this.muratura.aTerra : this.muratura.materiale, nome, !terra);
    this.ostacoli.push(...c.ostacoli);
    this.rocce.metti(nome, c.massi);
    this.gruppo.add(m);
    const s = m.geometry.boundingSphere!;
    this.zone.push({ pezzo: m, centro: s.center, raggio: s.radius, fino });
  }

  /** `sole` = altezza del sole, da −1 a 1: al tramonto si accendono finestre e lampioni. */
  aggiorna(camera: THREE.Vector3, sole: number, tempo: number): void {
    this.muratura.notte.value = THREE.MathUtils.smoothstep(-sole, -0.16, 0.03);
    for (const z of this.zone) z.pezzo.visible = camera.distanceTo(z.centro) - z.raggio < z.fino;
    this.radar.rotation.y = -tempo * 1.25;
    this.rocce.aggiorna(camera);
    this.fascio.aggiorna(tempo * 0.55, this.muratura.notte.value);
    this.torrente.aggiorna(tempo);
    this.luci.aggiorna(tempo);
  }
}
