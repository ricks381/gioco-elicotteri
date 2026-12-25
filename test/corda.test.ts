import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { CARICHI, type IdCarico } from '../src/loads/dati';
import { Carico } from '../src/physics/carico';
import { Corda } from '../src/physics/corda';
import { MondoFisico } from '../src/physics/mondo';
import { Volo, type Partenza } from '../src/physics/volo';
import type { IdElicottero } from '../src/vehicles/dati';
import { terrenoDiProva } from './terrenoDiProva';

const DT = 1 / CONFIG.fisica.passiAlSecondo;
let mondo: MondoFisico;
beforeAll(async () => {
  mondo = await MondoFisico.crea(terrenoDiProva());
});
afterAll(() => mondo.libera());

let pulisci: (() => void)[] = [];
afterEach(() => pulisci.splice(0).forEach((f) => f()));

/** Elicottero, corda e un carico posato sotto. */
function scena(id: IdElicottero, carico: IdCarico | null, p: Partenza = { x: 0, z: 0, altezza: 30 }, corda = 20) {
  pulisci.splice(0).forEach((f) => f());
  const v = new Volo(mondo, id, 5);
  v.riparti(p);
  const c = new Corda(mondo, v, 'gancio');
  const k = carico ? new Carico(mondo, carico, CARICHI[carico]) : null;
  k?.metti({ x: p.x, z: p.z });
  mondo.passo();
  pulisci = [() => c.libera(), () => k?.libera(), () => v.libera()];
  c.cala(corda);
  const passo = () => {
    c.passo(DT);
    k?.passo(DT);
    v.passo(DT);
    mondo.passo();
    v.dopo(DT);
    k?.dopo(DT);
    c.dopo(DT);
  };
  const fai = (secondi: number, ogni?: (t: number) => void) => {
    for (let i = 0; i < Math.round(secondi / DT); i++) {
      passo();
      ogni?.(i * DT);
    }
  };
  return { v, c, k, passo, fai };
}

/** Appeso, corda verticale, tutto fermo; poi si alza con la leva per `secondi`. */
function solleva(id: IdElicottero, carico: IdCarico, lunga = 12, secondi = 14) {
  const s = scena(id, carico, { x: 0, z: 0, altezza: lunga + 5 }, lunga);
  s.fai(1);
  s.c.attacca(s.k!);
  s.fai(2);
  const da = s.k!.corpo.translation().y;
  s.v.comandi.su = 0.6;
  s.fai(secondi);
  return { ...s, salito: s.k!.corpo.translation().y - da };
}

describe('test 3: chi solleva cosa', () => {
  it('il Seahawk con 3.500 kg non si alza, nemmeno quasi senza carburante', () => {
    for (const lunga of [5, 12, 30]) {
      const { salito, v, c } = solleva('seahawk', 'masso', lunga);
      expect(salito, `corda ${lunga} m`).toBeLessThan(0.05);
      expect(v.distrutto).toBe(false);
      expect(c.tensione).toBeGreaterThan(20_000);
    }
    const s = scena('seahawk', 'masso', { x: 0, z: 0, altezza: 17 }, 12);
    s.v.carburante = 60;
    s.c.attacca(s.k!);
    s.fai(2);
    s.v.comandi.su = 1;
    const da = s.k!.corpo.translation().y;
    s.fai(12);
    expect(s.k!.corpo.translation().y - da).toBeLessThan(0.05);
  });

  it('il Chinook con 10.000 kg si alza e resta stabile', () => {
    const { salito, v, k } = solleva('ch47', 'containerPieno');
    expect(salito).toBeGreaterThan(8);
    expect(v.distrutto).toBe(false);
    expect(k!.salute).toBeGreaterThan(0.99);
  });

  it('il Seahawk alza ciò che la tabella gli permette', () => {
    for (const id of ['barile', 'container', 'fuoristrada'] as const) expect(solleva('seahawk', id).salito, id).toBeGreaterThan(5);
  });

  it('il caccia da 14.500 kg non lo alza nessuno dei due', () => {
    for (const id of ['seahawk', 'ch47'] as const) {
      const { salito, v } = solleva(id, 'caccia');
      expect(salito, id).toBeLessThan(0.05);
      expect(v.distrutto).toBe(false);
    }
  });
});

it('test 4: con 10.000 kg e strattoni per 60 secondi la corda si allunga meno del 3%, senza valori non validi', () => {
  const { v, c, k, fai } = solleva('ch47', 'containerPieno', 20, 8);
  let massimo = 0;
  let validi = true;
  fai(60, (t) => {
    const s = Math.floor(t / 1.5);
    v.comandi.su = s % 2 ? 1 : -1;
    v.comandi.avanti = [1, -1, 0, 0.5][s % 4]!;
    v.comandi.destra = [0, 1, -1, 0][(s >> 1) % 4]!;
    c.comando = t > 30 ? (s % 3) - 1 : 0;
    massimo = Math.max(massimo, c.allungamento);
    const p = k!.corpo.translation();
    validi &&= Number.isFinite(p.x + p.y + p.z + c.tensione + v.adesso.posizione.length());
  });
  expect(validi).toBe(true);
  expect(massimo).toBeLessThan(0.03);
  expect(massimo).toBeGreaterThan(0.005);
  expect(v.distrutto).toBe(false);
});

it('test 5: pendolo di 20 m con l’elicottero bloccato, periodo di circa 9 secondi', () => {
  const { v, c, k, fai } = scena('ch47', 'barile', { x: 0, z: 0, altezza: 60 }, 20);
  v.parcheggia(true);
  v.vento.velocita = 0;
  v.controllo.modalita = 'realistica';
  k!.appendi(c, 8);
  const passaggi: number[] = [];
  let prima = 0;
  let massimo = 0;
  fai(40, (t) => {
    const x = k!.corpo.translation().x - v.adesso.posizione.x;
    if (prima < 0 && x >= 0) passaggi.push(t);
    prima = x;
    massimo = Math.max(massimo, Math.abs(x));
  });
  const periodo = (passaggi.at(-1)! - passaggi[0]!) / (passaggi.length - 1);
  expect(passaggi.length).toBeGreaterThan(3);
  expect(periodo).toBeGreaterThan(9 * 0.9);
  expect(periodo).toBeLessThan(9 * 1.1);
  expect(massimo).toBeGreaterThan(2.5);
  expect(massimo).toBeLessThan(3.6);
});

describe('la corda', () => {
  it('tira e non spinge: da lenta non fa forza', () => {
    const { c, fai } = scena('ch47', 'containerPieno', { x: 0, z: 0, altezza: 8 }, 25);
    fai(1);
    c.attacca(c.vicino!);
    fai(1.5);
    let massima = 0;
    fai(3, () => (massima = Math.max(massima, c.tensione)));
    expect(massima).toBe(0);
  });

  it('si allunga e si accorcia a 3 m al secondo, partendo e fermandosi piano, tra 0 e 40 m', () => {
    const { c, fai } = scena('seahawk', null, { x: 0, z: 0, altezza: 80 }, 0);
    c.comando = 1;
    const v: number[] = [];
    fai(16, () => v.push(c.velocita));
    expect(Math.max(...v)).toBeCloseTo(3, 1);
    expect(Math.max(...v.slice(1).map((x, i) => Math.abs(x - v[i]!)))).toBeLessThan(0.1);
    expect(c.lunghezza).toBeCloseTo(40, 1);
    c.comando = -1;
    fai(16);
    expect(c.lunghezza).toBe(0);
    expect(c.riposto).toBe(true);
  });

  it('il gancio vuoto pende sotto l’elicottero e da fermo non trema', () => {
    const { v, c, fai } = scena('seahawk', null, { x: 0, z: 0, altezza: 40 }, 15);
    v.vento.velocita = 0;
    v.comandi.hovering = true;
    fai(20);
    let massima = 0;
    fai(5, () => (massima = Math.max(massima, Math.abs(c.velocitaGancio.y - v.letture.velocita.y))));
    expect(massima).toBeLessThan(0.02);
    expect(c.fine.y).toBeLessThan(v.adesso.posizione.y - 15);
  });

  it('sganciando, il carico cade con la velocità che aveva e l’elicottero, alleggerito, sale', () => {
    const { v, c, k, fai } = solleva('ch47', 'containerPieno', 12, 10);
    v.comandi.su = 0;
    v.comandi.avanti = 0.4;
    fai(6);
    const quota = v.adesso.posizione.y;
    const prima = k!.corpo.linvel();
    c.sgancia();
    fai(DT);
    const dopo = k!.corpo.linvel();
    expect(Math.hypot(dopo.x - prima.x, dopo.z - prima.z)).toBeLessThan(0.1);
    expect(c.carico).toBeNull();
    let sale = 0;
    fai(2, () => (sale = Math.max(sale, v.adesso.posizione.y - quota)));
    expect(sale).toBeGreaterThan(0.4);
    expect(sale).toBeLessThan(6);
    expect(v.distrutto).toBe(false);
  });

  it('oltre 2,5 m l’oggetto non è a portata', () => {
    const { c, fai } = scena('seahawk', 'barile', { x: 0, z: 0, altezza: 24 }, 20);
    fai(2);
    expect(c.vicino).toBeNull();
    c.comando = 1;
    fai(1.4);
    c.comando = 0;
    fai(1);
    expect(c.vicino).not.toBeNull();
  });
});

describe('i carichi', () => {
  it('in modalità assistita le oscillazioni si dimezzano a ogni giro, in realistica no', () => {
    const resto = (modalita: 'assistita' | 'realistica') => {
      const { v, c, k, fai } = scena('ch47', 'barile', { x: 0, z: 0, altezza: 60 }, 20);
      v.controllo.modalita = modalita;
      v.vento.velocita = 0;
      v.parcheggia(true);
      k!.appendi(c, 15);
      let ultimo = 0;
      fai(9.3);
      fai(4.65, () => (ultimo = Math.max(ultimo, Math.abs(k!.corpo.translation().x - v.adesso.posizione.x))));
      return ultimo / (20 * Math.sin((15 * Math.PI) / 180));
    };
    expect(resto('assistita')).toBeLessThan(0.62);
    expect(resto('realistica')).toBeGreaterThan(0.8);
  });

  it('in hovering con il carico appeso l’elicottero resta fermo', () => {
    for (const [id, k] of [['seahawk', 'container'], ['ch47', 'containerPieno']] as const) {
      const { v, fai } = solleva(id, k, 15, 10);
      v.comandi.su = 0;
      v.comandi.hovering = true;
      fai(20);
      const da = v.adesso.posizione.clone();
      let massimo = 0;
      fai(30, () => (massimo = Math.max(massimo, v.adesso.posizione.distanceTo(da))));
      expect(massimo, id).toBeLessThan(0.8);
    }
  });

  it('a 150 km/h l’aria spinge indietro il carico', () => {
    const { v, c, fai } = solleva('ch47', 'container', 20, 12);
    v.comandi.su = 0;
    v.comandi.avanti = 0.62;
    fai(30);
    expect(v.letture.suolo).toBeGreaterThan(38);
    expect(c.inclinazione).toBeGreaterThan(8);
    expect(c.inclinazione).toBeLessThan(60);
    expect(v.distrutto).toBe(false);
  });

  it('un urto forte lo danneggia, posarlo piano no', () => {
    const piano = solleva('ch47', 'container', 12, 6);
    piano.v.comandi.su = -0.5;
    piano.fai(14);
    expect(piano.k!.altezza).toBeLessThan(0.1);
    expect(piano.k!.salute).toBe(1);
    const forte = solleva('ch47', 'container', 12, 6);
    forte.c.sgancia();
    forte.fai(4);
    expect(forte.k!.salute).toBeLessThan(0.9);
  });

  it('test 8: un carico che galleggia resta sulla superficie, con un errore sotto i 20 cm', () => {
    const { k, fai } = scena('ch47', 'container', { x: 0, z: 0, altezza: 60 }, 1);
    const onda = (x: number, _z: number, t: number) => 12 + 0.25 * Math.sin(x * 0.2 + t * 0.9);
    let t = 0;
    mondo.acqua = (x, z) => onda(x, z, t);
    try {
      k!.metti({ x: 0, z: 0 }, 14);
      fai(12, () => (t += DT));
      let errore = 0;
      fai(20, () => {
        t += DT;
        const p = k!.corpo.translation();
        errore = Math.max(errore, Math.abs(k!.immersione - k!.immersioneFerma));
        expect(p.y).toBeGreaterThan(10);
      });
      expect(errore).toBeLessThan(0.2);
    } finally {
      mondo.acqua = null;
    }
  });
});

describe('corda tesa contro uno spigolo', () => {
  /** Un palazzo alto 20 m con la parete a est del carico: l'elicottero ci vola sopra, il carico resta fuori. */
  function palazzo(id: IdElicottero, carico: IdCarico) {
    const s = scena(id, null, { x: -3.5, z: 0, altezza: 33 }, 0);
    const suolo = mondo.rilievo.altezza(-3.5, 0);
    const muro = mondo.aggiungi({ forma: 'scatola', x: 10, y: suolo + 10, z: 0, mezzi: [10, 10, 15] });
    const k = new Carico(mondo, carico, CARICHI[carico]);
    s.c.cala(17);
    k.appendi(s.c);
    pulisci.push(() => k.libera(), () => mondo.togli(muro));
    mondo.aggiorna();
    s.v.comandi.hovering = true;
    const vai = (secondi: number, ogni?: () => void) => {
      for (let i = 0; i < secondi / DT; i++) {
        s.c.passo(DT);
        k.passo(DT);
        s.v.passo(DT);
        mondo.passo();
        s.v.dopo(DT);
        k.dopo(DT);
        s.c.dopo(DT);
        ogni?.();
      }
    };
    return { ...s, k, vai, tetto: suolo + 20 };
  }

  it('si piega sullo spigolo, il carico resta fuori dal muro e il tiro resta quello del suo peso', () => {
    const { v, c, k, vai, tetto } = palazzo('ch47', 'auto');
    vai(3);
    expect(c.perno).toBeNull();
    Object.assign(v.comandi, { hovering: false, destra: 0.12 });
    let massimo = 0;
    vai(7, () => (massimo = Math.max(massimo, c.tensione)));
    Object.assign(v.comandi, { hovering: true, destra: 0 });
    vai(4);
    expect(v.adesso.posizione.x).toBeGreaterThan(1.5);
    expect(c.perno).not.toBeNull();
    expect(c.perno!.y).toBeCloseTo(tetto, 0);
    expect(Math.abs(c.perno!.x)).toBeLessThan(0.2);
    expect(k.corpo.translation().x).toBeLessThan(0);
    const peso = (k.massa + c.pesoGancio) * 9.81;
    expect(c.tensione).toBeGreaterThan(peso * 0.6);
    expect(c.tensione).toBeLessThan(peso * 1.4);
    expect(massimo).toBeLessThan(peso * 3);
    expect(c.allungamento).toBeLessThan(0.02);
    expect(v.distrutto).toBe(false);
  });

  it('tornando indietro si stacca dallo spigolo senza strappi', () => {
    const { v, c, k, vai } = palazzo('ch47', 'auto');
    vai(2);
    Object.assign(v.comandi, { hovering: false, destra: 0.12 });
    vai(9);
    expect(c.perno).not.toBeNull();
    v.comandi.destra = -0.15;
    let massimo = 0;
    vai(9, () => (massimo = Math.max(massimo, c.tensione)));
    expect(c.perno).toBeNull();
    expect(massimo).toBeLessThan((k.massa + c.pesoGancio) * 9.81 * 3);
    expect(k.salute).toBeGreaterThan(0.5);
    expect(v.distrutto).toBe(false);
  });

  it('nemmeno a strattoni di corsa sullo spigolo dà valori non validi o tiri assurdi', () => {
    for (const [id, carico] of [['ch47', 'container'], ['seahawk', 'cassa']] as const) {
      const { v, c, k, vai } = palazzo(id, carico);
      let [massimo, pieghe, era] = [0, 0, false];
      for (let i = 0; i < 12; i++) {
        Object.assign(v.comandi, { hovering: false, destra: i % 2 ? -0.7 : 0.8, avanti: i % 3 ? 0.4 : -0.4 });
        vai(2.5, () => {
          massimo = Math.max(massimo, c.tensione);
          if (!!c.perno !== era) [era, pieghe] = [!era, pieghe + 1];
          expect(Number.isFinite(c.tensione + c.fine.x + v.adesso.posizione.x + k.corpo.translation().y)).toBe(true);
        });
      }
      expect(massimo, id).toBeLessThan((k.massa + c.pesoGancio) * 9.81 * 6);
      expect(pieghe, id).toBeLessThan(40);
    }
  });
});
