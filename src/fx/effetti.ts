import * as THREE from 'three/webgpu';
import type { Volo } from '../physics/volo';
import type { Composizione } from './composizione';
import { Granelli } from './granelli';
import { Nuvola, type FaroAcceso } from './nuvola';
import { Polvere } from './polvere';
import { Scarichi } from './scarichi';
import { aggiornaScia } from './scia';
import type { LeggiSuolo } from './superfici';
import type { Coppia, Numero } from './tipi';

/** La polvere si calcola trenta volte al secondo: tra un passo e l'altro le nuvole proseguono dritte. */
const PASSO = 1 / 30;
/** Metri in un solo passo oltre i quali non è volo ma una ripartenza da un altro posto. */
const SALTO = 25;

/** Tutto ciò che il rotore alza: mette insieme calcolo e disegno. */
export class Effetti {
  readonly polvere: Polvere;
  readonly granelli: Granelli;
  private readonly nuvola: Nuvola;
  private readonly scarichi: Scarichi;
  private attesa = 0;
  private readonly suolo = new THREE.Vector3();
  private readonly prima = new THREE.Vector3();

  constructor(immagini: readonly [THREE.Texture, THREE.Texture], private readonly composizione: Composizione, private readonly leggi: LeggiSuolo, quota: (p: Coppia) => Numero) {
    this.polvere = new Polvere(leggi);
    this.nuvola = new Nuvola(immagini, composizione.fondo);
    this.granelli = new Granelli(quota);
    this.scarichi = new Scarichi(composizione);
    composizione.aria.add(this.nuvola.gruppo);
  }

  passo(dt: number, volo: Volo, radice: THREE.Object3D, verso: THREE.Vector3): void {
    const { scia } = volo;
    this.attesa += dt;
    if (this.attesa < PASSO) return;
    this.attesa -= PASSO;
    // ripartito dalla base, da un luogo o dopo un incidente: la polvere di prima non lo segue
    const { posizione } = volo.adesso;
    if (posizione.distanceTo(this.prima) > SALTO) this.svuota();
    this.prima.copy(posizione);
    this.scarichi.passo(PASSO, volo, radice, this.polvere);
    this.polvere.passo(PASSO, scia, volo.letture.vento, verso, volo.adesso.posizione);
    this.granelli.passo(PASSO, scia, this.leggi);
    this.suolo.set((scia.da.x + scia.a.x) / 2, scia.suolo, (scia.da.y + scia.a.y) / 2);
  }

  /** Prima di disegnare. `quanti` = da 0 a 1: quanti granelli e nuvole regge il dispositivo. */
  aggiorna(camera: THREE.PerspectiveCamera, tempo: number, volo: Volo | null, radice: THREE.Object3D | null, quanti: number, faro: FaroAcceso | null): void {
    this.scarichi.aggiorna(camera, tempo, volo, radice);
    aggiornaScia(volo?.scia ?? null, tempo);
    this.polvere.abbondanza = quanti;
    this.granelli.aggiorna(tempo, quanti);
    this.composizione.sospesa = this.nuvola.aggiorna(this.polvere, camera, tempo, Math.min(PASSO, this.attesa), this.suolo, volo?.scia.forza ?? 0, faro);
  }

  svuota(): void {
    this.polvere.svuota();
    this.granelli.svuota();
  }
}
