import { CONFIG } from '../config';
import type { IdElicottero } from '../vehicles/dati';
import dati from './luoghi.json';

/** Dove stanno le cose sulla mappa: x verso est, z verso sud, centro 0,0. Lo stesso file serve a `tools/mondo`, che modella il terreno attorno. */
export const LUOGHI = dati;

/** Il centro del piazzale di casa, all'aeroporto: le posizioni di `vetrina`, `carichi` e `piazzale` in `config.ts` partono da qui. */
export const BASE = dati.base;

/** Luogo con un nome sulla mappa. Da quelli con `parti` si può cominciare un volo, a terra e con il muso già nel verso giusto. */
export interface Luogo {
  nome: string;
  x: number;
  z: number;
  /** Prua in gradi. `casa` = dal posto di ogni elicottero sul piazzale. */
  parti?: 'casa' | { x: number; z: number; prua: number };
}

export const POSTI: readonly Luogo[] = [
  { nome: 'Aeroporto', x: BASE.x, z: BASE.z, parti: 'casa' },
  { nome: 'Isolotto del faro', x: dati.faro.x, z: dati.faro.z, parti: { x: dati.faro.x, z: dati.faro.z, prua: 90 } },
  { nome: 'Porto', x: dati.porto.piazzola.x, z: dati.porto.piazzola.z, parti: { ...dati.porto.piazzola, prua: 330 } },
  { nome: 'Paese', x: dati.paese.x, z: dati.paese.z, parti: { ...dati.paese.campo, prua: 30 } },
  { nome: 'Segheria', x: dati.segheria.x, z: dati.segheria.z, parti: { x: 1660, z: -566, prua: 340 } },
  { nome: 'Rifugio', x: dati.rifugio.x, z: dati.rifugio.z, parti: { x: dati.rifugio.x, z: dati.rifugio.z, prua: 50 } },
  { nome: 'Deserto', x: dati.deserto.x, z: dati.deserto.z, parti: { x: 3388, z: 3212, prua: 125 } },
  { nome: 'Cima', x: dati.cima.x, z: dati.cima.z },
];

/** Posto di un elicottero sul piazzale di casa. */
export function postoElicottero(id: IdElicottero): { x: number; y: number; z: number } {
  const v = CONFIG.vetrina;
  return { x: BASE.x + (id === 'seahawk' ? v.postoSeahawk : v.postoChinook), y: BASE.y + CONFIG.piazzale.sporge, z: BASE.z };
}
