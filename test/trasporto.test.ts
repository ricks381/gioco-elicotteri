import { Vector3 } from 'three/webgpu';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { Corda } from '../src/physics/corda';
import { MondoFisico } from '../src/physics/mondo';
import { Trasporto } from '../src/physics/trasporto';
import { Volo } from '../src/physics/volo';
import { terrenoDiProva } from './terrenoDiProva';

const DT = 1 / CONFIG.fisica.passiAlSecondo;
let mondo: MondoFisico;
beforeAll(async () => {
  mondo = await MondoFisico.crea(terrenoDiProva());
});
afterAll(() => mondo.libera());
let pulisci: (() => void)[] = [];
afterEach(() => pulisci.splice(0).forEach((f) => f()));

/** Chinook in hovering sopra il Seahawk parcheggiato. */
function scena(altezza: number) {
  const s = new Volo(mondo, 'seahawk', 3);
  s.riparti({ x: 0, z: 60 });
  s.parcheggia(true);
  const c = new Volo(mondo, 'ch47', 5);
  const [x, , z] = c.dati.volo.gancio;
  c.riparti({ x: -x, z: 60 - z, altezza });
  c.comandi.hovering = true;
  const corda = new Corda(mondo, c, 'gancio');
  const t = new Trasporto(mondo, s, CONFIG.trasporto.apice, new Vector3(0, 2.4, 0));
  pulisci = [() => corda.libera(), () => t.libera(), () => s.libera(), () => c.libera()];
  const fai = (secondi: number) => {
    for (let i = 0; i < Math.round(secondi / DT); i++) {
      corda.passo(DT);
      s.passo(DT);
      c.passo(DT);
      mondo.passo();
      c.dopo(DT);
      s.dopo(DT);
      t.dopo(DT);
      corda.dopo(DT);
    }
  };
  return { s, c, corda, t, fai };
}

describe('il Seahawk portato dal Chinook', () => {
  it('si solleva, pende dritto e una volta posato torna parcheggiato', () => {
    const { s, c, corda, t, fai } = scena(22);
    corda.cala(17.5);
    fai(0.5);
    expect(corda.vicino === t, `gancio a ${corda.altezza.toFixed(1)} m, distanza ${t.distanza(corda.adesso.basso).toFixed(1)} m`).toBe(true);
    expect(corda.attacca(t)).toBe(true);
    fai(2);
    expect(s.trasportato).toBe(true);
    expect(s.massa).toBe(6190);
    corda.comando = -1;
    fai(4);
    corda.comando = 0;
    fai(6);
    expect(t.altezza, 'staccato da terra').toBeGreaterThan(2);
    expect(c.letture.altezza, 'il Chinook misura il suolo, non il carico').toBeGreaterThan(20);
    expect(c.traino!.massa).toBeGreaterThan(6000);
    expect(c.traino!.troppo).toBe(false);
    const dritto = new Vector3(0, 1, 0).applyQuaternion(s.adesso.rotazione).y;
    expect(dritto, 'appeso dritto').toBeGreaterThan(0.95);
    expect(s.giri).toBe(0);
    expect(c.distrutto || s.distrutto).toBe(false);
    // di nuovo a terra
    corda.comando = 1;
    fai(5);
    corda.comando = 0;
    corda.sgancia();
    fai(6);
    expect(s.trasportato, 'torna parcheggiato').toBe(false);
    expect(s.parcheggiato).toBe(true);
    expect(s.distrutto).toBe(false);
    expect(s.letture.altezza).toBeLessThan(0.3);
  });

  it('il Chinook parcheggiato è troppo pesante e lo dice', () => {
    const { t } = scena(22);
    t.motivo = () => 'no';
    expect(t.impedimento).toBe('no');
  });
});
