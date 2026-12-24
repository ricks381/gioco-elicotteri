import { beforeAll, describe, expect, it } from 'vitest';
import { Volo, type Evento } from '../src/physics/volo';
import { MondoFisico } from '../src/physics/mondo';
import { Onde, riparo } from '../src/physics/onde';
import { CONFIG } from '../src/config';
import { terrenoDiProva } from './terrenoDiProva';

const DT = 1 / 120;

describe('mare', () => {
  it('le onde restano sotto la quota massima, si calmano a riva e nel porto', () => {
    const o = new Onde();
    let [alto, riva, porto] = [0, 0, 0];
    for (let i = 0; i < 4000; i++) {
      o.tempo = i * 0.37;
      const [x, z] = [-2000 - (i % 97) * 13, (i % 89) * 17];
      alto = Math.max(alto, Math.abs(o.altezza(x, z, 60)));
      riva = Math.max(riva, Math.abs(o.altezza(x, z, 0)));
      porto = Math.max(porto, Math.abs(o.altezza(CONFIG.mare.porto.x, CONFIG.mare.porto.z, 60)));
    }
    expect(alto).toBeLessThan(o.massima);
    expect(alto).toBeGreaterThan(0.35);
    expect(riva).toBeLessThan(alto * 0.2);
    expect(porto).toBeLessThan(alto * 0.35);
    expect(riparo(-3000, 0)).toBeCloseTo(1, 5);
  });

  it('il mare cambia poco a poco, senza scalini', () => {
    const o = new Onde();
    o.voluto = CONFIG.mare.scelte.tempesta;
    let salto = 0;
    let prima = o.altezza(-2500, 0, 60);
    for (let i = 0; i < 120 * 40; i++) {
      o.passo(DT);
      const h = o.altezza(-2500, 0, 60);
      salto = Math.max(salto, Math.abs(h - prima));
      prima = h;
    }
    expect(o.stato).toBeCloseTo(CONFIG.mare.scelte.tempesta, 1);
    expect(salto).toBeLessThan(0.03);
  });
});

describe('elicottero in acqua', () => {
  let mondo: MondoFisico;
  const onde = new Onde();
  onde.stato = onde.voluto = 0.3;
  beforeAll(async () => {
    mondo = await MondoFisico.crea(terrenoDiProva());
    // tutto il campo di prova sotto 30 metri d'acqua
    const livello = mondo.rilievo.altezza(0, 0) + 30;
    mondo.acqua = (x, z) => livello + onde.altezza(x, z, 30);
  });

  const scendi = (id: 'seahawk' | 'ch47', cadi: number) => {
    const v = new Volo(mondo, id);
    v.riparti({ x: 0, z: 0, altezza: 6 });
    const eventi: Evento[] = [];
    const fai = (s: number) => {
      for (let t = 0; t < s; t += DT) {
        onde.passo(DT);
        v.passo(DT);
        mondo.passo();
        v.dopo(DT);
        eventi.push(...v.eventi.splice(0));
      }
    };
    v.comandi.su = cadi;
    return { v, fai, eventi };
  };

  it.each(['seahawk', 'ch47'] as const)('%s: si posa piano, galleggia e può ripartire', (id) => {
    const { v, fai, eventi } = scendi(id, -0.35);
    fai(14);
    expect(v.distrutto, JSON.stringify(eventi)).toBe(false);
    expect(v.bagnato).toBeGreaterThan(1);
    const y = v.adesso.posizione.y + v.dati.suolo - mondo.acqua!(0, 0)!;
    expect(y).toBeGreaterThan(-2.2);
    expect(y).toBeLessThan(0.2);
    v.comandi.su = 0.8;
    fai(8);
    expect(v.letture.altezza).toBeGreaterThan(3);
    expect(v.bagnato).toBe(0);
    v.libera();
  }, 20_000);

  it('a motore spento affonda', () => {
    const { v, fai, eventi } = scendi('seahawk', -0.35);
    fai(14);
    v.motore.spegni();
    fai(CONFIG.volo.acqua.affonda + 25);
    expect(eventi.some((e) => e.tipo === 'incidente' && e.causa === 'acqua')).toBe(true);
    expect(v.adesso.posizione.y).toBeLessThan(mondo.acqua!(0, 0)! - 3);
    v.libera();
  }, 40_000);
});
