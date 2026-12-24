import * as THREE from 'three/webgpu';
import { float, Fn, If, normalWorld, positionWorld, uniform, uniformArray } from 'three/tsl';
import type { Numero } from './tipi';

/** Qualcosa di tondo che copre un pezzo di cielo a ciò che gli sta accanto: x, y, z, raggio. */
export type Palla = readonly [number, number, number, number];

const QUANTE = 14;
const valori = Array.from({ length: QUANTE }, () => new THREE.Vector4(0, -1e4, 0, 0));
const palle = uniformArray(valori, 'vec4');
/** Centro e raggio di tutto il gruppo: fuori non si calcola nulla. */
const intorno = uniform(new THREE.Vector4(0, -1e4, 0, 0));

/** Ombra di contatto: quanto cielo resta visibile accanto a ruote, pance e carichi. Va nell'`aoNode` di ciò che sta a terra. */
export const contatto = (): Numero =>
  Fn(() => {
    const p = positionWorld;
    const n = normalWorld;
    const luce = float(1).toVar();
    If(p.distance(intorno.xyz).lessThan(intorno.w), () => {
      for (let i = 0; i < QUANTE; i++) {
        const s = palle.element(i) as unknown as THREE.Node<'vec4'>;
        const v = s.xyz.sub(p).toVar();
        const d2 = v.dot(v).max(s.w.mul(s.w)).add(1e-4).toVar();
        // porzione di cielo coperta da una sfera, pesata con l'angolo
        luce.mulAssign(v.dot(n).max(0).mul(s.w).mul(s.w).div(d2.mul(d2.sqrt())).mul(0.92).min(0.92).oneMinus());
      }
    });
    return luce;
  })() as unknown as Numero;

/** Da chiamare a ogni fotogramma con le palle vicine alla telecamera. */
export function premi(chi: readonly Palla[]): void {
  valori.forEach((v, i) => v.set(...(chi[i] ?? ([0, -1e4, 0, 0] as const))));
  const usate = valori.slice(0, chi.length);
  const c = usate.reduce((a, v) => a.add(new THREE.Vector3(v.x, v.y, v.z)), new THREE.Vector3()).divideScalar(Math.max(1, usate.length));
  const lontano = Math.max(0, ...usate.map((v) => c.distanceTo(new THREE.Vector3(v.x, v.y, v.z)) + v.w * 5));
  intorno.value.set(c.x, c.y, c.z, chi.length ? lontano : 0);
}
