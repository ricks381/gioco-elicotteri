import { expect, it } from 'vitest';
import { provaRapier } from '../src/core/fisicaProva';

it('il motore fisico Rapier parte e una cassa si posa sul pavimento', async () => {
  const r = await provaRapier();
  expect(r.versione).toBe('0.21.0');
  expect(r.riposo).toBeCloseTo(0.5, 1);
});
