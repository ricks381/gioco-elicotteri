import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';

export interface Inquadratura {
  posizione: THREE.Vector3;
  bersaglio: THREE.Vector3;
}

/**
 * Punto intermedio (k da 0 a 1) tra due inquadrature, girando attorno al bersaglio.
 * In linea retta la telecamera attraverserebbe l'elicottero.
 */
export function tragitto(da: Inquadratura, a: Inquadratura, k: number): Inquadratura {
  const p = new THREE.Spherical().setFromVector3(da.posizione.clone().sub(da.bersaglio));
  const q = new THREE.Spherical().setFromVector3(a.posizione.clone().sub(a.bersaglio));
  const giro = Math.atan2(Math.sin(q.theta - p.theta), Math.cos(q.theta - p.theta));
  const { lerp } = THREE.MathUtils;
  const bersaglio = new THREE.Vector3().lerpVectors(da.bersaglio, a.bersaglio, k);
  // più gira, più si allontana a metà strada: da vicino sfiorerebbe il tetto
  const meta = (Math.sin(Math.PI * k) * Math.abs(giro)) / Math.PI;
  const s = new THREE.Spherical(lerp(p.radius, q.radius, k) * (1 + CONFIG.vetrina.allarga * meta) + CONFIG.vetrina.allargaMetri * meta, lerp(p.phi, q.phi, k), p.theta + giro * k);
  return { posizione: new THREE.Vector3().setFromSpherical(s).add(bersaglio), bersaglio };
}
