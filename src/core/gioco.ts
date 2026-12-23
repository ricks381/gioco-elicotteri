import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CONFIG } from '../config';
import { ELICOTTERI, ID_ELICOTTERI, type GruppoParti, type IdElicottero } from '../vehicles/dati';
import { Elicottero } from '../vehicles/elicottero';
import { Piazzale } from '../world/piazzale';
import { CicloFisso } from './ciclo';
import { registraErrore } from './errori';
import type { Motore } from './motore';
import type { Parametri } from './parametri';
import { type Riassunto, Statistiche } from './statistiche';
import { type Inquadratura, tragitto } from './tragitto';

export type Vista = IdElicottero | 'entrambi';

export interface Misure extends Riassunto {
  msCpu: number;
  msGpu: number | null;
  larghezza: number;
  altezza: number;
  disegni: number;
  triangoli: number;
  memoria: number;
}

/** Stato e regole della scena: per ora la vetrina con i due elicotteri fermi sul piazzale. */
export class Gioco {
  readonly elicotteri = new Map<IdElicottero, Elicottero>();
  readonly ciclo = new CicloFisso(1 / CONFIG.fisica.passiAlSecondo, CONFIG.fisica.maxPassiPerFotogramma, (dt) => this.passo(dt));
  readonly statistiche = new Statistiche(600);
  /** Chiamata prima di ogni fotogramma (la usa la prova automatica). */
  primaDiDisegnare: ((dt: number) => void) | null = null;
  /** Avvisa il menu quando cambiano la vista o le parti mostrate, da qualunque parte arrivi il cambio. */
  alCambio: (() => void) | null = null;
  vista: Vista = 'entrambi';
  partiVisibili = false;
  inPausa = false;

  private piazzale!: Piazzale;
  private readonly controlli: OrbitControls;
  private readonly timer: THREE.GPUTimer;
  private readonly cpu = new Statistiche(120);
  private readonly gpu = new Statistiche(60);
  private misuraInCorso = false;
  private lavoro = { disegni: 0, triangoli: 0 };
  private ultimo: number | null = null;

  // telecamera della vetrina: stato precedente e attuale, per interpolare tra due passi di fisica
  private rotazione = { prima: 0, ora: 0 };
  private applicata = 0;
  private gira = true;
  private passaggio: { t: number; da: Inquadratura; a: Inquadratura } | null = null;
  private inProva: { elicottero: Elicottero; gruppo: GruppoParti; t: number } | null = null;

  constructor(readonly motore: Motore, private readonly parametri: Parametri) {
    const { camera, renderer } = motore;
    this.timer = new THREE.GPUTimer(renderer);
    this.controlli = new OrbitControls(camera, renderer.domElement);
    const v = CONFIG.vetrina;
    Object.assign(this.controlli, { enableDamping: true, dampingFactor: 0.08, enablePan: false, minDistance: v.distanzaMinima, maxDistance: v.distanzaMassima, maxPolarAngle: Math.PI * 0.62, rotateSpeed: 0.7 });
    this.controlli.addEventListener('start', () => {
      this.gira = false;
      this.passaggio = null;
    });
  }

  async carica(avanzamento: (frazione: number) => void): Promise<void> {
    const { renderer, scena, camera } = this.motore;
    const pesi = Object.values(ELICOTTERI).map((d) => __PESI__[d.file]!);
    const letti = pesi.map(() => 0);
    const totale = pesi.reduce((a, b) => a + b, 0);
    const [piazzale] = await Promise.all([
      Piazzale.crea(renderer, scena),
      ...ID_ELICOTTERI.map(async (id, i) => {
        const e = await Elicottero.carica(id, (byte) => {
          letti[i] = Math.min(byte, pesi[i]!);
          avanzamento((0.9 * letti.reduce((a, b) => a + b, 0)) / totale);
        });
        e.radice.position.x = id === 'seahawk' ? CONFIG.vetrina.postoSeahawk : CONFIG.vetrina.postoChinook;
        e.radice.rotation.y = -THREE.MathUtils.degToRad(this.parametri.hdg);
        this.elicotteri.set(id, e);
      }),
    ]);
    this.piazzale = piazzale;
    this.piazzale.ora(this.parametri.ora);
    for (const id of ID_ELICOTTERI) scena.add(this.elicotteri.get(id)!.radice);
    this.guarda(this.parametri.heli ?? 'entrambi', true);
    this.mostraParti(this.parametri.parti);
    avanzamento(0.93);
    await renderer.compileAsync(scena, camera);
    avanzamento(1);
  }

  /** Inquadra uno dei due elicotteri o entrambi. */
  guarda(vista: Vista, subito = false): void {
    this.vista = vista;
    const v = CONFIG.vetrina;
    const bersaglio = new THREE.Vector3((v.postoSeahawk + v.postoChinook) / 2, 2, 0);
    let distanza = 42;
    if (vista !== 'entrambi') {
      const d = ELICOTTERI[vista].inquadratura;
      bersaglio.set(this.elicotteri.get(vista)!.radice.position.x, d.altezza, 0);
      distanza = d.distanza;
    }
    const posizione = new THREE.Vector3(-0.62, 0.17, -0.77).normalize().multiplyScalar(distanza).add(bersaglio);
    this.vaiA(posizione, bersaglio, subito);
    this.alCambio?.();
  }

  /** Porta la telecamera in un punto con un movimento morbido. */
  private vaiA(posizione: THREE.Vector3, bersaglio: THREE.Vector3, subito = false): void {
    if (subito) this.telecamera(posizione, bersaglio);
    else this.passaggio = { t: 0, da: { posizione: this.motore.camera.position.clone(), bersaglio: this.controlli.target.clone() }, a: { posizione, bersaglio } };
  }

  /** Mette la telecamera in un punto preciso. */
  telecamera(posizione: THREE.Vector3, bersaglio: THREE.Vector3): void {
    this.passaggio = null;
    this.motore.camera.position.copy(posizione);
    this.controlli.target.copy(bersaglio);
    this.motore.camera.lookAt(bersaglio);
    this.controlli.update();
  }

  giraDaSola(attiva: boolean): void {
    this.gira = attiva;
  }

  ora(ora: number): void {
    this.piazzale.ora(ora);
  }

  nuvole(velocita: number): void {
    this.piazzale.nuvole(velocita);
  }

  mostraParti(attivo: boolean): void {
    this.partiVisibili = attivo;
    for (const e of this.elicotteri.values()) e.mostraParti(attivo);
    this.alCambio?.();
  }

  /** Fa oscillare una parte mobile per mostrare che è separata e dove ha il perno. */
  provaParte(id: IdElicottero, gruppo: GruppoParti): void {
    this.fermaProva();
    const elicottero = this.elicotteri.get(id)!;
    // la parte si muove quando la telecamera è arrivata a guardarla
    this.inProva = { elicottero, gruppo, t: -CONFIG.vetrina.passaggio / CONFIG.vetrina.durataProva };
    this.gira = false;
    elicottero.radice.updateWorldMatrix(true, false);
    const [da, verso] = gruppo.sguardo.map((p) => new THREE.Vector3(...p).applyMatrix4(elicottero.radice.matrixWorld));
    this.vaiA(da!, verso!);
  }

  private fermaProva(): void {
    if (this.inProva) {
      this.inProva.elicottero.muovi(this.inProva.gruppo, 0, 1);
      this.inProva.elicottero.evidenzia(this.inProva.gruppo, 0);
    }
    this.inProva = null;
  }

  private passo(dt: number): void {
    this.rotazione.prima = this.rotazione.ora;
    if (this.gira && !this.passaggio) this.rotazione.ora += THREE.MathUtils.degToRad(CONFIG.vetrina.rotazione) * dt;
    if (this.passaggio) this.passaggio.t += dt / CONFIG.vetrina.passaggio;
    if (this.inProva) this.inProva.t += dt / CONFIG.vetrina.durataProva;
  }

  /** Applica lo stato alla scena, interpolando tra gli ultimi due passi. */
  private applica(): void {
    const { camera } = this.motore;
    const angolo = THREE.MathUtils.lerp(this.rotazione.prima, this.rotazione.ora, this.ciclo.alfa);
    const delta = angolo - this.applicata;
    this.applicata = angolo;
    if (delta !== 0) camera.position.sub(this.controlli.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), delta).add(this.controlli.target);

    const p = this.passaggio;
    if (p) {
      const { posizione, bersaglio } = tragitto(p.da, p.a, THREE.MathUtils.smootherstep(p.t, 0, 1));
      camera.position.copy(posizione);
      this.controlli.target.copy(bersaglio);
      if (p.t >= 1) this.passaggio = null;
    }
    this.controlli.update();
    camera.position.y = Math.max(camera.position.y, 0.35);
    camera.lookAt(this.controlli.target);

    const s = this.inProva;
    if (s) {
      if (s.t >= 1) this.fermaProva();
      else if (s.t > 0) {
        const g = CONFIG.vetrina.gradiProva;
        const su = Math.sin(s.t * Math.PI);
        s.elicottero.muovi(s.gruppo, s.gruppo.soloInSu ? -g * su * su : g * Math.sin(s.t * Math.PI * 2) * su, g);
        s.elicottero.evidenzia(s.gruppo, Math.sin(s.t * Math.PI * 4) ** 2);
      }
    }
  }

  avvia(): void {
    this.motore.renderer.setAnimationLoop((t: number) => this.fotogramma(t));
    document.addEventListener('visibilitychange', () => this.pausa(document.hidden));
  }

  pausa(ferma: boolean): void {
    this.inPausa = ferma;
    this.ultimo = null;
  }

  private fotogramma(t: number): void {
    if (this.inPausa) return;
    const ms = this.ultimo === null ? null : t - this.ultimo;
    this.ultimo = t;
    if (ms !== null) {
      this.statistiche.aggiungi(ms);
      this.ciclo.avanza(ms / 1000);
      this.primaDiDisegnare?.(ms / 1000);
    }
    this.disegna();
  }

  /** Disegna un fotogramma con lo stato attuale. */
  disegna(): void {
    const { renderer, scena, camera } = this.motore;
    const conta = renderer.info.render;
    const inizio = performance.now();
    this.applica();
    const cronometra = !this.misuraInCorso;
    if (cronometra) this.timer.begin();
    // i contatori si azzerano da soli a ogni fotogramma: si leggono qui, appena disegnato
    const prima = { d: conta.drawCalls, t: conta.triangles };
    renderer.render(scena, camera);
    this.lavoro = { disegni: conta.drawCalls - prima.d, triangoli: Math.round(conta.triangles - prima.t) };
    if (cronometra) {
      this.misuraInCorso = true;
      this.timer
        .end()
        .then((r) => r && this.gpu.aggiungi(r.delta))
        .catch(registraErrore)
        .finally(() => (this.misuraInCorso = false));
    }
    this.cpu.aggiungi(performance.now() - inizio);
  }

  /** Ricomincia a misurare da zero (a ogni nuova scena di prova). */
  azzeraMisure(): void {
    this.statistiche.azzera();
    this.cpu.azzera();
    this.gpu.azzera();
  }

  misure(): Misure {
    const { info, domElement } = this.motore.renderer;
    const gpu = this.gpu.riassunto();
    return {
      ...this.statistiche.riassunto(),
      msCpu: this.cpu.riassunto().msMedi,
      msGpu: gpu.campioni ? gpu.msMedi : null,
      larghezza: domElement.width,
      altezza: domElement.height,
      ...this.lavoro,
      memoria: info.memory.total,
    };
  }
}
