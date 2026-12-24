import * as THREE from 'three/webgpu';
import { Fn, float, If, select, smoothstep, uniform, vec2 } from 'three/tsl';
import type { VentoRotore } from '../physics/ventoRotore';
import type { Coppia, Numero, Terna } from './tipi';

/** Il vento del rotore come lo vede la scheda video: gli stessi numeri di `VentoRotore`, uguali per erba, piante, bandiere, mare e granelli. */
const tratto = uniform(new THREE.Vector4());
/** Raggio, velocità massima a raso terra, quota della superficie, quanto i lati sono più forti. */
const misure = uniform(new THREE.Vector4(8, 0, 0, 0));
const asse = uniform(new THREE.Vector2(0, -1));
const tempo = uniform(0);

export const scia = { tratto, misure, asse, tempo };

export function aggiornaScia(v: VentoRotore | null, ora: number): void {
  tempo.value = ora % 4096;
  if (!v) return void (misure.value.y = 0);
  tratto.value.set(v.da.x, v.da.y, v.a.x, v.a.y);
  misure.value.set(v.raggio, v.forza, v.suolo, v.lati);
  asse.value.copy(v.asse);
}

/** Dal punto più vicino della scia a terra fino a `p` (x, z). */
export const dalCentro = (p: Coppia): Coppia => {
  const l = tratto.zw.sub(tratto.xy);
  const t = p.sub(tratto.xy).dot(l).div(l.dot(l).max(1e-4)).clamp();
  return p.sub(tratto.xy).sub(l.mul(t)) as unknown as Coppia;
};

/** Velocità dell'aria a raso terra in un punto (x, z), in m/s. Vedi `VentoRotore.raso`. */
export const raso = (p: Coppia): Coppia =>
  Fn(() => {
    const esce = vec2(0).toVar();
    If(misure.y.greaterThan(0.2), () => {
      const v = dalCentro(p).toVar();
      const d = v.length().max(1e-3).toVar();
      const verso = v.div(d).toVar();
      const s = d.div(misure.x).toVar();
      const forza = select(s.lessThan(1), s.mul(float(1.5).sub(s.mul(s).mul(0.5))), s.max(1).pow(-1.1)).mul(smoothstep(9, 6, s));
      const lungo = verso.dot(asse);
      esce.assign(verso.mul(forza).mul(misure.y).mul(misure.w.mul(lungo.mul(lungo).mul(-2).add(1)).add(1)));
    });
    return esce;
  })() as unknown as Coppia;

/** Lo stesso sopra il suolo: in alto il ventaglio si spegne. */
export const soffio = (p: Terna): Coppia => {
  const alto = p.y.sub(misure.z).max(0).div(misure.x.mul(0.9));
  return raso(p.xz as Coppia).mul(alto.mul(alto).negate().exp()) as unknown as Coppia;
};

/** Onde che corrono verso l'esterno: fanno piegare l'erba a cerchi. */
export const onda = (p: Coppia, lunga: number, veloce: number): Numero => dalCentro(p).length().mul(6.283 / lunga).sub(tempo.mul(veloce)).sin() as unknown as Numero;
