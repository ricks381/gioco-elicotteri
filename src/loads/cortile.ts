import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { Cinghie } from './cinghie';
import { STRATI, strato } from '../fx/ombre';
import type { Rilievo } from '../world/rilievo';
import { CARICHI, type IdCarico } from './dati';
import { Funi } from './funi';
import { Insieme, type Modelli } from './modelli';
import { caricaPosti, OGGETTI, postoIniziale, salvaPosti, type Oggetto, type Posto } from './posti';

/** Un oggetto del piazzale: dove sta, le sue cinghie e come si disegna. */
export class Pezzo extends Cinghie {
  readonly gruppo = new THREE.Group();
  /** In movimento o appeso: si disegna da solo, con le cinghie della corda. */
  vivo = false;
  private readonly livelli: THREE.Mesh[];
  private contorno: THREE.Mesh | null = null;

  readonly id: string;
  readonly cosa: IdCarico;

  /** `inizio` = dove sta all'inizio e dove torna riordinando. */
  constructor(dati: Oggetto, private readonly modelli: Modelli, readonly inizio: Posto, posto: Posto | null) {
    super(CARICHI[dati.cosa], posto ?? inizio);
    this.id = dati.id;
    this.cosa = dati.cosa;
    this.livelli = [modelli.mesh(dati.cosa, 0), modelli.mesh(dati.cosa, 1)];
    this.gruppo.add(...this.livelli);
    this.gruppo.name = dati.id;
    this.disponi(0);
  }

  /** Accende il contorno giallo. */
  segnala(si: boolean): void {
    if (si && !this.contorno) this.gruppo.add((this.contorno = this.modelli.contorno(this.modelli.geometria(this.cosa, 1))));
    if (this.contorno) this.contorno.visible = si;
  }

  private quale = 0;

  /** In quale mappa delle ombre va. */
  inStrato(s: number): void {
    if (s !== this.quale) strato(this.gruppo, (this.quale = s));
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
  /** Per ogni materiale: i pezzi, e i loro disegni d'insieme leggero e minimo. */
  private readonly insiemi: { pezzi: Pezzo[]; livelli: [Insieme, Insieme] }[];
  private readonly ferme = new Funi(32_000);
  private readonly conCinghie = new Set<Pezzo>();
  private daRifare = true;
  private readonly vicini = new Set<Pezzo>();

  constructor(readonly modelli: Modelli, rilievo: Rilievo) {
    const posti = caricaPosti();
    this.pezzi = OGGETTI.map((o) => new Pezzo(o, modelli, postoIniziale(o, rilievo), posti.get(o.id)!));
    const materiali = [...new Set(this.pezzi.map((p) => modelli.materialeDi(p.cosa)))];
    this.insiemi = materiali.map((m) => {
      const pezzi = this.pezzi.filter((p) => modelli.materialeDi(p.cosa) === m);
      const nomi = pezzi.map((p) => p.cosa);
      return { pezzi, livelli: [new Insieme(modelli, nomi, 1), new Insieme(modelli, nomi, 2)] };
    });
    this.gruppo.add(this.ferme.mesh, ...this.insiemi.flatMap((i) => i.livelli.map((l) => l.mesh)), ...this.pezzi.map((p) => p.gruppo));
    this.pezzi.forEach((p) => this.posato(p));
  }

  /** L'oggetto si è fermato qui: entra nel disegno d'insieme. */
  posato(p: Pezzo): void {
    p.vivo = false;
    p.inStrato(STRATI.mondo);
    const m = p.matrice();
    for (const { pezzi, livelli } of this.insiemi) {
      const i = pezzi.indexOf(p);
      if (i >= 0) for (const l of livelli) l.poni(i, m);
    }
    this.daRifare = true;
  }

  /** Comincia a muoversi: da ora si disegna da solo. */
  svegliato(p: Pezzo): void {
    p.vivo = true;
    this.daRifare = true;
  }

  aCasa(p: Pezzo): void {
    p.posto = p.inizio;
    p.imbraco.posa();
    this.posato(p);
  }

  /** Durante una missione gli oggetti sono i suoi: i posti scelti in Volo libero restano salvati come erano. */
  sospeso = false;

  salva(): void {
    if (!this.sospeso) salvaPosti(new Map(this.pezzi.map((p) => [p.id, p.posto])));
  }

  /** Rilegge i posti salvati: dopo un salvataggio importato. Solo fuori dal volo. */
  ricarica(): void {
    const posti = caricaPosti();
    for (const p of this.pezzi) {
      p.posto = posti.get(p.id) ?? p.inizio;
      p.imbraco.posa();
      this.posato(p);
    }
  }

  /** Riporta tutto ai posti di partenza. */
  riordina(): void {
    for (const p of this.pezzi) this.aCasa(p);
    this.salva();
  }

  /** Abbastanza vicino, all'ultimo fotogramma, da distinguere le sue cinghie. */
  siVedonoCinghie(p: Pezzo): boolean {
    return this.conCinghie.has(p);
  }

  /** Da chiamare a ogni fotogramma, con la telecamera già al suo posto. */
  aggiorna(camera: THREE.PerspectiveCamera): void {
    const zoom = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(CONFIG.disegno.campoVisivo / 2));
    const c = CONFIG.carichi;
    for (const { pezzi, livelli } of this.insiemi) {
      pezzi.forEach((p, i) => {
        const d = camera.position.distanceTo(p.posto.posizione) * zoom;
        // chi è appena entrato in una fascia ci resta un po' più a lungo: niente andirivieni sul confine
        const vicino = d < c.dettaglio * (this.vicini.has(p) ? 1.08 : 1);
        if (vicino) this.vicini.add(p);
        else this.vicini.delete(p);
        const cinghie = d < c.lontano * (this.conCinghie.has(p) ? 1.1 : 1);
        if (cinghie !== this.conCinghie.has(p)) {
          if (cinghie) this.conCinghie.add(p);
          else this.conCinghie.delete(p);
          this.daRifare = true;
        }
        p.gruppo.visible = d < c.invisibili;
        p.gruppo.position.copy(p.posto.posizione);
        p.gruppo.quaternion.copy(p.posto.rotazione);
        p.disponi(vicino ? 0 : p.vivo ? 1 : 2);
        const insieme = !vicino && !p.vivo;
        livelli[0].mostra(i, insieme && cinghie);
        livelli[1].mostra(i, insieme && !cinghie && d < c.invisibili);
      });
      for (const l of livelli) l.finisci();
    }
    if (this.daRifare) {
      this.daRifare = false;
      this.ferme.inizia();
      for (const p of this.conCinghie) if (!p.vivo) for (const l of p.linee(1)) this.ferme.stendi(l);
      this.ferme.finisci();
    }
  }
}
