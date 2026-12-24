import { CONFIG } from '../config';

const rad = Math.PI / 180;
export type Verso = [number, number, number];

function astro(ora: number, declinazione: number): Verso {
  const { latitudine, mezzogiorno } = CONFIG.cielo;
  const angolo = (ora - mezzogiorno) * 15 * rad;
  const lat = latitudine * rad;
  const dec = declinazione * rad;
  const alto = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(angolo);
  const est = -Math.cos(dec) * Math.sin(angolo);
  const sud = Math.sin(lat) * Math.cos(dec) * Math.cos(angolo) - Math.cos(lat) * Math.sin(dec);
  return [est, alto, sud];
}

/** Direzione verso il sole a una certa ora: X est, Y alto, Z sud. */
export const direzioneSole = (ora: number): Verso => astro(ora, CONFIG.cielo.declinazione);

/** Direzione verso la luna, quasi piena: sorge un paio d'ore prima del tramonto e resta alta quasi tutta la notte. */
export const direzioneLuna = (ora: number): Verso => astro(ora - 12 + CONFIG.cielo.luna.anticipo, CONFIG.cielo.luna.declinazione);
