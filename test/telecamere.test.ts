import { afterAll, beforeAll, expect, it } from 'vitest';
import { Vector3 } from 'three/webgpu';
import { MondoFisico } from '../src/physics/mondo';
import { Volo } from '../src/physics/volo';
import { terrenoDiProva } from './terrenoDiProva';

let mondo: MondoFisico;
beforeAll(async () => {
  mondo = await MondoFisico.crea(terrenoDiProva());
});
afterAll(() => mondo.libera());

it('la telecamera cinematica si accorge di ciò che sta in mezzo', () => {
  const v = new Volo(mondo, 'seahawk', 5);
  v.riparti({ x: 0, z: 0, altezza: 3 });
  const muro = mondo.aggiungi({ forma: 'scatola', x: 0, y: 3, z: 20, mezzi: [6, 6, 1] });
  mondo.passo();
  const p = v.adesso.posizione;
  expect(mondo.siVede(new Vector3(0, 3, 40), p, v.corpo)).toBe(false);
  // di fianco: la linea è libera, ma il muro coprirebbe mezza inquadratura
  const fianco = new Vector3(14, 3, 40);
  expect(mondo.siVede(fianco, p, v.corpo)).toBe(true);
  expect(mondo.siVede(fianco, p, v.corpo, 6)).toBe(false);
  expect(mondo.siVede(new Vector3(40, 3, 0), p, v.corpo, 6)).toBe(true);
  // sotto terra non si vede
  expect(mondo.siVede(new Vector3(40, -5, 0), p, v.corpo)).toBe(false);
  mondo.togli(muro);
  v.libera();
});
