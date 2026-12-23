import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { Cinghie } from './cinghie';
import { CARICHI, ID_CARICHI, type IdCarico } from './dati';
import { Funi } from './funi';
import { Insieme, type Modelli } from './modelli';
import { caricaPosti, postoIniziale, salvaPosti, type Posto } from './posti';

/** Un oggetto del piazzale: dove sta, le sue cinghie e come si disegna. */
export class Pezzo extends Cinghie {
  readonly gruppo = new THREE.Group();
  /** In movimento o appeso: si disegna da solo, con le cinghie della corda. */
  vivo = false;
  private readonly livelli: THREE.Mesh[];
  private contorno: THREE.Mesh | null = null;

  constructor(readonly id: IdCarico, private readonly modelli: Modelli, posto: Posto) {
    super(CARICHI[id], posto);
    this.livelli = [modelli.mesh(id, 0), modelli.mesh(id, 1)];
    this.gruppo.add(...this.livelli);
    this.gruppo.name = id;
    this.disponi(0);
  }

  /** Accende il contorno giallo. */
  segnala(si: boolean): void {
    if (si && !this.contorno) this.gruppo.add((this.contorno = this.modelli.contorno(this.modelli.geometria(this.id, 1))));
    if (this.contorno) this.contorno.visible = si;
  }

  /** Livello di dettaglio: 0 completo, 1 leggero, altrimenti ci pensa il disegno d'insieme. */
  disponi(livello: number): void {
    this.livelli.forEach((m, i) => (m.visible = i === livello));
  }
}

/** Gli oggetti da sollevare. Quelli fermi e lontani si disegnano tutti insieme, quelli vicini o in volo uno per uno. */
export class Cortile {
  readonly gruppo = new THREE.Group();
  readonly pezzi: readonly Pezzo[];
  private readonly insiemi: [Insieme, Insieme];
  private readonly ferme = new Funi(24_000);
  private daRifare = true;
  private readonly vicini = new Set<Pezzo>();

  constructor(readonly modelli: Modelli) {
    const posti = caricaPosti();
    this.pezzi = ID_CARICHI.map((id) => new Pezzo(id, modelli, posti.get(id)!));
    this.insiemi = [new Insieme(modelli, ID_CARICHI, 1), new Insieme(modelli, ID_CARICHI, 2)];
    this.gruppo.add(this.ferme.mesh, ...this.insiemi.map((i) => i.mesh), ...this.pezzi.map((p) => p.gruppo));
    this.pezzi.forEach((p) => this.posato(p));
  }

  pezzo(id: IdCarico): Pezzo {
    return this.pezzi.find((p) => p.id === id)!;
  }

  /** L'oggetto si è fermato qui: entra nel disegno d'insieme. */
  posato(p: Pezzo): void {
    p.vivo = false;
    const m = p.matrice();
    const i = this.pezzi.indexOf(p);
    for (const s of this.insiemi) s.poni(i, m);
    this.daRifare = true;
  }

  /** Comincia a muoversi: da ora si disegna da solo. */
  svegliato(p: Pezzo): void {
    p.vivo = true;
    this.daRifare = true;
  }

  aCasa(p: Pezzo): void {
    p.posto = postoIniziale(p.id);
    p.imbraco.posa();
    this.posato(p);
  }

  salva(): void {
    salvaPosti(new Map(this.pezzi.map((p) => [p.id, p.posto])));
  }

  /** Riporta tutto ai posti di partenza. */
  riordina(): void {
    for (const p of this.pezzi) this.aCasa(p);
    this.salva();
  }

  /** Da chiamare a ogni fotogramma, con la telecamera già al suo posto. */
  aggiorna(camera: THREE.PerspectiveCamera): void {
    const zoom = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(CONFIG.disegno.campoVisivo / 2));
    const c = CONFIG.carichi;
    let vicinissimo = Infinity;
    this.pezzi.forEach((p, i) => {
      const d = camera.position.distanceTo(p.posto.posizione) * zoom;
      const vicino = d < c.dettaglio * (this.vicini.has(p) ? 1.08 : 1);
      if (vicino) this.vicini.add(p);
      else this.vicini.delete(p);
      p.gruppo.position.copy(p.posto.posizione);
      p.gruppo.quaternion.copy(p.posto.rotazione);
      p.disponi(vicino ? 0 : p.vivo ? 1 : 2);
      const insieme = !vicino && !p.vivo;
      for (const s of this.insiemi) s.mostra(i, insieme);
      if (insieme) vicinissimo = Math.min(vicinissimo, d);
    });
    this.insiemi[0].mesh.visible = vicinissimo < c.lontano;
    this.insiemi[1].mesh.visible = !this.insiemi[0].mesh.visible && vicinissimo < Infinity;
    if (this.daRifare) {
      this.daRifare = false;
      this.ferme.inizia();
      for (const p of this.pezzi) if (!p.vivo) for (const l of p.linee(1)) this.ferme.stendi(l);
      this.ferme.finisci();
    }
  }
}
