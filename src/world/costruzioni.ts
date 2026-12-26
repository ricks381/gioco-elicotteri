import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import type { MondoFisico, Ostacolo } from '../physics/mondo';
import type { Onde } from '../physics/onde';
import { aeroporto, antennaRadar, type Riquadro } from './aeroporto';
import { Aria } from './aria';
import { Barche } from './barche';
import type { Campo } from './campo';
import type { Cantiere, V3 } from './cantiere';
import { deserto, rifugio, segheria, vetta } from './fuorimano';
import { Pavimenti } from './erba';
import { Gabbiani } from './gabbiani';
import { Fascio, isolotto } from './isolotto';
import { Luci, type Luce } from './luci';
import { Muratura } from './muratura';
import { paese } from './paese';
import { porto } from './porto';
import { fermo, presenze } from './presenze';
import type { Rilievo } from './rilievo';
import { Rocce } from './rocce';
import { Persone } from './persone';
import { Segnalatore } from './segnalatore';
import { strade, Torrente } from './strade';
import type { Superfici } from './superfici';
import { Traffico } from './traffico';

/** Un quartiere: un solo disegno, nascosto quando è troppo lontano per vedersi. */
interface Zona {
  pezzo: THREE.Mesh;
  centro: THREE.Vector3;
  raggio: number;
  /** Metri oltre i quali non si disegna più. */
  fino: number;
}

/** Quello che chi sta a terra vede dell'elicottero in volo. */
export interface Visitatore {
  p: THREE.Vector3;
  /** Prua in radianti e altezza dal suolo in metri. */
  prua: number;
  alto: number;
  /** Il rotore gira. */
  gira: boolean;
  /** Aria che spinge a terra in un punto, in metri al secondo. */
  soffio: (x: number, z: number) => number;
  mondo: MondoFisico;
}

/** Tutto ciò che l'uomo ha costruito sulla mappa: aeroporto, isolotto, paese, porto e gli altri luoghi. */
export class Costruzioni {
  readonly gruppo = new THREE.Group();
  readonly ostacoli: Ostacolo[] = [];
  readonly muratura: Muratura;
  /** Rullaggi e piazzali dell'aeroporto. */
  readonly asfalti: readonly Riquadro[];
  private readonly luci: Luci;
  /** Dove non cresce l'erba. */
  readonly pavimenti = new Pavimenti();
  private readonly zone: Zona[] = [];
  private readonly camini: V3[] = [];
  private readonly aste: Cantiere['aste'] = [];
  private readonly radar: THREE.Mesh;
  readonly rocce: Rocce;
  private readonly fascio: Fascio;
  private readonly torrente: Torrente;
  private readonly barche: Barche;
  private readonly traffico: Traffico;
  private readonly gabbiani: Gabbiani;
  readonly segnalatore: Segnalatore;
  readonly persone: Persone;
  private readonly aria: Aria;

  constructor(superfici: Superfici, terreno: Superfici, campo: Campo, rilievo: Rilievo) {
    this.muratura = new Muratura(superfici);
    this.rocce = new Rocce(terreno);
    this.gruppo.add(this.rocce.gruppo);
    const luci: Luce[] = [];
    const a = aeroporto(luci);
    this.asfalti = a.asfalti;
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
    // oltre i 900 metri la strada è già disegnata dal terreno
    for (const s of strade(rilievo)) this.zona('strada', s, 950, true);
    campo.maniche([...a.maniche, ...i.maniche]);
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
    this.barche = new Barche(this.muratura, rilievo);
    this.ostacoli.push(...this.barche.ostacoli);
    this.traffico = new Traffico(this.muratura, rilievo);
    this.gabbiani = new Gabbiani(rilievo);
    this.segnalatore = new Segnalatore(this.muratura, rilievo);
    this.persone = new Persone(this.muratura);
    this.aria = new Aria(this.camini, this.aste, this.muratura.grana, this.muratura.notte);
    this.gruppo.add(this.barche.gruppo, this.traffico.mobili.mesh, this.gabbiani.mesh, this.segnalatore.mobili.mesh, this.persone.mobili.mesh, this.aria.gruppo);
    presenze.aggiungi(...this.barche.flotte.map((f) => f.mobili), this.traffico.mobili, this.segnalatore.mobili, this.persone.mobili);
    this.ostacoli.forEach((o) => this.pavimenti.ostacolo(o));
    this.luci = new Luci(luci, this.muratura.notte);
    this.gruppo.add(this.luci.mesh);
  }

  private zona(nome: string, c: Cantiere, fino: number, terra = false): void {
    const m = c.mesh(terra ? this.muratura.aTerra : this.muratura.materiale, nome, !terra);
    this.ostacoli.push(...c.ostacoli);
    this.rocce.metti(nome, c.massi);
    this.camini.push(...c.camini);
    this.aste.push(...c.aste);
    if (terra) this.pavimenti.pavimento(m.geometry);
    this.gruppo.add(m);
    presenze.aggiungi(fermo(m));
    const s = m.geometry.boundingSphere!;
    this.zone.push({ pezzo: m, centro: s.center, raggio: s.radius, fino });
  }

  /** `sole` = altezza del sole, da −1 a 1: al tramonto si accendono finestre e lampioni. */
  aggiorna(camera: THREE.Vector3, sole: number, tempo: number, dt: number, vento: THREE.Vector3, onde: Onde, chi: Visitatore | null): void {
    this.muratura.notte.value = THREE.MathUtils.smoothstep(-sole, -0.16, 0.03);
    this.muratura.tempo.value = tempo % 1024;
    for (const z of this.zone) z.pezzo.visible = camera.distanceTo(z.centro) - z.raggio < z.fino;
    this.radar.rotation.y = -tempo * 1.25;
    this.rocce.aggiorna(camera);
    this.fascio.aggiorna((tempo * 2 * Math.PI) / CONFIG.edifici.giroFaro, this.muratura.notte.value);
    this.torrente.aggiorna(tempo);
    this.luci.aggiorna(tempo);
    this.barche.aggiorna(camera, onde, tempo);
    this.traffico.aggiorna(camera, dt, chi, chi?.mondo ?? null);
    this.gabbiani.aggiorna(camera, dt, chi);
    const { x, z } = this.segnalatore.posto;
    this.segnalatore.aggiorna(camera, dt, chi && { ...chi, vento: chi.soffio(x, z) });
    this.persone.aggiorna(camera, dt, chi);
    this.aria.aggiorna(vento, tempo);
  }
}
