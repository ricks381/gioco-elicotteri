import { expect, it } from 'vitest';
import { MondoFisico } from '../src/physics/mondo';
import { terrenoDiProva } from './terrenoDiProva';

it('in fondo a un molo l’appoggio è il cemento, non il mare', async () => {
  const terra = terrenoDiProva();
  const fondo = terra.altezza(0, 0);
  const mondo = await MondoFisico.crea(terra);
  // il mare è dieci metri sopra il fondale, il molo tre metri sopra il mare
  mondo.acqua = () => fondo + 10;
  mondo.aggiungi({ forma: 'scatola', x: 0, y: fondo + 6.5, z: 0, mezzi: [10, 6.5, 10] });
  mondo.aggiorna();
  expect(mondo.appoggio(0, 0).quota).toBeCloseTo(fondo + 13, 1);
  expect(mondo.appoggio(40, 0)).toMatchObject({ quota: fondo + 10, acqua: true });
});
