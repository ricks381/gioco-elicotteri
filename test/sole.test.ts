import { describe, expect, it } from 'vitest';
import { direzioneSole } from '../src/world/sole';

describe('posizione del sole (X est, Y alto, Z sud)', () => {
  it('alle 17:30 è a ovest e basso', () => {
    const [x, y] = direzioneSole(17.5);
    expect(x).toBeLessThan(-0.5);
    expect(y).toBeGreaterThan(0.2);
    expect(y).toBeLessThan(0.55);
  });
  it('al mattino è a est, di notte è sotto l\'orizzonte, a mezzogiorno è a sud e alto', () => {
    expect(direzioneSole(8)[0]).toBeGreaterThan(0.5);
    expect(direzioneSole(1)[1]).toBeLessThan(0);
    const m = direzioneSole(13.25);
    expect(m[2]).toBeGreaterThan(0.3);
    expect(m[1]).toBeGreaterThan(0.7);
  });
  it('è sempre una direzione di lunghezza 1', () => {
    for (let h = 0; h < 24; h += 0.7) expect(Math.hypot(...direzioneSole(h))).toBeCloseTo(1, 6);
  });
});
