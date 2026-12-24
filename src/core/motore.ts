import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { erroreGrave, registraErrore } from './errori';

export interface Motore {
  renderer: THREE.WebGPURenderer;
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
  const renderer = new THREE.WebGPURenderer({
    canvas: tela,
    antialias: true,
    alpha: false,
    // profondità invertita: precisione buona sia a 30 cm sia a 25 km
    reversedDepthBuffer: true,
    powerPreference: 'high-performance',
    forceWebGL: forzaWebGL,
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = CONFIG.disegno.esposizione;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.onDeviceLost = (info: { message?: string; reason?: string | null }) => {
    renderer.setAnimationLoop(null);
    erroreGrave('La scheda video si è interrotta', new Error(`${info.message ?? ''} ${info.reason ?? ''}`.trim()));
  };
  // Three.js passa un oggetto con `message`, anche se i tipi dichiarano una stringa
  renderer.onError = (info: unknown) => registraErrore((info as { message?: string }).message ?? String(info));
  await renderer.init();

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
  const risoluzione = (f: number) => {
    renderer.setPixelRatio(f);
    misura();
  };
  risoluzione(CONFIG.disegno.risoluzione);
  addEventListener('resize', misura);

  return {
    renderer,
    scena: new THREE.Scene(),
    camera,
    webgpu: (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true,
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
