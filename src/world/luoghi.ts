import { CONFIG } from '../config';
import type { IdElicottero } from '../vehicles/dati';
import dati from './luoghi.json';

/** Dove stanno le cose sulla mappa: x verso est, z verso sud, centro 0,0. Lo stesso file serve a `tools/mondo`, che modella il terreno attorno. */
export const LUOGHI = dati;

/** Il centro del piazzale di casa, all'aeroporto: le posizioni di `vetrina`, `carichi` e `piazzale` in `config.ts` partono da qui. */
export const BASE = dati.base;

/** Posto di un elicottero sul piazzale di casa. */
export function postoElicottero(id: IdElicottero): { x: number; y: number; z: number } {
  const v = CONFIG.vetrina;
  return { x: BASE.x + (id === 'seahawk' ? v.postoSeahawk : v.postoChinook), y: BASE.y + CONFIG.piazzale.sporge, z: BASE.z };
}
