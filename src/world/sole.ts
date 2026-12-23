import { CONFIG } from '../config';

const rad = Math.PI / 180;

/** Direzione verso il sole a una certa ora: X est, Y alto, Z sud. */
export function direzioneSole(ora: number): [number, number, number] {
  const { latitudine, declinazione, mezzogiorno } = CONFIG.cielo;
  const angolo = (ora - mezzogiorno) * 15 * rad;
  const lat = latitudine * rad;
  const dec = declinazione * rad;
  const alto = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(angolo);
  const est = -Math.cos(dec) * Math.sin(angolo);
  const sud = Math.sin(lat) * Math.cos(dec) * Math.cos(angolo) - Math.cos(lat) * Math.sin(dec);
  return [est, alto, sud];
}
