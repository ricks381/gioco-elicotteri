import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { erroreGrave, registraErrore } from './errori';

export interface Motore {
  /** Se la scheda video si interrompe ne nasce un altro: va sempre letto da qui, mai messo da parte. */
  readonly renderer: THREE.WebGPURenderer;
  /** Vero da quando la scheda video si interrompe a quando `rinasci` ha finito. */
  readonly perso: boolean;
  /** Avvisa che la scheda video si è interrotta. Senza nessuno in ascolto (a gioco non ancora pronto) compare l'errore. */
  alGuasto: ((perche: string) => void) | null;
  /** Ricomincia da una scheda video nuova, sulla stessa tela. Scena, texture e forme restano in memoria e si ricaricano da sole al primo disegno. */
  rinasci(): Promise<void>;
  scena: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** true = WebGPU, false = versione di riserva WebGL2. */
  webgpu: boolean;
  misura(): void;
  /** Da chiamare dopo aver cambiato il campo visivo. */
  inquadra(): void;
  risoluzione(fattore: number): void;
  /** Sposta verso destra il centro dell'immagine, in punti: lascia posto alla scheda a sinistra. */
  spostaCentro(destra: number, su?: number): void;
  /** Solo per i test: immagine in cui si disegna al posto dello schermo. */
  fuoriSchermo: THREE.RenderTarget | null;
}

export async function creaMotore(tela: HTMLCanvasElement, { forzaWebGL = false, fuoriSchermo = false } = {}): Promise<Motore> {
  let renderer!: THREE.WebGPURenderer;
  let perso = false;
  let alGuasto: Motore['alGuasto'] = null;
  const crea = async (): Promise<THREE.WebGPURenderer> => {
    const r = new THREE.WebGPURenderer({
      canvas: tela,
      antialias: true,
      alpha: false,
      // profondità invertita: precisione buona sia a 30 cm sia a 25 km
      reversedDepthBuffer: true,
      powerPreference: 'high-performance',
      forceWebGL: forzaWebGL,
    });
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = CONFIG.disegno.esposizione;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.onDeviceLost = (info: { message?: string; reason?: string | null }) => {
      if (r !== renderer || perso) return;
      perso = true;
      // da qui in poi ogni disegno su questa scheda è un giro a vuoto
      (r as unknown as { _isDeviceLost: boolean })._isDeviceLost = true;
      r.setAnimationLoop(null);
      const perche = `${info.message ?? ''} ${info.reason ?? ''}`.trim();
      registraErrore(`Scheda video interrotta: ${perche || 'nessun motivo dichiarato'}`);
      if (alGuasto) alGuasto(perche);
      else erroreGrave('La scheda video si è interrotta', new Error(perche));
    };
    // Three.js passa un oggetto con `message`, anche se i tipi dichiarano una stringa
    r.onError = (info: unknown) => {
      // mentre la scheda video si spegne si lamenta di tutto: è già scritto che si è interrotta
      if (!perso) registraErrore((info as { message?: string }).message ?? String(info));
    };
    await r.init();
    return r;
  };
  renderer = await crea();
  const webgpu = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;

  const camera = new THREE.PerspectiveCamera(CONFIG.disegno.campoVisivo, 1, CONFIG.disegno.vicino, CONFIG.disegno.lontano);
  // il browser dei test nel cloud calcola in WebGPU ma non sa mostrare la tela: lì si disegna su un'immagine
  const immagine = fuoriSchermo ? new THREE.RenderTarget(1, 1, { samples: 4 }) : null;
  if (immagine) renderer.setOutputRenderTarget(immagine);

  let centro = { destra: 0, su: 0 };
  const misure = () => [tela.clientWidth || innerWidth, tela.clientHeight || innerHeight] as const;
  const inquadra = () => {
    const [l, a] = misure();
    camera.aspect = l / a;
    if (centro.destra || centro.su) camera.setViewOffset(l, a, -centro.destra, centro.su, l, a);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  };
  const misura = () => {
    renderer.setSize(...misure(), false);
    immagine?.setSize(renderer.domElement.width, renderer.domElement.height);
    inquadra();
  };
  let fattore: number = CONFIG.disegno.risoluzione;
  const risoluzione = (f: number) => {
    fattore = f;
    renderer.setPixelRatio(f);
    misura();
  };
  risoluzione(fattore);
  addEventListener('resize', misura);

  /** In WebGL la tela resta inutilizzabile finché il browser non la restituisce. */
  const restituita = () => {
    const { gl } = renderer.backend as unknown as { gl: WebGL2RenderingContext };
    if (!gl.isContextLost()) return Promise.resolve();
    return new Promise<void>((bene, male) => {
      const scade = setTimeout(() => male(new Error('il browser non restituisce la scheda video')), 8000);
      tela.addEventListener('webglcontextrestored', () => (clearTimeout(scade), bene()), { once: true });
    });
  };
  const rinasci = async () => {
    if (!webgpu) await restituita();
    const vecchio = renderer.backend as unknown as { _onContextLost?: EventListener };
    if (vecchio._onContextLost) tela.removeEventListener('webglcontextlost', vecchio._onContextLost);
    const nuovo = await crea();
    if (((nuovo.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true) !== webgpu) throw new Error('la scheda video non è più disponibile');
    renderer = nuovo;
    if (immagine) renderer.setOutputRenderTarget(immagine);
    risoluzione(fattore);
    perso = false;
  };

  return {
    get renderer() {
      return renderer;
    },
    get perso() {
      return perso;
    },
    get alGuasto() {
      return alGuasto;
    },
    set alGuasto(f) {
      alGuasto = f;
    },
    rinasci,
    scena: new THREE.Scene(),
    camera,
    webgpu,
    misura,
    inquadra,
    risoluzione,
    spostaCentro: (destra, su = 0) => {
      centro = { destra, su };
      inquadra();
    },
    fuoriSchermo: immagine,
  };
}
