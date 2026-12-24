import * as THREE from 'three/webgpu';
import type { VentoRotore } from '../physics/ventoRotore';
import type { Composizione } from './composizione';
import { Granelli } from './granelli';
import { Nuvola, type FaroAcceso } from './nuvola';
import { Polvere } from './polvere';
import { aggiornaScia } from './scia';
import type { LeggiSuolo } from './superfici';
import type { Coppia, Numero } from './tipi';

/** La polvere si calcola trenta volte al secondo: tra un passo e l'altro le nuvole proseguono dritte. */
const PASSO = 1 / 30;

/** Tutto ciò che il rotore alza: mette insieme calcolo e disegno. */
export class Effetti {
  readonly polvere: Polvere;
  readonly granelli: Granelli;
  private readonly nuvola: Nuvola;
  private attesa = 0;
  private readonly suolo = new THREE.Vector3();

  constructor(immagini: readonly [THREE.Texture, THREE.Texture], private readonly composizione: Composizione, private readonly leggi: LeggiSuolo, quota: (p: Coppia) => Numero) {
    this.polvere = new Polvere(leggi);
    this.nuvola = new Nuvola(immagini, composizione.fondo);
    this.granelli = new Granelli(quota);
    composizione.aria.add(this.nuvola.gruppo);
  }

  passo(dt: number, scia: VentoRotore, vento: THREE.Vector3, verso: THREE.Vector3, dove: THREE.Vector3): void {
    this.attesa += dt;
    if (this.attesa < PASSO) return;
    this.attesa -= PASSO;
    this.polvere.passo(PASSO, scia, vento, verso, dove);
    this.granelli.passo(PASSO, scia, this.leggi);
    this.suolo.set((scia.da.x + scia.a.x) / 2, scia.suolo, (scia.da.y + scia.a.y) / 2);
  }

  /** Prima di disegnare. `quanti` = da 0 a 1: quanti granelli e nuvole regge il dispositivo. */
  aggiorna(camera: THREE.PerspectiveCamera, tempo: number, scia: VentoRotore | null, quanti: number, faro: FaroAcceso | null): void {
    aggiornaScia(scia, tempo);
    this.polvere.abbondanza = quanti;
    this.granelli.aggiorna(tempo, quanti);
    this.composizione.sospesa = this.nuvola.aggiorna(this.polvere, camera, tempo, Math.min(PASSO, this.attesa), this.suolo, faro);
  }

  svuota(): void {
    this.polvere.svuota();
    this.granelli.svuota();
  }
}
