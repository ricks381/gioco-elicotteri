import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { soloTerra } from '../src/core/riquadro';
import { quoteInOmbra } from '../src/world/ombraMonti';
import { fermo, Presenze, scatole } from '../src/world/presenze';

const cassa = (x: number, z: number) => new THREE.BoxGeometry(4, 4, 4).translate(x, 2, z);

function camera(da: [number, number, number], verso: [number, number, number], fov = 40): THREE.PerspectiveCamera {
  const c = new THREE.PerspectiveCamera(fov, 1, 0.1, 3000);
  c.position.set(...da);
  c.lookAt(...verso);
  c.updateMatrixWorld();
  return c;
}

describe('disegni sparsi', () => {
  it('le scatole contengono tutti i triangoli', () => {
    const g = cassa(100, -300);
    const s = scatole(g);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) expect(s.some((b) => b.distanceToPoint(new THREE.Vector3().fromBufferAttribute(p, i)) < 1e-3)).toBe(true);
  });

  it('si salta solo ciò che da lì non si vede, e dopo torna tutto com’era', () => {
    const [qui, la, spento] = [new THREE.Mesh(cassa(0, 0)), new THREE.Mesh(cassa(600, 0)), new THREE.Mesh(cassa(0, 0))];
    spento.visible = false;
    const p = new Presenze();
    p.aggiungi(fermo(qui), fermo(la), fermo(spento));
    const sopra = camera([0, 50, 0], [0, 0, 0.01]);
    const lontano = camera([600, 50, 0], [600, 0, 0.01]);
    p.per(sopra, () => {
      expect([qui.visible, la.visible, spento.visible]).toEqual([true, false, false]);
      // le ombre si disegnano dentro il disegno grande: contano gli oggetti accesi davvero, non quelli visti dalla prima telecamera
      p.per(lontano, () => expect([qui.visible, la.visible, spento.visible]).toEqual([false, true, false]));
      expect([qui.visible, la.visible]).toEqual([true, false]);
    });
    expect([qui.visible, la.visible, spento.visible]).toEqual([true, true, false]);
  });

  it('il mare manca dal riquadro solo sopra la terra asciutta', () => {
    const costa = (x: number) => (x < 0 ? -5 : 12);
    expect(soloTerra(camera([200, 40, 0], [200, 0, 0.01]), costa)).toBe(true);
    expect(soloTerra(camera([5, 40, 0], [5, 0, 0.01]), costa)).toBe(false);
    // inclinata fin verso l'orizzonte: non si rischia
    expect(soloTerra(camera([200, 40, 0], [400, 39, 0]), costa)).toBe(false);
  });

  it('l’ombra dei monti fatta un po’ alla volta è uguale a quella fatta insieme', () => {
    const n = 40;
    const monti = Float32Array.from({ length: n * n }, (_, i) => 60 * Math.max(0, Math.sin(i * 0.37) * Math.cos((i / n) * 0.9)));
    const verso = [0.6, 0.3, -0.74] as const;
    const intera = quoteInOmbra(monti, n, 16, verso);
    const pezzi = new Float32Array(n * n);
    for (let k = 0; k < n; k += 7) quoteInOmbra(monti, n, 16, verso, pezzi, k, k + 7);
    expect(pezzi).toEqual(intera);
  });
});
