import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { CARICHI } from '../src/loads/dati';
import { Soccorso, type EventoSoccorso } from '../src/loads/soccorso';
import { Carico } from '../src/physics/carico';
import { Corda } from '../src/physics/corda';
import { MondoFisico } from '../src/physics/mondo';
import { Volo } from '../src/physics/volo';
import { Impianti } from '../src/vehicles/impianti';
import { terrenoDiProva } from './terrenoDiProva';

const DT = 1 / CONFIG.fisica.passiAlSecondo;
let mondo: MondoFisico;
beforeAll(async () => {
  mondo = await MondoFisico.crea(terrenoDiProva());
});
afterAll(() => mondo.libera());
let pulisci: (() => void)[] = [];
afterEach(() => pulisci.splice(0).forEach((f) => f()));

const [PX, PZ] = CONFIG.soccorso.posto;

/** Seahawk fermo in hovering con il verricello sopra la persona, portellone aperto e addetto pronto. */
function scena(altezza: number) {
  const v = new Volo(mondo, 'seahawk', 5);
  const [x, , z] = v.dati.volo.verricello!;
  v.riparti({ x: PX - x, z: PZ - z, altezza });
  v.comandi.hovering = true;
  const impianti = new Impianti();
  const gancio = new Corda(mondo, v, 'gancio');
  const s = new Soccorso(mondo, v, impianti);
  const eventi: EventoSoccorso['tipo'][] = [];
  s.alEvento = (e) => eventi.push(e.tipo);
  pulisci = [() => gancio.libera(), () => s.corda.libera(), () => s.persona.togli(), () => v.libera()];
  const fai = (secondi: number, basta?: () => boolean) => {
    for (let i = 0; i < Math.round(secondi / DT); i++) {
      impianti.passo(DT);
      gancio.passo(DT);
      s.prima(DT, gancio.riposto);
      v.passo(DT);
      mondo.passo();
      v.dopo(DT);
      gancio.dopo(DT);
      s.dopo(DT);
      if (basta?.()) return true;
    }
    return false;
  };
  const pronti = () => {
    s.usa();
    expect(fai(8, () => s.pronto), 'squadra pronta').toBe(true);
  };
  return { v, s, gancio, impianti, eventi, fai, pronti };
}

describe('il verricello', () => {
  it('porta a bordo una persona e la riporta a terra', () => {
    const { v, s, eventi, fai, pronti } = scena(16);
    pronti();
    fai(0.05);
    expect(eventi).toEqual(['pronto']);
    const vuoto = v.massa;
    s.corda.comando = 1;
    expect(fai(20, () => s.corda.altezza < 1.2)).toBe(true);
    s.corda.comando = 0;
    fai(1);
    expect(s.corda.vicino).toBe(s.persona);
    expect(s.corda.attacca(s.persona)).toBe(true);
    fai(1);
    expect(s.fase).toBe('cavo');
    expect(s.puoSmettere).toBe(false);
    s.corda.comando = -1;
    let massimo = 0;
    expect(fai(25, () => ((massimo = Math.max(massimo, s.corda.inclinazione)), s.fase === 'bordo')), 'a bordo').toBe(true);
    expect(massimo).toBeLessThan(35);
    expect(v.massa - vuoto).toBeGreaterThan(70);
    expect(v.distrutto).toBe(false);
    expect(eventi.at(-1)).toBe('aBordo');
    // a terra, sul piazzale
    v.riparti({ x: 0, z: 0 });
    s.smetti();
    fai(3);
    expect(s.attivo).toBe(false);
    s.faiScendere();
    expect(fai(10, () => s.fase === 'terra')).toBe(true);
    expect(s.salva).toBe(true);
    expect(v.passeggeri).toBe(0);
    const p = s.persona.adesso.posizione;
    expect(p.y - mondo.sotto(p.x, p.y + 1, p.z, s.persona.corpo).quota).toBeLessThan(0.1);
    s.azzera();
    expect(s.persona.adesso.posizione.x).toBeCloseTo(PX, 1);
  });

  it('arriva a 75 m, e regge 270 kg', () => {
    const { v, s, fai, pronti } = scena(90);
    pronti();
    expect(s.corda.capacita).toBe(270);
    s.corda.comando = 1;
    fai(45);
    expect(s.corda.lunghezza).toBeCloseTo(75, 0);
    expect(s.corda.inclinazione).toBeLessThan(4);
    expect(v.distrutto).toBe(false);
  });

  it('col portellone chiuso il cavo non scende', () => {
    const { s, impianti, fai, pronti } = scena(16);
    pronti();
    impianti.portellone.subito(0);
    s.corda.comando = 1;
    fai(1);
    expect(s.corda.riposto).toBe(true);
  });

  it('prende solo le persone, e il gancio dei carichi solo gli oggetti', () => {
    const { s, gancio, fai, pronti } = scena(16);
    const cassa = new Carico(mondo, 'cassa', CARICHI.cassa);
    pulisci.push(() => cassa.libera());
    cassa.metti({ x: PX + 1.4, z: PZ });
    gancio.cala(15);
    fai(0.5);
    expect(gancio.vicino).toBe(cassa);
    gancio.raccogli();
    pronti();
    s.corda.comando = 1;
    fai(20, () => s.corda.altezza < 1);
    s.corda.comando = 0;
    fai(0.5);
    expect(s.corda.vicino).toBe(s.persona);
  });

  it('fermo e raccolto non ruba il carico al gancio', () => {
    const { v, gancio, fai } = scena(16);
    const cassa = new Carico(mondo, 'cassa', CARICHI.cassa);
    pulisci.push(() => cassa.libera());
    gancio.cala(12);
    cassa.appendi(gancio);
    fai(0.2);
    expect(v.traino?.massa).toBeGreaterThan(500);
  });

  it('se si interrompe tutto a metà salita, la persona torna a terra in piedi', () => {
    const { s, fai, pronti } = scena(16);
    pronti();
    s.corda.comando = 1;
    fai(20, () => s.corda.altezza < 1.2);
    s.corda.attacca(s.persona);
    s.corda.comando = 0;
    fai(1);
    s.corda.comando = -1;
    fai(3);
    expect(s.persona.altezza).toBeGreaterThan(2);
    s.ritira();
    fai(1);
    expect(s.fase).toBe('terra');
    expect(s.persona.altezza).toBeLessThan(0.1);
  });
});
