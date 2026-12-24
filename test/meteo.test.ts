import { Vector3 } from 'three/webgpu';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { MondoFisico } from '../src/physics/mondo';
import { Volo } from '../src/physics/volo';
import { testoOra } from '../src/ui/oraMeteo';
import { ID_ELICOTTERI } from '../src/vehicles/dati';
import { LUOGHI } from '../src/world/luoghi';
import { Meteo, nelDeserto, TEMPI } from '../src/world/meteo';
import { Rilievo } from '../src/world/rilievo';

describe('tempesta di sabbia', () => {
  it('sta nel deserto e finisce prima dell’aeroporto', () => {
    expect(nelDeserto(LUOGHI.deserto.x, LUOGHI.deserto.z)).toBe(1);
    expect(nelDeserto(1130, 1900)).toBeLessThan(0.6);
    expect(nelDeserto(300, -700)).toBe(0);
    expect(nelDeserto(-2800, -400)).toBe(0);
  });
  it('fuori dal deserto è solo vento con l’aria velata', () => {
    const m = new Meteo();
    m.sabbia = 0;
    m.scegli('sabbia', true);
    expect(m.adesso.nebbia).toBe(0);
    expect(m.adesso.vista).toBeGreaterThan(TEMPI.sabbia.vista * 2);
    // entrandoci arriva poco a poco
    m.sabbia = 1;
    for (let i = 0; i < 5; i++) m.passo(1, 25);
    expect(m.adesso.nebbia).toBeGreaterThan(0);
    expect(m.adesso.nebbia).toBeLessThan(TEMPI.sabbia.nebbia);
    for (let i = 0; i < 120; i++) m.passo(1, 25);
    expect(m.adesso.vista).toBeCloseTo(TEMPI.sabbia.vista, 0);
  });
});

describe('col maltempo si vola', () => {
  let mondo: MondoFisico;
  beforeAll(async () => {
    mondo = await MondoFisico.crea(new Rilievo(1280, 64, new Float32Array(65 * 65).fill(20)));
  });
  afterAll(() => mondo.libera());
  const DT = 1 / CONFIG.fisica.passiAlSecondo;

  // il tempo peggiore: vento forte e tempesta di sabbia
  it.each(ID_ELICOTTERI)('%s: in hovering resta quasi fermo anche con le raffiche più forti', (id) => {
    for (const tempo of [TEMPI.vento, TEMPI.sabbia]) {
      const v = new Volo(mondo, id, 3);
      v.vento.velocita = tempo.vento;
      v.vento.raffiche = tempo.raffiche;
      v.riparti({ x: 0, z: 0, altezza: 12, prua: 0.7 });
      v.controllo.modalita = 'assistita';
      v.comandi.hovering = true;
      const passo = () => (v.passo(DT), mondo.passo(), v.dopo(DT));
      for (let i = 0; i < 12 / DT; i++) passo();
      const da = v.adesso.posizione.clone();
      let [largo, alto] = [0, 0];
      const d = new Vector3();
      for (let i = 0; i < 40 / DT; i++) {
        passo();
        d.copy(v.adesso.posizione).sub(da);
        largo = Math.max(largo, Math.hypot(d.x, d.z));
        alto = Math.max(alto, Math.abs(d.y));
      }
      expect(v.distrutto).toBe(false);
      expect(largo, 'spostamento').toBeLessThan(5);
      expect(alto, 'quota').toBeLessThan(3);
      v.libera();
    }
  }, 40_000);
});

it('l’ora si legge come su un orologio', () => {
  expect(testoOra(17.5)).toBe('17:30');
  expect(testoOra(0)).toBe('0:00');
  expect(testoOra(24)).toBe('0:00');
  expect(testoOra(6.999)).toBe('7:00');
});
