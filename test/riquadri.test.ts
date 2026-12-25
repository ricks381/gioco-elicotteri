import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { vedeOltre } from '../src/core/riquadro';
import { Riquadri } from '../src/world/riquadri';

/** Un piano di 10 km alla quota zero, come il mare. */
const piano = (sempre: number) =>
  new Riquadri({ lato: 10240, foglia: 16, passo: 5, livelli: 8, dettaglio: 160, massimo: 1400, sempre, quote: (_l, _r, _c, b) => ((b.min.y = -1), (b.max.y = 1), true) });

/** Dietro l'elicottero e poco più in alto, guarda avanti: come la telecamera esterna. */
function esterna(x: number, y: number, z: number): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(50, 1180 / 820, 0.1, 25000);
  c.position.set(x, y + 6, z + 24);
  c.lookAt(x, y, z);
  c.updateMatrixWorld();
  return c;
}

/** Sotto la pancia, guarda in basso: come la vista dal gancio. */
function gancio(x: number, y: number, z: number, storta = 0): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(60, 4 / 3, 0.1, 3000);
  c.position.set(x, y - 1, z);
  c.up.set(0, 0, -1);
  c.lookAt(x + Math.tan(storta) * 10, y - 11, z);
  c.updateMatrixWorld();
  return c;
}

/** Punti del riquadro (nove per lato) dove, guardando il piano, non c'è niente di disegnato. */
function buchi(r: Riquadri, c: THREE.PerspectiveCamera): number {
  let vuoti = 0;
  for (let i = -4; i <= 4; i++) {
    for (let j = -4; j <= 4; j++) {
      const v = new THREE.Vector3((i / 4) * 0.99, (j / 4) * 0.99, 0.5).unproject(c).sub(c.position);
      const p = c.position.clone().addScaledVector(v, -c.position.y / v.y);
      let coperto = false;
      for (let k = 0; k < r.quanti && !coperto; k++) {
        const [x, z, passo] = [r.posti.getX(k), r.posti.getY(k), r.posti.getZ(k)];
        coperto = p.x >= x && p.x <= x + passo * 16 && p.z >= z && p.z <= z + passo * 16;
      }
      if (!coperto) vuoti++;
    }
  }
  return vuoti;
}

describe('suolo da disegnare', () => {
  for (const quota of [20, 60, 120, 300, 900]) {
    it(`a ${quota} m la vista dal gancio trova il suolo sotto l'elicottero`, () => {
      const r = piano(60);
      for (const storta of [0, 0.4]) {
        const giu = gancio(-690, quota, 2262, storta);
        r.aggiorna(esterna(-690, quota, 2262), giu);
        expect(buchi(r, giu)).toBe(0);
      }
    });
  }

  it('il terreno oltre la mappa serve solo vicino al bordo', () => {
    expect(vedeOltre(gancio(0, 100, 0), 10240)).toBe(false);
    expect(vedeOltre(gancio(4900, 60, 0), 10240)).toBe(false);
    expect(vedeOltre(gancio(5040, 300, -4480), 10240)).toBe(true);
    expect(vedeOltre(gancio(4900, 500, 0), 10240)).toBe(true);
    expect(vedeOltre(gancio(0, 100, 0, 1.4), 10240)).toBe(true);
  });

  it('la vista dal gancio aggiunge pochi riquadri e non ne toglie alla telecamera grande', () => {
    const [solo, insieme] = [piano(60), piano(60)];
    const camera = esterna(0, 300, 0);
    solo.aggiorna(camera);
    insieme.aggiorna(camera, gancio(0, 300, 0));
    const elenco = (r: Riquadri) => new Set(Array.from({ length: r.quanti }, (_, k) => `${r.posti.getX(k)} ${r.posti.getY(k)} ${r.posti.getZ(k)}`));
    const [a, b] = [elenco(solo), elenco(insieme)];
    expect([...a].every((x) => b.has(x))).toBe(true);
    expect(b.size).toBe(insieme.quanti);
    expect(b.size - a.size).toBeLessThan(60);
  });
});
