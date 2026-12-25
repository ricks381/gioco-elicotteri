import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { Copione, type Fatti } from '../src/ui/radio';
import { Turno } from '../src/ui/turno';

describe('scritte del volo, una alla volta', () => {
  it('il pericolo copre tutto, poi tocca al messaggio, poi alla radio, poi ai consigli', () => {
    const t = new Turno();
    t.messaggio(2);
    expect(t.passo(0.1, 'grave', true, true)).toBe('allarme');
    expect(t.passo(0.1, null, true, true)).toBe('messaggio');
    for (let i = 0; i < 21; i++) t.passo(0.1, null, true, true);
    expect(t.voce).toBe('radio');
    expect(t.passo(0.1, 'altro', true, true)).toBe('radio');
    expect(t.passo(0.1, 'altro', false, true)).toBe('allarme');
    expect(t.passo(0.1, null, false, true)).toBe('consiglio');
    expect(t.passo(0.1, null, false, false)).toBeNull();
  });

  it('un messaggio coperto troppo a lungo si dimentica, uno coperto poco si legge tutto', () => {
    const t = new Turno();
    t.messaggio(2);
    for (let s = 0; s < 1; s += 0.1) t.passo(0.1, 'grave', false, false);
    let visto = 0;
    while (t.passo(0.1, null, false, false) === 'messaggio') visto += 0.1;
    expect(visto).toBeCloseTo(2, 0);
    t.messaggio(2);
    for (let s = 0; s < CONFIG.scritte.attesa + 0.3; s += 0.1) t.passo(0.1, 'grave', false, false);
    expect(t.passo(0.1, null, false, false)).toBeNull();
  });
});

describe('radio in missione', () => {
  const calmo: Fatti = { carico: { salute: 1, detto: 'il container' }, storta: 4, incidenti: 0, sopra: false };
  const senti = (c: Copione, f: Partial<Fatti>, secondi: number): string[] => {
    const dette: string[] = [];
    for (let s = 0; s < secondi; s += 0.1) dette.push(...[c.passo(0.1, { ...calmo, ...f })?.testo ?? []].flat());
    return dette;
  };

  it('risponde a ciò che succede, ogni cosa una volta sola e mai due frasi di fila', () => {
    const c = new Copione('Porto');
    expect(senti(c, {}, 5)).toEqual([]);
    expect(senti(c, { carico: { salute: 0.8, detto: 'il container' } }, 3)).toEqual(['Piano! Il container non è di gomma']);
    expect(senti(c, { storta: 40 }, 2)).toEqual([]);
    expect(senti(c, {}, 8)).toEqual([]);
    expect(senti(c, { storta: 40 }, 20)).toHaveLength(1);
    expect(senti(c, { incidenti: 1, carico: null }, 3)).toHaveLength(1);
    senti(c, { incidenti: 1 }, 10);
    expect(senti(c, { incidenti: 1, sopra: true }, 1)).toEqual(['Ci sei. Giù piano, così']);
  });
});
