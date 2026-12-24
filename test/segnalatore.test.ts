import { describe, expect, it } from 'vitest';
import { scegliSegnale } from '../src/world/segnalatore';

describe('segnalatore dell’isolotto', () => {
  it('guida verso il centro, poi fa scendere e saluta a terra', () => {
    expect(scegliSegnale(0, 0, 40, 900)).toBe('riposo');
    expect(scegliSegnale(300, 0, 40, 300)).toBe('saluta');
    expect(scegliSegnale(60, 5, 15, 60)).toBe('avanti');
    expect(scegliSegnale(-8, 2, 6, 8)).toBe('indietro');
    expect(scegliSegnale(1, 9, 6, 9)).toBe('destra');
    expect(scegliSegnale(1, -9, 6, 9)).toBe('sinistra');
    expect(scegliSegnale(0.5, 0.5, 6, 1)).toBe('scendi');
    expect(scegliSegnale(0.5, 0.5, 0, 1)).toBe('a terra');
  });
});
