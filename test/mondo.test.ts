import { Vector3 } from 'three/webgpu';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { Vento } from '../src/physics/atmosfera';
import { MondoFisico } from '../src/physics/mondo';
import { Volo } from '../src/physics/volo';
import type { IdElicottero } from '../src/vehicles/dati';
import { Rilievo } from '../src/world/rilievo';

const DT = 1 / CONFIG.fisica.passiAlSecondo;

describe('test 7: posato 120 secondi su un pendio di 5 gradi con vento forte', () => {
  let mondo: MondoFisico;
  beforeAll(async () => {
    const [lato, celle] = [1280, 256];
    const n = celle + 1;
    // sale verso nord-est, con le piccole gobbe che ha un prato vero
    const quote = Float32Array.from({ length: n * n }, (_, i) => {
      const [x, z] = [((i % n) * lato) / celle - lato / 2, (Math.floor(i / n) * lato) / celle - lato / 2];
      return 80 + ((x - z) / Math.SQRT2) * Math.tan((5 * Math.PI) / 180) + 0.04 * Math.sin(x * 0.31) * Math.cos(z * 0.27);
    });
    mondo = await MondoFisico.crea(new Rilievo(lato, celle, quote));
  });
  afterAll(() => mondo.libera());

  it.each(['seahawk', 'ch47'] as IdElicottero[])('%s: meno di 5 cm e nessun tremolio', (id) => {
    // muso in salita e di traverso, sottovento e controvento
    for (const prua of [0, Math.PI / 2]) {
      const v = new Volo(mondo, id, 9);
      v.riparti({ x: 0, z: 0, prua });
      v.vento.velocita = CONFIG.vento.scelte.forte;
      const passo = () => (v.passo(DT), mondo.passo(), v.dopo(DT));
      for (let i = 0; i < 5 / DT; i++) passo();
      const da = v.adesso.posizione.clone();
      let [lontano, trema, scatti] = [0, 0, 0];
      const prima = new Vector3();
      for (let i = 0; i < 120 / DT; i++) {
        prima.copy(v.adesso.posizione);
        passo();
        lontano = Math.max(lontano, v.adesso.posizione.distanceTo(da));
        const mosso = v.adesso.posizione.distanceTo(prima);
        trema = Math.max(trema, mosso);
        if (mosso > 0.0005) scatti++;
      }
      expect(lontano, `prua ${prua}`).toBeLessThan(0.05);
      expect(trema, 'spostamento in un solo passo').toBeLessThan(0.002);
      expect(scatti, 'passi in cui si muove').toBeLessThan(120);
      expect(v.distrutto).toBe(false);
      v.libera();
    }
  }, 60_000);
});

describe('vento sull’isolotto', () => {
  const piatto = { altezza: () => 17 };
  const misura = (v: Vento, x: number, z: number) => {
    const giu: number[] = [];
    const forza: number[] = [];
    for (let t = 0; t < 120; t += 0.1) {
      const w = v.a({ x, y: 27, z }, t, piatto);
      giu.push(w.y);
      forza.push(Math.hypot(w.x, w.z));
    }
    const media = forza.reduce((a, b) => a + b, 0) / forza.length;
    return { media, salti: Math.sqrt(forza.reduce((a, b) => a + (b - media) ** 2, 0) / forza.length), su: Math.max(...giu.map(Math.abs)) };
  };
  const vento = (faro: boolean, scossoni = 1) => {
    const v = new Vento(4);
    v.velocita = 10;
    v.scossoni = scossoni;
    if (faro) v.faro = { x: 0, z: 0, base: 17, alto: 26 };
    return v;
  };

  it('le raffiche sono più forti che a terra, e dietro il faro ancora di più', () => {
    const terra = misura(vento(false), 60, 80);
    const isolotto = misura(vento(true), 60, 80);
    // il vento viene da ovest: a est del faro si è nella sua scia
    const dietro = misura(vento(true), 30, 0);
    expect(isolotto.salti).toBeGreaterThan(terra.salti * 1.15);
    expect(dietro.salti).toBeGreaterThan(isolotto.salti);
    expect(dietro.media).toBeLessThan(isolotto.media * 0.9);
    expect(dietro.su).toBeGreaterThan(1.2);
  });

  it('in Assistita gli scossoni sono più leggeri che in Realistica, e senza vento non ce ne sono', () => {
    const facile = misura(vento(true, CONFIG.vento.isolotto.assistita), 30, 0);
    const vero = misura(vento(true, 1), 30, 0);
    expect(facile.su).toBeLessThan(vero.su * 0.6);
    const calmo = vento(true);
    calmo.velocita = 0;
    expect(calmo.a({ x: 30, y: 27, z: 0 }, 5, piatto).length()).toBe(0);
  });
});
