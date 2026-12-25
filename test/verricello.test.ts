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
  pulisci = [() => gancio.libera(), () => s.corda.libera(), () => s.persone.forEach((p) => p.togli()), () => v.libera()];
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

  it('tre naufraghi col giubbotto galleggiano sulle onde e salgono uno alla volta', () => {
    let tempo = 0;
    // onde di un metro ogni sei secondi, sopra un fondale di otto metri
    mondo.acqua = (x) => 8 + 0.5 * Math.sin((tempo * 2 * Math.PI) / 6 + x / 8);
    const { v, s, eventi, fai, pronti } = scena(20);
    pulisci.push(() => (mondo.acqua = null));
    s.prepara({ fuori: [{ x: 0, z: 0 }, { x: 14, z: 5 }, { x: -6, z: 16 }], dentro: 0 });
    const passa = (secondi: number, basta?: () => boolean) => {
      for (let i = 0; i < secondi * 20; i++) {
        tempo += 0.05;
        if (fai(0.05, basta)) return true;
      }
      return false;
    };
    passa(6);
    const [vx, , vz] = v.dati.volo.verricello!;
    for (let i = 0; i < 40; i++) {
      passa(0.25);
      for (const p of s.persone) {
        const { x, y, z } = p.adesso.posizione;
        expect(Math.abs(mondo.acqua!(x, z)! - y - CONFIG.soccorso.immersa[1]!), 'segue l’onda').toBeLessThan(0.3);
        expect(p.inAcqua).toBe(true);
      }
    }
    pronti();
    for (let n = 1; n <= 3; n++) {
      const chi = s.fuori[0]!;
      const { x, z } = chi.adesso.posizione;
      v.riparti({ x: x - vx, z: z - vz, altezza: 12 });
      v.comandi.hovering = true;
      passa(1.2);
      expect(s.persona, 'si occupa della più vicina').toBe(chi);
      s.corda.comando = 1;
      expect(passa(20, () => s.corda.vicino === chi), `${n}: a portata`).toBe(true);
      s.corda.comando = 0;
      expect(s.corda.attacca(chi)).toBe(true);
      passa(1);
      s.corda.comando = -1;
      expect(passa(25, () => s.aBordo === n && s.fase !== 'sale'), `${n}: a bordo`).toBe(true);
      expect(s.fuori.length).toBe(3 - n);
      expect(v.passeggeri).toBe(80 * n);
      passa(3);
    }
    expect(s.fase).toBe('bordo');
    expect(eventi.filter((e) => e === 'aBordo').length).toBe(3);
    // al punto di controllo: due già salve, una ancora in acqua
    s.prepara({ fuori: [{ x: 0, z: 0 }], dentro: 2 });
    expect([s.aBordo, s.fuori.length, s.fase, v.passeggeri]).toEqual([2, 1, 'terra', 160]);
    // a terra scendono una dopo l'altra, e poi torna la persona del piazzale
    mondo.acqua = null;
    s.prepara({ fuori: [], dentro: 3 });
    v.riparti({ x: 60, z: 0 });
    s.faiScendere();
    expect(passa(20, () => s.aBordo === 0)).toBe(true);
    expect(v.passeggeri).toBe(0);
    passa(1);
    const [a, b, c] = s.fuori.map((p) => p.adesso.posizione);
    expect(Math.min(a!.distanceTo(b!), b!.distanceTo(c!))).toBeGreaterThan(0.5);
    s.prepara(null);
    expect(s.dove).toHaveLength(1);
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
