import * as THREE from 'three/webgpu';
import { Cantiere, pasta } from '../world/cantiere';
import { P } from '../world/edifici';
import { aereoPiccolo, autobus, furgone, gommone } from '../world/mezzi';
import type { IdCarico } from './dati';

const FORME: Partial<Record<IdCarico, (c: Cantiere) => void>> = {
  aereo: (c) => aereoPiccolo(c, P.bianco, pasta('vernice', '#a3342c')),
  gommone: (c) => gommone(c, P.arancio),
  furgone: (c) => furgone(c, pasta('vernice', '#d9d6cc')),
  autobus: (c) => autobus(c, pasta('vernice', '#e3dfd2'), pasta('vernice', '#b5452c')),
};

/** Oggetti sollevabili disegnati con gli stessi pezzi e lo stesso materiale dei mezzi che girano per la mappa. */
export function MURATI(): [IdCarico, THREE.BufferGeometry][] {
  return Object.entries(FORME).map(([id, disegna]) => {
    const c = new Cantiere();
    disegna(c);
    const g = c.geometria();
    // le normali in quattro byte non si possono ruotare insieme agli altri pezzi: tornano numeri normali
    const n = g.getAttribute('normal');
    const v = new THREE.Vector3();
    const a = new Float32Array(n.count * 3);
    for (let i = 0; i < n.count; i++) v.fromBufferAttribute(n, i).normalize().toArray(a, i * 3);
    g.setAttribute('normal', new THREE.BufferAttribute(a, 3));
    return [id as IdCarico, g];
  });
}
