import { describe, expect, it } from 'vitest';
import { densitaRelativa, Vento } from '../src/physics/atmosfera';
import { anelloDiVortice, effettoSuolo, passoPerSpinta, potenza, spinta, traslazione, type Flusso } from '../src/physics/rotore';

const flusso = (p: Partial<Flusso> = {}): Flusso => ({ assiale: 0, traverso: 0, densita: 1, suolo: 500, acqua: false, ...p });
const R = 8.18;
const T = 101_000;
const S = (c: number, g: number, f: Flusso) => spinta(c, g, T, R, 30, f);

describe('rotore', () => {
  it('la spinta cresce con il passo e con il quadrato dei giri', () => {
    expect(S(0.8, 1, flusso()) / S(0.4, 1, flusso())).toBeCloseTo(2, 5);
    expect(S(0.8, 0.9, flusso()) / S(0.8, 1, flusso())).toBeCloseTo(0.81, 5);
  });

  it('effetto suolo: niente in alto, al massimo +25%, metà sull’acqua', () => {
    expect(effettoSuolo(100, R)).toBeCloseTo(1, 2);
    expect(effettoSuolo(6, R)).toBeCloseTo(1 / (1 - (R / 24) ** 2), 6);
    expect(effettoSuolo(1, R)).toBe(1.25);
    expect(effettoSuolo(1, R, true)).toBe(1.125);
  });

  it('portanza traslazionale tra 30 e 80 km/h, fino a +20%', () => {
    expect(traslazione(25 / 3.6)).toBe(1);
    expect(traslazione(55 / 3.6)).toBeCloseTo(1.1, 2);
    expect(traslazione(90 / 3.6)).toBeCloseTo(1.2, 6);
  });

  it('il passo calcolato dà proprio la spinta voluta', () => {
    const f = flusso({ assiale: 3, traverso: 20, densita: 0.93, suolo: 12 });
    expect(S(passoPerSpinta(70_000, 0.97, T, R, 30, f), 0.97, f)).toBeCloseTo(70_000, 0);
  });

  it('serve meno potenza a 100 km/h che in hovering, e scendendo l’aria fa girare il rotore', () => {
    const p = (f: Flusso) => potenza(74_000, 1, R, 430_000, 27, f);
    expect(p(flusso({ traverso: 28 }))).toBeLessThan(p(flusso()) * 0.75);
    expect(p(flusso({ traverso: 28, assiale: -12 }))).toBeLessThan(0);
  });

  it('l’anello di vortice nasce scendendo in verticale, non in traslazione', () => {
    expect(anelloDiVortice(flusso({ assiale: -4 }))).toBe(0);
    expect(anelloDiVortice(flusso({ assiale: -8 }))).toBeGreaterThan(0.5);
    expect(anelloDiVortice(flusso({ assiale: -8, traverso: 20 }))).toBe(0);
  });
});

describe('aria', () => {
  it('in quota l’aria è più leggera', () => {
    expect(densitaRelativa(0)).toBe(1);
    expect(densitaRelativa(1000)).toBeCloseTo(0.907, 2);
  });

  it('il vento soffia dalla direzione giusta, è più forte in alto e uguale a parità di seme', () => {
    const piatto = { altezza: () => 0 };
    const v = new Vento(3);
    v.velocita = 10;
    v.da = 270;
    let basso = 0;
    let alto = 0;
    for (let t = 0; t < 300; t++) {
      basso += v.a({ x: 0, y: 10, z: 0 }, t, piatto).x / 300;
      alto += v.a({ x: 0, y: 300, z: 0 }, t, piatto).x / 300;
    }
    expect(basso).toBeGreaterThan(8.5);
    expect(alto).toBeGreaterThan(basso * 1.3);
    const altro = new Vento(3);
    altro.velocita = 10;
    expect(altro.a({ x: 5, y: 40, z: 9 }, 12.3, piatto).toArray()).toEqual(v.a({ x: 5, y: 40, z: 9 }, 12.3, piatto).toArray());
  });
});
