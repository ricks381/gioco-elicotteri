import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three/webgpu';
import { CARICHI, ID_CARICHI } from '../src/loads/dati';
import { Imbraco } from '../src/loads/imbraco';

const DT = 1 / 120;
const GIU = new Vector3(0, -1, 0);

describe('cinghie', () => {
  for (const id of ID_CARICHI) {
    it(`${id}: posate non entrano nell'oggetto, tese arrivano al gancio`, () => {
      const d = CARICHI[id];
      const m = new Imbraco(d);
      const dentro = () => {
        let peggio = 0;
        for (const t of m.tiranti)
          for (let i = 0; i < t.x.length; i += 3)
            for (const s of d.scafo) peggio = Math.max(peggio, Math.min(...[0, 1, 2].map((k) => s.mezzi[k as 0] - Math.abs(t.x[i + k]! - s.centro[k as 0]))));
        return peggio;
      };
      expect(dentro()).toBeLessThan(0.02);
      const cima = Math.max(...d.scafo.map((s) => s.centro[1] + s.mezzi[1]));
      expect(m.anello.y).toBeLessThan(cima + 0.4);
      expect(m.anello.y).toBeGreaterThan(0);
      // il gancio solleva l'anello fino all'apice in un secondo
      const da = m.anello.clone();
      const a = new Vector3(0, d.apice, 0);
      for (let i = 1; i <= 240; i++) m.passo(DT, da.clone().lerp(a, Math.min(1, i / 120)), GIU);
      expect(dentro()).toBeLessThan(0.02);
      for (const t of m.tiranti) {
        let l = 0;
        for (let i = 3; i < t.x.length; i += 3) l += Math.hypot(t.x[i]! - t.x[i - 3]!, t.x[i + 1]! - t.x[i - 2]!, t.x[i + 2]! - t.x[i - 1]!);
        expect(Math.abs(l / t.lunga - 1)).toBeLessThan(0.02);
      }
      // lasciate andare, ricadono e si fermano
      m.sveglia();
      let passi = 0;
      while (!m.fermo && passi++ < 1200) m.passo(DT, null, GIU);
      expect(m.fermo).toBe(true);
      expect(dentro()).toBeLessThan(0.02);
    });
  }
});
