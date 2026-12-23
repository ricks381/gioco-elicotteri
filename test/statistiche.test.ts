import { describe, expect, it } from 'vitest';
import { Statistiche } from '../src/core/statistiche';

describe('statistiche dei fotogrammi', () => {
  it('media e minimo: un solo scatto si vede nel minimo, non nella media', () => {
    const s = new Statistiche(200);
    for (let i = 0; i < 199; i++) s.aggiungi(16.667);
    s.aggiungi(100);
    const r = s.riassunto();
    expect(r.fpsMedi).toBeGreaterThan(57);
    expect(r.fpsMinimi).toBeCloseTo(10, 0);
    expect(r.fpsBassi).toBeLessThan(r.fpsMedi);
  });
  it('tiene solo gli ultimi campioni', () => {
    const s = new Statistiche(10);
    for (let i = 0; i < 10; i++) s.aggiungi(100);
    for (let i = 0; i < 10; i++) s.aggiungi(10);
    expect(s.riassunto().fpsMedi).toBeCloseTo(100, 0);
  });
  it('senza campioni dà zero, non valori non validi', () => {
    expect(new Statistiche(10).riassunto()).toEqual({ campioni: 0, fpsMedi: 0, fpsMinimi: 0, fpsBassi: 0, msMedi: 0 });
  });
});
