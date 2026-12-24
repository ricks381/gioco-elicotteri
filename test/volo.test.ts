import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { CicloFisso } from '../src/core/ciclo';
import { PREDEFINITE } from '../src/core/impostazioni';
import { Ingressi } from '../src/input/ingressi';
import { Pilota } from '../src/input/pilota';
import { MondoFisico } from '../src/physics/mondo';
import { Volo, type Evento, type Partenza } from '../src/physics/volo';
import type { IdElicottero } from '../src/vehicles/dati';
import { terrenoDiProva } from './terrenoDiProva';

const DT = 1 / CONFIG.fisica.passiAlSecondo;
const DUE: IdElicottero[] = ['seahawk', 'ch47'];
let mondo: MondoFisico;

beforeAll(async () => {
  mondo = await MondoFisico.crea(terrenoDiProva());
});
afterAll(() => mondo.libera());

const vivi: Volo[] = [];
afterEach(() => vivi.splice(0).forEach((v) => v.libera()));

/** Un volo di prova: `fai(secondi)` fa scorrere il tempo e raccoglie gli eventi. */
function prova(id: IdElicottero, p: Partenza = { x: 0, z: 0, altezza: 30 }) {
  vivi.splice(0).forEach((x) => x.libera());
  const v = new Volo(mondo, id, 5);
  vivi.push(v);
  v.riparti(p);
  const eventi: Evento[] = [];
  const passo = () => {
    v.passo(DT);
    mondo.passo();
    v.dopo(DT);
    eventi.push(...v.eventi.splice(0));
  };
  const fai = (secondi: number, ogni?: () => void) => {
    for (let i = 0; i < Math.round(secondi / DT); i++) {
      passo();
      ogni?.();
    }
  };
  return { v, eventi, passo, fai };
}

describe.each(DUE)('%s', (id) => {
  it('test 1: in hovering automatico per 60 secondi si sposta meno di 0,5 m', () => {
    for (const vento of [0, 10]) {
      const { v, fai } = prova(id);
      v.vento.velocita = vento;
      v.comandi.hovering = true;
      fai(12);
      const da = v.adesso.posizione.clone();
      let massimo = 0;
      fai(60, () => (massimo = Math.max(massimo, v.adesso.posizione.distanceTo(da))));
      expect(massimo, `vento ${vento} m/s`).toBeLessThan(0.5);
      expect(v.distrutto).toBe(false);
    }
  });

  it('levette e grilletti appena fuori posto non lo muovono, e un tocco di levetta lo sposta poco e senza rimbalzi', () => {
    // com'è senza toccare nulla: il vento sposta un po' anche così
    const libero = prova(id);
    libero.fai(20);
    const atteso = libero.v.adesso.posizione.clone();

    const { v, fai } = prova(id);
    let assi = [0.07, -0.06, 0.05, 0.08];
    const grilletti = [0.02, 0.025];
    Object.defineProperty(navigator, 'getGamepads', {
      configurable: true,
      value: () => [{ index: 0, id: 'Xbox', mapping: 'standard', connected: true, axes: assi, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: false, value: grilletti[i - 6] ?? 0 })) }],
    });
    const ingressi = new Ingressi();
    ingressi.doveSono = () => 'volo';
    const pilota = new Pilota({ ...PREDEFINITE, posti: {} }, ingressi);
    let n = 0;
    const guida = (secondi: number) =>
      fai(secondi, () => {
        if (n++ % 2) return;
        ingressi.passo(1 / 60);
        pilota.aggiorna(1 / 60, v);
      });
    ingressi.usa('controller');
    guida(20);
    expect(v.comandi).toMatchObject({ su: 0, gira: 0, avanti: 0, destra: 0 });
    expect(v.adesso.posizione.distanceTo(atteso)).toBeLessThan(0.001);

    v.comandi.hovering = true;
    guida(2);
    const h = v.adesso.posizione.clone();
    assi = [0, -0.45, 0, 0];
    guida(0.5);
    assi = [0, 0, 0, 0];
    guida(4);
    const mosso = h.z - v.adesso.posizione.z;
    expect(mosso).toBeGreaterThan(0.1);
    expect(mosso).toBeLessThan(1);
    expect(v.letture.velocita.length()).toBeLessThan(0.1);
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [] });
  });

  it('test 2: la stessa manovra a 30, 60 e 144 fotogrammi al secondo finisce nello stesso punto', () => {
    const arrivi = [30, 60, 144].map((fps) => {
      const { v, passo } = prova(id);
      const ciclo = new CicloFisso(DT, CONFIG.fisica.maxPassiPerFotogramma, passo);
      for (let f = 0; f < 24 * fps; f++) {
        const t = f / fps;
        const k = v.comandi;
        k.avanti = t < 8 ? 0.7 : t < 12 ? -0.4 : 0;
        k.destra = t > 4 && t < 8 ? 0.5 : 0;
        k.su = t > 2 && t < 5 ? 0.6 : 0;
        k.gira = t > 13 && t < 15 ? 0.8 : 0;
        ciclo.avanza(1 / fps);
      }
      const p = v.adesso.posizione.clone();
      return p;
    });
    expect(arrivi[0]!.length()).toBeGreaterThan(100);
    expect(arrivi[0]!.distanceTo(arrivi[1]!)).toBeLessThan(0.5);
    expect(arrivi[2]!.distanceTo(arrivi[1]!)).toBeLessThan(0.5);
  });

  it('un principiante accende, decolla, vola, si ferma e atterra senza danni', () => {
    const { v, fai, eventi } = prova(id, { x: 0, z: 0 });
    const k = v.comandi;
    v.motore.durataAvvio = CONFIG.volo.avvioRapido;
    v.motore.accendi();
    fai(6.5);
    expect(v.motore.stato).toBe('acceso');
    expect(v.letture.altezza).toBeLessThan(0.1);
    k.su = 1;
    fai(5);
    k.su = 0;
    fai(3);
    expect(v.letture.altezza).toBeGreaterThan(15);
    expect(Math.abs(v.letture.verticale)).toBeLessThan(0.6);
    k.avanti = 1;
    fai(12);
    expect(v.letture.suolo * 3.6).toBeGreaterThan(75);
    // lascia tutto: si ferma da solo e resta in quota
    k.avanti = 0;
    const quota = v.letture.quota;
    fai(25);
    expect(v.letture.suolo).toBeLessThan(0.5);
    expect(Math.abs(v.letture.quota - quota)).toBeLessThan(8);
    k.su = -1;
    fai(45);
    k.su = 0;
    fai(2);
    expect(v.controllo.posato).toBe(true);
    expect(eventi.map((e) => e.tipo)).toEqual(['decollo', 'atterraggio']);
    expect(eventi[1]).toMatchObject({ voto: 'perfetto' });
  });

  it('avvio completo: rotore a regime in circa 25 secondi', () => {
    const { v, fai } = prova(id, { x: 0, z: 0 });
    v.motore.durataAvvio = CONFIG.volo.avvioCompleto;
    v.motore.accendi();
    fai(6);
    expect(v.giri).toBeLessThan(0.3);
    fai(16);
    expect(v.motore.stato).toBe('avviamento');
    fai(6);
    expect(v.motore.stato).toBe('acceso');
  });

  it('un urto violento contro il terreno è un incidente', () => {
    const { v, fai, eventi } = prova(id, { x: 0, z: 0, altezza: 25 });
    v.controllo.modalita = 'realistica';
    v.comandi.collettivo = 0;
    fai(6);
    expect(eventi.some((e) => e.tipo === 'incidente')).toBe(true);
    expect(v.distrutto).toBe(true);
  });

  it('a motore spento resta fermo dove è parcheggiato', () => {
    const { v, fai } = prova(id, { x: 20, z: 20 });
    v.vento.velocita = 12;
    fai(2);
    const da = v.adesso.posizione.clone();
    fai(20);
    expect(v.adesso.posizione.distanceTo(da)).toBeLessThan(0.05);
  });
});

describe('carattere dei due elicotteri', () => {
  /** Secondi per fermarsi da 100 km/h lasciando le leve, e gradi di muso in su durante la frenata. */
  const frena = (id: IdElicottero, leva: number) => {
    const { v, fai } = prova(id, { x: 0, z: 0, altezza: 60 });
    v.comandi.avanti = 1;
    let t = 0;
    while (v.letture.suolo < 27.8 && t < 60) (fai(0.1), (t += 0.1));
    const accelera = t;
    v.comandi.avanti = leva;
    t = 0;
    while (v.letture.suolo > 1.5 && t < 60) (fai(0.1), (t += 0.1));
    return { accelera, ferma: t };
  };

  it('il Seahawk scatta e si ferma prima del Chinook', () => {
    const s = frena('seahawk', 0);
    const c = frena('ch47', 0);
    expect(c.accelera).toBeGreaterThan(s.accelera * 1.2);
    expect(c.ferma).toBeGreaterThan(s.ferma * 1.05);
    expect(s.ferma).toBeLessThan(18);
    // tirando indietro la leva si frena molto prima
    expect(frena('seahawk', -1).ferma).toBeLessThan(s.ferma * 0.75);
  });

  it('a pieno carico il passo per restare in volo è realistico', () => {
    for (const [id, min, max] of [['seahawk', 0.6, 0.8], ['ch47', 0.45, 0.65]] as const) {
      const { v, fai } = prova(id, { x: 0, z: 0, altezza: 60 });
      fai(8);
      expect(v.letture.passo).toBeGreaterThan(min);
      expect(v.letture.passo).toBeLessThan(max);
      expect(v.letture.potenza).toBeLessThan(0.8);
    }
  });

  it('assistita: volando basso verso le colline sale da solo e non le tocca', () => {
    for (const prua of [0, 90, 200, 310]) {
      const { v, fai, eventi } = prova('seahawk', { x: 0, z: 0, altezza: 25, prua });
      v.comandi.avanti = 0.8;
      let minima = Infinity;
      fai(50, () => (minima = Math.min(minima, v.letture.altezza)));
      expect(eventi, `prua ${prua}`).toEqual([]);
      expect(minima).toBeGreaterThan(2);
    }
  });
});

describe('modalità realistica', () => {
  it('la coppia del rotore gira il Seahawk a destra finché non si dà pedale', () => {
    const { v, fai } = prova('seahawk', { x: 0, z: 0, altezza: 80 });
    v.controllo.modalita = 'realistica';
    fai(2);
    const libera = -v.letture.omega.y;
    expect(libera).toBeGreaterThan(0.12);
    v.comandi.gira = -0.4;
    fai(2);
    expect(Math.abs(v.letture.omega.y)).toBeLessThan(libera);
  });

  it('scendendo in verticale oltre 5 m/s si entra nell’anello di vortice', () => {
    const { v, fai } = prova('seahawk', { x: 0, z: 0, altezza: 300 });
    v.controllo.modalita = 'realistica';
    v.comandi.collettivo = 0.5;
    v.comandi.gira = -0.35;
    let massimo = 0;
    fai(8, () => (massimo = Math.max(massimo, v.letture.vortice)));
    expect(massimo).toBeGreaterThan(0.5);
    expect(v.letture.verticale).toBeLessThan(-8);
  });

  it('a motore spento, avanzando e con poco passo, il rotore continua a girare', () => {
    const { v, fai } = prova('seahawk', { x: 0, z: 0, altezza: 700 });
    v.comandi.avanti = 0.6;
    fai(16);
    v.comandi.avanti = 0;
    v.controllo.modalita = 'realistica';
    v.motore.spegni();
    v.comandi.collettivo = 0.35;
    v.comandi.avanti = -0.35;
    fai(1.3);
    v.comandi.avanti = 0;
    fai(12);
    // il rotore gira grazie all'aria: si scende in fretta ma non in caduta libera
    expect(v.giri).toBeGreaterThan(0.85);
    expect(v.letture.verticale).toBeLessThan(-6);
    expect(v.letture.verticale).toBeGreaterThan(-25);
  });
});

it('senza carburante il motore si ferma', () => {
  const { v, fai, eventi } = prova('seahawk', { x: 0, z: 0 });
  v.motore.pronto();
  v.carburante = 0.05;
  fai(5);
  expect(eventi.some((e) => e.tipo === 'senzaCarburante')).toBe(true);
  expect(v.motore.stato).toBe('spegnimento');
});
