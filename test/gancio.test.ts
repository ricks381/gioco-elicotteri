import { afterAll, beforeAll, expect, it } from 'vitest';
import { Vector3 } from 'three/webgpu';
import { CONFIG } from '../src/config';
import { CARICHI, ID_CARICHI, type IdCarico } from '../src/loads/dati';
import { Carico } from '../src/physics/carico';
import { Corda } from '../src/physics/corda';
import { MondoFisico } from '../src/physics/mondo';
import { Volo } from '../src/physics/volo';
import { terrenoDiProva } from './terrenoDiProva';

const DT = 1 / CONFIG.fisica.passiAlSecondo;
let mondo: MondoFisico;
beforeAll(async () => {
  mondo = await MondoFisico.crea(terrenoDiProva());
});
afterAll(() => mondo.libera());

/** Quanti metri il centro del gancio è dentro l'oggetto (0 = fuori). */
function dentro(k: Carico, p: Vector3): number {
  const q = p.clone().sub(k.adesso.posizione).applyQuaternion(k.adesso.rotazione.clone().invert());
  let peggio = 0;
  for (const s of k.dati.scafo) peggio = Math.max(peggio, Math.min(...[0, 1, 2].map((a) => s.mezzi[a as 0 | 1 | 2] - Math.abs(q.getComponent(a) - s.centro[a as 0 | 1 | 2]))));
  return peggio;
}

function scena(id: IdCarico, metri: number, subito: boolean, dz = 0) {
  const v = new Volo(mondo, 'seahawk', 5);
  v.riparti({ x: 0, z: 0, altezza: 9 });
  const c = new Corda(mondo, v, 'gancio');
  const k = new Carico(mondo, id, CARICHI[id]);
  k.metti({ x: 0, z: dz });
  if (subito) c.cala(metri);
  const passo = () => {
    c.passo(DT);
    k.passo(DT);
    v.passo(DT);
    mondo.passo();
    v.dopo(DT);
    k.dopo(DT);
    c.dopo(DT);
  };
  return { v, c, k, passo, libera: () => (c.libera(), k.libera(), v.libera()) };
}

it.each(ID_CARICHI)('%s: il gancio che scende ci si appoggia sopra e non lo sposta', (id) => {
  const s = scena(id, 0, false, 0.4);
  let peggio = 0;
  s.c.comando = 1;
  for (let i = 0; i < 6 / DT; i++) {
    if (i * DT > 4) s.c.comando = 0;
    s.passo();
    if (!s.c.riposto) peggio = Math.max(peggio, dentro(s.k, s.c.adesso.basso));
  }
  const su = new Vector3(0, 1, 0).applyQuaternion(s.k.adesso.rotazione).y;
  s.libera();
  expect(peggio).toBeLessThan(0.02);
  expect(su).toBeGreaterThan(id === 'barile' ? 0 : 0.998);
});

it('corda calata di colpo appena comincia il volo: il gancio non compare dentro la cassa', () => {
  const s = scena('cassa', 11, true, -0.4);
  let peggio = 0;
  for (let i = 0; i < 3 / DT; i++) {
    s.passo();
    peggio = Math.max(peggio, dentro(s.k, s.c.adesso.basso));
  }
  const su = new Vector3(0, 1, 0).applyQuaternion(s.k.adesso.rotazione).y;
  s.libera();
  expect(peggio).toBeLessThan(0.02);
  expect(su).toBeGreaterThan(0.998);
});
