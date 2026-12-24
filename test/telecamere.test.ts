import { afterAll, beforeAll, expect, it } from 'vitest';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three/webgpu';
import type { Motore } from '../src/core/motore';
import { Telecamere } from '../src/core/telecamere';
import { Corda } from '../src/physics/corda';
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

it('la telecamera esterna non entra mai in un edificio', () => {
  const v = new Volo(mondo, 'seahawk', 5);
  const corda = new Corda(mondo, v, 'gancio');
  // una casa alta 12 metri proprio dove starebbe la telecamera, dietro la coda
  const casa = { x: 0, z: 25, mezzi: [7, 6, 5] as [number, number, number] };
  const muro = mondo.aggiungi({ forma: 'scatola', x: casa.x, y: 6, z: casa.z, mezzi: casa.mezzi });
  mondo.passo();
  const camera = new PerspectiveCamera();
  const t = new Telecamere({ camera, inquadra: () => {} } as unknown as Motore, mondo);
  const guarda = (prua: number, tempo: number) => {
    let male = 0;
    for (let i = 0; i < tempo * 60; i++) {
      v.letture.prua = prua + (i / 60) * 0.8;
      t.aggiorna(1 / 60, v, v.adesso.posizione, new Quaternion(), corda, new Vector3());
      const p = camera.position;
      if (Math.abs(p.x - casa.x) < casa.mezzi[0] && Math.abs(p.z - casa.z) < casa.mezzi[2] && p.y < 12) male++;
    }
    return male;
  };
  v.riparti({ x: 0, z: 0 });
  // si parte già con la casa in mezzo, poi l'elicottero fa un giro intero sul posto
  expect(guarda(0, 0.1)).toBe(0);
  // e l'elicottero si vede: niente muri in mezzo
  expect(mondo.via(camera.position, v.adesso.posizione, 0.3)).toBe(1);
  expect(guarda(0, 8)).toBe(0);
  // dove non c'è nulla torna alla sua altezza solita
  t.azzera();
  v.letture.prua = Math.PI;
  t.aggiorna(1 / 60, v, v.adesso.posizione, new Quaternion(), corda, new Vector3());
  expect(camera.position.y).toBeCloseTo(8.8, 0);
  mondo.togli(muro);
  v.libera();
});
