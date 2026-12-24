import { expect, it } from 'vitest';
import { BoxGeometry, BufferAttribute, Matrix4, MeshBasicMaterial, type BufferGeometry } from 'three/webgpu';
import { Insieme, type Modelli } from '../src/loads/modelli';

it('si disegnano solo gli oggetti accesi, ognuno al suo posto', () => {
  const cubo = new BoxGeometry(2, 2, 2);
  cubo.setAttribute('tinta', new BufferAttribute(new Uint8Array(cubo.getAttribute('position').count * 4), 4, true));
  const insieme = new Insieme({ geometria: () => cubo, materialeDi: () => new MeshBasicMaterial() } as unknown as Modelli, ['cassa', 'auto', 'barca'], 1);
  const g = insieme.mesh.geometry as BufferGeometry;
  [0, 100, 5000].forEach((x, i) => insieme.poni(i, new Matrix4().makeTranslation(x, 0, 0)));
  expect(insieme.mesh.visible).toBe(false);

  const dove = () => {
    const pos = g.getAttribute('position');
    return [...new Set(Array.from({ length: g.drawRange.count }, (_, i) => Math.round(pos.getX(g.index!.getX(i)) / 100) * 100))];
  };
  insieme.mostra(1, true);
  insieme.mostra(2, true);
  insieme.finisci();
  expect([insieme.mesh.visible, g.drawRange.count, dove()]).toEqual([true, 72, [100, 5000]]);
  insieme.mostra(2, false);
  insieme.finisci();
  expect(dove()).toEqual([100]);
  // la sfera che decide se è inquadrato segue chi è acceso, anche quando si sposta
  expect(g.boundingSphere!.center.x).toBeCloseTo(100);
  expect(g.boundingSphere!.radius).toBeLessThan(3);
  insieme.poni(1, new Matrix4().makeTranslation(-300, 0, 0));
  insieme.finisci();
  expect([dove(), Math.round(g.boundingSphere!.center.x)]).toEqual([[-300], -300]);
  insieme.mostra(1, false);
  insieme.finisci();
  expect(insieme.mesh.visible).toBe(false);
});
