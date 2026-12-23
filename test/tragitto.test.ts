import { Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { tragitto } from '../src/core/tragitto';
import { ELICOTTERI, type GruppoParti } from '../src/vehicles/dati';

const sguardo = (g: GruppoParti) => ({ posizione: new Vector3(...g.sguardo[0]), bersaglio: new Vector3(...g.sguardo[1]) });

/** Altezza da terra della fusoliera, metro per metro dal muso alla coda (misurata sui modelli). `da` è la prima z. */
const PROFILO = {
  seahawk: { da: -5, alto: [1.4, 1.6, 2.4, 2.5, 3.6, 3.6, 3.6, 3.2, 2.9, 2.3, 2.2, 1, 2, 2.1, 4, 4.2] },
  ch47: { da: -8, alto: [2.2, 3.5, 4.4, 4.4, 4.1, 3.5, 3.4, 3.6, 3.1, 3, 3, 3.7, 5, 5.4, 5.4, 5.4, 5.1] },
};

describe('spostamento della telecamera', () => {
  it('parte e arriva dove deve', () => {
    const [a, b] = ELICOTTERI.ch47.parti.slice(0, 2).map(sguardo);
    expect(tragitto(a!, b!, 0).posizione.distanceTo(a!.posizione)).toBeLessThan(1e-6);
    expect(tragitto(a!, b!, 1).posizione.distanceTo(b!.posizione)).toBeLessThan(1e-6);
  });

  it.each(['seahawk', 'ch47'] as const)('non attraversa mai la fusoliera: %s', (id) => {
    const inizio = { posizione: new Vector3(-0.62, 0.17, -0.77).normalize().multiplyScalar(26).add(new Vector3(0, 2, 0)), bersaglio: new Vector3(0, 2, 0) };
    // le leve stanno dentro l'abitacolo: lì bisogna entrare per forza
    const viste = [inizio, ...ELICOTTERI[id].parti.filter((g) => !g.nome.startsWith('Cloche')).map(sguardo)];
    const { da: primo, alto } = PROFILO[id];
    for (const da of viste) for (const a of viste) for (let i = 0; i <= 60; i++) {
      const { posizione: p } = tragitto(da, a, i / 60);
      const tetto = alto[Math.round(p.z) - primo] ?? 0;
      expect(Math.abs(p.x) < (p.z > 6 && id === 'seahawk' ? 0.6 : 1.9) && p.y < tetto, `${p.toArray().map((x) => x.toFixed(1))} da ${da.posizione.toArray()} a ${a.posizione.toArray()}`).toBe(false);
    }
  });
});
