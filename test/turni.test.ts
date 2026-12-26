import { describe, expect, it } from 'vitest';
import { Turni } from '../src/fx/turni';

/** Simula dei fotogrammi: ogni tanto un lavoro raro chiede di farsi. Restituisce quali lavori sono finiti in ogni fotogramma. */
function gira(gancio: boolean, rari: (i: number) => number) {
  const t = new Turni();
  let inFila = 0;
  return Array.from({ length: 200 }, (_, i) => {
    t.comincia(gancio);
    inFila += rari(i);
    const fatti: string[] = [];
    // due lavori rari diversi possono chiedere nello stesso fotogramma
    for (let k = 0; k < 2; k++) {
      if (inFila > 0 && t.raro()) {
        inFila--;
        fatti.push('raro');
      }
    }
    if (t.vicine) fatti.push('vicine');
    if (gancio && t.vistaGancio) fatti.push('gancio');
    return fatti;
  });
}

describe('un solo lavoro pesante per fotogramma', () => {
  it.each([[true], [false]])('con la vista dal gancio: %s', (gancio) => {
    const f = gira(gancio, (i) => (i % 23 === 0 ? 2 : 0));
    expect(Math.max(...f.map((x) => x.length))).toBe(1);
    // nessun lavoro resta indietro
    expect(f.flat().filter((x) => x === 'raro')).toHaveLength(2 * Math.ceil(200 / 23));
    expect(f.filter((x) => x[0] === 'vicine').length).toBeGreaterThan(gancio ? 75 : 85);
    if (gancio) expect(f.filter((x) => x[0] === 'gancio')).toHaveLength(100);
  });

  it('le ombre vicine non aspettano mai più di quattro fotogrammi', () => {
    let da = 0;
    for (const x of gira(true, (i) => (i % 40 === 0 ? 1 : 0))) {
      da = x.includes('vicine') ? 0 : da + 1;
      expect(da).toBeLessThan(4);
    }
  });
});
