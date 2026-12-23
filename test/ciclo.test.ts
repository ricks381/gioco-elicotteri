import { describe, expect, it } from 'vitest';
import { CicloFisso } from '../src/core/ciclo';

/** Una massa su una molla: basta poco perché il risultato cambi se il passo non è davvero fisso. */
function simula(fps: number, secondi: number) {
  let x = 1, v = 0, t = 0;
  const ciclo = new CicloFisso(1 / 120, 30, (dt) => { v -= x * 9 * dt; x += v * dt; t += dt; });
  for (let i = 0; i < Math.round(fps * secondi); i++) ciclo.avanza(1 / fps);
  return { x, t, passi: ciclo.passi };
}

describe('ciclo a passo fisso', () => {
  it('dà lo stesso risultato a 30, 60 e 144 fotogrammi al secondo', () => {
    const rif = simula(60, 10);
    for (const fps of [30, 144]) {
      const r = simula(fps, 10);
      expect(Math.abs(r.passi - rif.passi)).toBeLessThanOrEqual(1);
      expect(Math.abs(r.x - rif.x)).toBeLessThan(0.03);
    }
    expect(rif.passi).toBeGreaterThanOrEqual(1199);
  });

  it('dopo una lunga pausa non recupera tutto il tempo perso', () => {
    let n = 0;
    const ciclo = new CicloFisso(1 / 120, 12, () => n++);
    ciclo.avanza(60);
    expect(n).toBe(12);
    ciclo.avanza(1 / 120);
    expect(n).toBeLessThanOrEqual(14);
  });

  it('alfa resta tra 0 e 1 per interpolare tra due stati', () => {
    const ciclo = new CicloFisso(1 / 120, 12, () => {});
    for (const d of [0.001, 0.0123, 0.02, 0.0041]) { ciclo.avanza(d); expect(ciclo.alfa).toBeGreaterThanOrEqual(0); expect(ciclo.alfa).toBeLessThan(1); }
  });
});
