import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { ariaCielo, mediaCielo } from '../src/world/aria-cielo';
import { buio, METEO, Meteo, TEMPI } from '../src/world/meteo';
import { quoteInOmbra } from '../src/world/ombraMonti';
import { direzioneLuna, direzioneSole } from '../src/world/sole';

describe('ombra delle montagne', () => {
  const n = 64;
  const passo = 20;
  // una parete alta 200 m a metà mappa, da nord a sud
  const altezze = new Float32Array(n * n);
  for (let r = 0; r < n; r++) altezze[r * n + 32] = 200;
  it('cade dalla parte opposta al sole, lunga quanto dice la sua altezza', () => {
    // sole a ovest, alto 45°: l'ombra va a est per 200 m, cioè 10 celle
    const q = quoteInOmbra(altezze, n, passo, [-Math.SQRT1_2, Math.SQRT1_2, 0]);
    expect(q[20 * n + 32 + 5]!).toBeCloseTo(100, 0);
    expect(q[20 * n + 32 + 9]!).toBeGreaterThan(0);
    expect(q[20 * n + 32 + 12]!).toBeLessThan(0);
    expect(q[20 * n + 32 - 3]!).toBeLessThan(0);
  });
  it('vale anche per il sole a nord, a sud e di sbieco', () => {
    const muro = new Float32Array(n * n);
    for (let c = 0; c < n; c++) muro[32 * n + c] = 200;
    const sud = quoteInOmbra(muro, n, passo, [0, Math.SQRT1_2, Math.SQRT1_2]);
    expect(sud[(32 - 5) * n + 20]!).toBeCloseTo(100, 0);
    expect(sud[(32 + 3) * n + 20]!).toBeLessThan(0);
    const sbieco = quoteInOmbra(muro, n, passo, [0.3, 0.5, -Math.sqrt(1 - 0.34)]);
    expect(sbieco[(32 + 5) * n + 20]!).toBeGreaterThan(100);
  });
  it('un piano non si fa ombra da solo', () => {
    const q = quoteInOmbra(new Float32Array(n * n).fill(50), n, passo, [0.6, 0.1, 0.79]);
    expect(Math.max(...q)).toBeLessThan(50);
  });
});

describe('luce del giorno e della notte', () => {
  it('la notte volabile ha la luna: alta quando il sole è sotto', () => {
    for (const ora of [20.5, 22, 0, 2, 3.5]) {
      expect(direzioneSole(ora)[1]).toBeLessThan(-0.1);
      expect(direzioneLuna(ora)[1]).toBeGreaterThan(0.12);
    }
  });
  it('il buio arriva poco a poco dopo il tramonto', () => {
    expect(buio(0.3)).toBe(0);
    expect(buio(-0.3)).toBe(1);
    expect(buio(-0.06)).toBeGreaterThan(0.2);
    expect(buio(-0.06)).toBeLessThan(0.8);
  });
  it('il cielo di giorno è azzurro, chiaro, e senza numeri impossibili a nessuna ora', () => {
    const { azzurro, foschia } = CONFIG.cielo;
    const media = (ora: number) => mediaCielo(ariaCielo(direzioneSole(ora)[1], azzurro, foschia), direzioneSole(ora)[1]);
    const [r, , b] = media(12);
    expect(b).toBeGreaterThan(r);
    for (let ora = 0; ora < 24; ora += 0.25) for (const v of media(ora)) expect(Number.isFinite(v) && v >= 0).toBe(true);
    expect(media(12)[2]).toBeGreaterThan(media(0)[2] * 20);
  });
});

describe('meteo', () => {
  it('cambia poco a poco e arriva in fondo', () => {
    const m = new Meteo('sereno');
    m.scegli('nebbia');
    m.passo(0.1, 25);
    expect(m.adesso.nebbia).toBeLessThan(TEMPI.nebbia.nebbia * 0.1);
    for (let i = 0; i < 1200; i++) m.passo(0.1, 25);
    expect(m.adesso).toEqual(TEMPI.nebbia);
    expect(m.passo(0.1, 25)).toBe(false);
  });
  it('dopo la pioggia la terra resta bagnata per un po’', () => {
    const m = new Meteo('pioggia');
    expect(m.bagnato).toBe(1);
    m.scegli('sereno', false);
    for (let i = 0; i < 300; i++) m.passo(0.1, 25);
    expect(m.adesso.pioggia).toBeLessThan(0.05);
    expect(m.bagnato).toBeGreaterThan(0.3);
  });
  it('ogni tempo ha valori sensati', () => {
    for (const k of METEO) for (const v of Object.values(TEMPI[k])) expect(Number.isFinite(v) && v >= 0).toBe(true);
  });
});
