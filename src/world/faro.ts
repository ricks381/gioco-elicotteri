import * as THREE from 'three/webgpu';
import { float, Fn, If, uniform, vec2 } from 'three/tsl';
import { CONFIG } from '../config';
import { LUOGHI } from './luoghi';

const F = LUOGHI.faro;
/** Base del faro e altezza della lanterna, dove nasce il fascio. */
export const FARO = { x: F.x - 62, z: F.z + 4, base: F.y + 1.5, lanterna: 22.6 };

const verso = uniform(new THREE.Vector2(1, 0));
const notte = uniform(0);

/** Gira la lanterna: `giro` in radianti, `buio` da 0 (giorno) a 1 (notte). */
export function giraFaro(giro: number, buio: number): void {
  verso.value.set(Math.sin(giro), Math.cos(giro));
  notte.value = buio;
}

/** Quanta luce del faro arriva in un punto: due fasci opposti, solo di notte. La usano terreno, mare, muri e rocce. */
export const luceFaro = (p: THREE.Node<'vec3'>): THREE.Node<'float'> => Fn(() => {
  const luce = float(0).toVar();
  If(notte.greaterThan(0.01), () => {
    const q = p.xz.sub(vec2(FARO.x, FARO.z)).toVar();
    const r = q.length().max(1).toVar();
    const fianco = q.x.mul(verso.y).sub(q.y.mul(verso.x)).div(r);
    const giu = float(FARO.base + FARO.lanterna).sub(p.y).div(r).sub(0.02);
    // un cono stretto, più un alone debole che schiarisce le rocce sotto
    const cono = fianco.div(0.055).pow(2).negate().exp().mul(giu.div(0.07).pow(2).negate().exp().add(0.12));
    luce.assign(cono.div(r.div(620).pow(2).add(1)).mul(notte).mul(CONFIG.edifici.faro));
  });
  return luce;
})();
