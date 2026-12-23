import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { CARICHI, ID_CARICHI, type DatiCarico, type IdCarico } from './dati';
import { Funi, type Linea, type Trama } from './funi';
import { Imbraco } from './imbraco';
import { Insieme, type Modelli } from './modelli';
import { caricaPosti, postoIniziale, salvaPosti, type Posto } from './posti';

/** Colori delle cinghie secondo la portata di ognuna, come quelle vere: viola 1 t, verde 2 t, gialla 3 t, grigia 4 t, rossa 5 t, arancione oltre. */
const PORTATE: readonly [number, string][] = [[1000, '#5b4a8c'], [2000, '#3f7a3c'], [3000, '#d9a21b'], [4000, '#7d8080'], [5000, '#a8322a'], [Infinity, '#d56a1a']];
const CORDA = '#8d7a54';
const ACCIAIO = '#8f9194';

const TRAME: Record<DatiCarico['imbraco'], { trama: Trama; largo: number; spesso: number }> = {
  cinghie: { trama: 'fettuccia', largo: 0.038, spesso: 0.006 },
  fasce: { trama: 'fettuccia', largo: 0.06, spesso: 0.007 },
  rete: { trama: 'intrecciata', largo: 0.016, spesso: 0.016 },
  cappio: { trama: 'acciaio', largo: 0.011, spesso: 0.011 },
  attacco: { trama: 'acciaio', largo: 0.008, spesso: 0.008 },
};

/** Un oggetto del piazzale: dove sta, le sue cinghie e come si disegna. */
export class Pezzo {
  readonly dati: DatiCarico;
  readonly gruppo = new THREE.Group();
  readonly imbraco: Imbraco;
  /** Posizione che si vede in questo momento. */
  posto: Posto;
  /** In movimento o appeso: si disegna da solo, con le cinghie della corda. */
  vivo = false;
  private readonly livelli: THREE.Mesh[];
  private contorno: THREE.Mesh | null = null;
  private readonly funi: { trama: Trama; largo: number; spesso: number; colore: THREE.Color };

  constructor(readonly id: IdCarico, private readonly modelli: Modelli, posto: Posto) {
    this.dati = CARICHI[id];
    this.posto = posto;
    this.imbraco = new Imbraco(this.dati);
    this.livelli = [modelli.mesh(id, 0), modelli.mesh(id, 1)];
    this.gruppo.add(...this.livelli);
    this.gruppo.name = id;
    const t = TRAME[this.dati.imbraco];
    const colore = t.trama === 'fettuccia' ? PORTATE.find(([p]) => (this.dati.massa * 2.5) / this.dati.punti.length <= p)![1] : t.trama === 'acciaio' ? ACCIAIO : CORDA;
    // la fettuccia di una cinghia da cinque tonnellate è larga il doppio di quella da una
    const largo = t.trama === 'fettuccia' ? THREE.MathUtils.clamp(0.022 + (this.dati.massa / this.dati.punti.length) * 1.1e-5, 0.022, 0.06) : t.largo;
    this.funi = { ...t, largo, colore: new THREE.Color(colore) };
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

  matrice(): THREE.Matrix4 {
    return new THREE.Matrix4().compose(this.posto.posizione, this.posto.rotazione, new THREE.Vector3(1, 1, 1));
  }

  /** Le cinghie e il loro anello, nel mondo. `k` = quanto manca al prossimo passo; `anello` = dove sta il gancio che le tiene. */
  linee(k: number, anello?: THREE.Vector3): Linea[] {
    const m = this.matrice();
    const p = new THREE.Vector3();
    const esce: Linea[] = this.imbraco.tiranti.map((t) => {
      const punti = new Float64Array(t.x.length);
      for (let i = 0; i < t.x.length; i += 3) {
        p.set(t.prima[i]! + (t.x[i]! - t.prima[i]!) * k, t.prima[i + 1]! + (t.x[i + 1]! - t.prima[i + 1]!) * k, t.prima[i + 2]! + (t.x[i + 2]! - t.prima[i + 2]!) * k);
        if (anello && i === t.x.length - 3) p.copy(anello);
        else p.applyMatrix4(m);
        p.toArray(punti, i);
      }
      return { ...this.funi, punti, fitta: 2 };
    });
    // l'anello a cui si aggancia: in piedi quando è tirato, sdraiato quando è posato
    const centro = anello?.clone() ?? new THREE.Vector3().lerpVectors(this.imbraco.anelloPrima, this.imbraco.anello, k).applyMatrix4(m);
    const n = esce[0]!.punti.length;
    const verso = new THREE.Vector3();
    for (const l of esce) verso.add(p.set(l.punti[n - 6]!, l.punti[n - 5]!, l.punti[n - 4]!).sub(centro).normalize());
    const steso = verso.length() < 0.35 * esce.length || Math.abs(verso.y) < 0.4 * verso.length();
    const u = new THREE.Vector3(1, 0, 0).applyQuaternion(this.posto.rotazione).setY(0).normalize();
    const w = steso ? new THREE.Vector3(-u.z, 0, u.x) : verso.normalize();
    if (!steso) u.addScaledVector(w, -u.dot(w)).normalize();
    const r = THREE.MathUtils.clamp(0.05 + this.dati.massa * 4e-6, 0.05, 0.085);
    const giro = new Float64Array(36);
    const c = steso ? centro : centro.clone().addScaledVector(w, r * 0.9);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      p.copy(c).addScaledVector(u, Math.cos(a) * r * 0.8).addScaledVector(w, Math.sin(a) * r * (steso ? 0.8 : 1.15)).toArray(giro, i * 3);
    }
    esce.push({ punti: giro, trama: 'acciaio', largo: r * 0.2, spesso: r * 0.2, colore: new THREE.Color(ACCIAIO), chiusa: true, fitta: 2 });
    return esce;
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
