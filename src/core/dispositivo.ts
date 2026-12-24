import type { Motore } from './motore';

export interface Capacita {
  dispositivo: string;
  sistema: string;
  schermata: string;
  grafica: string;
  scheda: string;
  limiti: [string, string][];
  texture: string;
}

/** Riconosce iPad e versione. Safari su iPad si presenta come un Mac: lo tradiscono le dita. */
export function riconosci(ua: string, tocchi: number): { dispositivo: string; sistema: string } {
  const iPad = /iPad/.test(ua) || (/Macintosh/.test(ua) && tocchi > 1);
  const versione = /Version\/([\d.]+)/.exec(ua)?.[1];
  if (iPad) return { dispositivo: 'iPad', sistema: versione ? `Safari ${versione}` : 'app da schermata Home' };
  if (/iPhone/.test(ua)) return { dispositivo: 'iPhone', sistema: versione ? `Safari ${versione}` : '' };
  return { dispositivo: /Android/.test(ua) ? 'Android' : 'Computer', sistema: /(?:Chrome|Firefox|Version)\/[\d.]+/.exec(ua)?.[0] ?? '' };
}

/** Aperto dall'icona nella schermata Home: niente barre di Safari attorno. */
export const daHome = (): boolean => matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches;

const mega = (b: number) => `${Math.round(b / 1048576).toLocaleString('it-IT')} MB`;

export async function leggiCapacita(m: Motore): Promise<Capacita> {
  const { dispositivo, sistema } = riconosci(navigator.userAgent, navigator.maxTouchPoints);
  const base = {
    dispositivo,
    sistema,
    schermata: `${screen.width} × ${screen.height} punti, densità ${devicePixelRatio}${daHome() ? ', aperto da Home' : ''}`,
  };
  // i limiti veri sono quelli della scheda: il dispositivo creato da Three.js dichiara solo i minimi garantiti
  const d = m.webgpu ? await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }) : null;
  if (d) {
    const info = d.info;
    const l = d.limits;
    const ha = (f: string) => d.features.has(f as GPUFeatureName);
    return {
      ...base,
      grafica: 'WebGPU',
      scheda: [info?.vendor, info?.architecture, info?.description].filter(Boolean).join(' ') || 'non dichiarata',
      texture: [ha('texture-compression-astc') && 'ASTC', ha('texture-compression-etc2') && 'ETC2', ha('texture-compression-bc') && 'BC'].filter(Boolean).join(', ') || 'nessuna',
      limiti: [
        ['Texture massima', `${l.maxTextureDimension2D} px`],
        ['Memoria per blocco', mega(l.maxBufferSize)],
        ['Dati per calcolo', mega(l.maxStorageBufferBindingSize)],
        ['Calcoli per gruppo', `${l.maxComputeInvocationsPerWorkgroup}`],
        ['Funzioni extra', [ha('timestamp-query') && 'tempi GPU', ha('shader-f16') && 'f16', ha('float32-filterable') && 'float32', ha('subgroups') && 'sottogruppi'].filter(Boolean).join(', ') || 'nessuna'],
      ],
    };
  }
  const gl = (m.renderer.backend as { gl?: WebGL2RenderingContext }).gl;
  const ext = gl?.getExtension('WEBGL_debug_renderer_info');
  return {
    ...base,
    grafica: 'WebGL2 (riserva)',
    scheda: gl ? String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : 'non dichiarata',
    texture: gl?.getExtension('WEBGL_compressed_texture_astc') ? 'ASTC' : 'altre',
    limiti: gl ? [['Texture massima', `${gl.getParameter(gl.MAX_TEXTURE_SIZE)} px`]] : [],
  };
}
