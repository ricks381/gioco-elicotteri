import type { Volo } from './volo';
import { gradino, GRAVITA } from './numeri';
import { ARIA } from './rotore';

/** Aria che il rotore spinge via a raso terra in un punto lontano dal centro, in metri al secondo. */
export function soffioATerra(volo: Volo, x: number, z: number): number {
  if (volo.parcheggiato || volo.giri < 0.3) return 0;
  const { posizione, dischi } = volo.adesso;
  const { rotori } = volo.dati.volo;
  const r = rotori[0]!.raggio;
  const carico = dischi.reduce((a, d) => a + Math.max(0, d.carico), 0) / dischi.length;
  const spinta = (carico * volo.carattere.reggeKg * GRAVITA) / rotori.length;
  const indotta = Math.sqrt(spinta / (2 * ARIA * Math.PI * r * r));
  const lontano = Math.max(r, Math.hypot(posizione.x - x, posizione.z - z));
  // vicino al suolo tutta l'aria si allarga a ventaglio, da alto arriva già spenta
  return 2 * indotta * volo.giri * (1 - gradino(volo.letture.altezza, r * 0.8, r * 4)) * (r / lontano) ** 0.9 * (1 - gradino(volo.letture.aria, 10, 22));
}
