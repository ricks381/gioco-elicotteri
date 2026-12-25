import { beforeAll, describe, expect, it } from 'vitest';
import { curva } from '../src/input/curve';
import { Ingressi } from '../src/input/ingressi';
import { Pilota } from '../src/input/pilota';
import { leggiImpostazioni, PREDEFINITE } from '../src/core/impostazioni';
import { Leva } from '../src/core/leva';
import { RisoluzioneAutomatica } from '../src/core/risoluzione';
import type { Volo } from '../src/physics/volo';

const finto = (modalita: 'assistita' | 'realistica') =>
  ({ controllo: { modalita }, letture: { passo: 0.62 }, comandi: { su: 0, gira: 0, avanti: 0, destra: 0, collettivo: 0.5, hovering: false } }) as unknown as Volo;
const imp = (altro = {}) => ({ ...PREDEFINITE, posti: {}, ...altro });
const inVolo = () => {
  const i = new Ingressi();
  i.doveSono = () => 'volo';
  return i;
};

describe('curva di sensibilità', () => {
  it('ferma al centro, piena a fondo corsa, simmetrica e sempre crescente', () => {
    for (const s of [0.5, 1, 1.5]) {
      expect(curva(0.03, s, 0.05)).toBe(0);
      expect(curva(1, s)).toBeCloseTo(1);
      expect(curva(-0.6, s)).toBeCloseTo(-curva(0.6, s));
      for (let x = 0; x < 1; x += 0.02) expect(curva(x + 0.02, s)).toBeGreaterThanOrEqual(curva(x, s));
    }
  });
  it('vicino al centro è molto più fine di una leva lineare', () => expect(curva(0.3)).toBeLessThan(0.15));
  it('più sensibilità = più risposta', () => expect(curva(0.5, 1.4)).toBeGreaterThan(curva(0.5, 0.7) * 1.5));
});

describe('leva a schermo', () => {
  it('nasce sotto il pollice, senza scatti', () => {
    const l = new Leva();
    l.appoggia(1, 200, 600);
    l.muovi(200, 600);
    expect(l.valore).toEqual({ x: 0, y: 0 });
    l.muovi(235, 565);
    expect(l.valore).toEqual({ x: 0.5, y: 0.5 });
  });
  it('segue il dito che esce e risponde subito quando torna', () => {
    const l = new Leva();
    l.appoggia(1, 200, 600);
    l.muovi(400, 600);
    expect(l.valore.x).toBe(1);
    expect(l.base.x).toBeCloseTo(400 - 87.5);
    l.muovi(400 - 52.5, 600);
    expect(l.valore.x).toBeCloseTo(0.5);
  });
  it('lasciata torna al centro; il collettivo invece resta e si riprende senza salti', () => {
    const l = new Leva();
    l.appoggia(1, 200, 600);
    l.muovi(200, 565);
    l.lascia();
    expect(l.valore).toEqual({ x: 0, y: 0 });
    l.resta = true;
    l.appoggia(1, 200, 600);
    l.muovi(200, 565);
    l.lascia();
    expect(l.valore.y).toBeCloseTo(0.5);
    l.appoggia(2, 120, 700);
    l.muovi(120, 700);
    expect(l.valore.y).toBeCloseTo(0.5);
  });
});

describe('dita e tastiera', () => {
  beforeAll(() => {
    if (!globalThis.navigator) Object.defineProperty(globalThis, 'navigator', { value: {} });
  });
  it('la direzione della leva destra resta quella del dito', () => {
    const p = new Pilota(imp(), inVolo());
    const v = finto('assistita');
    Object.assign(p.dita, { destra: 0.3, avanti: 0.6 });
    p.aggiorna(0.016, v);
    expect(v.comandi.avanti / v.comandi.destra).toBeCloseTo(2);
    expect(v.comandi.avanti).toBeGreaterThan(0);
  });
  it('inverte gli assi quando richiesto', () => {
    const p = new Pilota(imp({ invertiAvanti: true, invertiSali: true }), inVolo());
    const v = finto('assistita');
    Object.assign(p.dita, { avanti: 0.8, su: 0.8 });
    p.aggiorna(0.016, v);
    expect(v.comandi.avanti).toBeLessThan(0);
    expect(v.comandi.su).toBeLessThan(0);
  });
  it('in realistica la leva sinistra è il collettivo e lasciandola non cambia', () => {
    const p = new Pilota(imp(), inVolo());
    const v = finto('realistica');
    p.aggiorna(0.016, v);
    expect(v.comandi.collettivo).toBe(0.5);
    p.prende(true);
    p.dita.su = 0.5;
    p.aggiorna(0.016, v);
    expect(v.comandi.collettivo).toBeCloseTo(0.75);
    p.prende(false);
    p.dita.su = 0;
    p.aggiorna(0.016, v);
    expect(v.comandi.collettivo).toBeCloseTo(0.75);
  });
  it("uscendo dall'hovering il collettivo riparte dal passo attuale", () => {
    const p = new Pilota(imp(), inVolo());
    const v = finto('realistica');
    expect(p.hovering(v)).toBe(true);
    expect(p.levaResta(v)).toBe(false);
    p.hovering(v);
    expect(v.comandi.collettivo).toBeCloseTo(0.62);
  });
  it('i tasti muovono i comandi, le interruzioni li azzerano', () => {
    const i = inVolo();
    const p = new Pilota(imp(), i);
    const v = finto('assistita');
    expect(i.daTastiera('KeyW', true)).toBe(true);
    expect(i.daTastiera('KeyQ', true)).toBe(false);
    for (let i = 0; i < 60; i++) p.aggiorna(1 / 60, v);
    expect(i.fonte).toBe('tastiera');
    expect(v.comandi.su).toBeCloseTo(1);
    p.azzera(v);
    p.aggiorna(1 / 60, v);
    expect(v.comandi.su).toBe(0);
  });
});

describe('impostazioni salvate', () => {
  it('si rileggono uguali', () => {
    const i = { ...PREDEFINITE, modalita: 'realistica' as const, sensibilita: 1.3, mancino: true, sempre: false, volumi: { generale: 0.7, elicottero: 0, ambiente: 1, avvisi: 0.4 }, posti: { sinistra: { x: 0.2, y: 0.7 } } };
    expect(leggiImpostazioni(JSON.stringify(i))).toEqual(i);
  });
  it('dati rovinati non rompono il gioco', () => {
    for (const t of [null, '', '{', '[]', 'null', '7', '{"volumi":3}', '{"modalita":"drago","sensibilita":99,"suoni":"si","volumi":{"generale":9,"elicottero":"forte","avvisi":null},"posti":{"sinistra":{"x":4,"y":0},"destra":null}}']) expect(leggiImpostazioni(t)).toEqual(PREDEFINITE);
  });
});

describe('risoluzione automatica', () => {
  const passa = (r: RisoluzioneAutomatica, secondi: number, ms: number, gpu: number | null = null) => {
    for (let t = 0; t < secondi * 1000; t += ms) r.aggiungi(ms, gpu);
    return r.valore;
  };
  it('scende a piccoli passi quando fatica, mai sotto il minimo', () => {
    const r = new RisoluzioneAutomatica();
    expect(passa(r, 2, 33)).toBeCloseTo(1.375);
    expect(passa(r, 60, 33)).toBe(1);
  });
  it('sale quando la scheda video ha tempo libero, mai oltre il massimo', () => expect(passa(new RisoluzioneAutomatica(), 120, 16.7, 6)).toBe(2));
  it('non torna subito dove ha già faticato', () => {
    const r = new RisoluzioneAutomatica();
    passa(r, 1.6, 33);
    expect(passa(r, 40, 16.7, 6)).toBeCloseTo(1.375);
  });
  it('ignora i blocchi isolati', () => {
    const r = new RisoluzioneAutomatica();
    for (let i = 0; i < 20; i++) r.aggiungi(900);
    expect(r.valore).toBe(1.5);
  });

  /** Un iPad finto: la scheda video impiega tanto quanto pesa il disegno, e si vede un fotogramma ogni 16,7 ms o ogni 33. */
  const ipad = (r: RisoluzioneAutomatica, secondi: number, lentezza: number) => {
    const passi: number[] = [];
    for (let t = 0; t < secondi * 1000; ) {
      const gpu = lentezza * (4 + 4.2 * r.valore ** 2) * (0.7 + 0.3 * r.abbondanza);
      const ms = r.mezzi || gpu > 16 ? 33.3 : 16.7;
      const nuova = r.aggiungi(ms, gpu);
      if (nuova !== null) passi.push(nuova);
      t += ms;
    }
    return passi;
  };
  it('il calore la fa scendere un gradino alla volta, e quando si raffredda torna com\'era', () => {
    const r = new RisoluzioneAutomatica();
    ipad(r, 60, 1);
    const prima = r.valore;
    expect(prima).toBeGreaterThanOrEqual(1.5);
    const giu = ipad(r, 120, 1.6);
    expect(r.valore).toBeLessThan(prima);
    [prima, ...giu].reduce((a, b) => (expect(Math.abs(a - b)).toBeLessThanOrEqual(0.125), b));
    expect(r.mezzi).toBe(false);
    const su = ipad(r, 900, 1);
    [...su].reduce((a, b) => (expect(Math.abs(a - b)).toBeLessThanOrEqual(0.125), b));
    expect(r.valore).toBeGreaterThanOrEqual(1.5);
    expect(r.abbondanza).toBeCloseTo(1, 2);
  });
  it('al limite non va su e giù in continuazione', () => {
    const r = new RisoluzioneAutomatica();
    // regge 1,25 ma non di più
    const passi = ipad(r, 1800, 1.45);
    expect(passi.length).toBeLessThan(24);
  });
  it('se non regge nemmeno al minimo dirada piano l\'erba, poi passa a 30 costanti e ogni tanto riprova', () => {
    const r = new RisoluzioneAutomatica();
    let prima = r.abbondanza;
    let mezzi = 0;
    for (let i = 0; i < 6000; i++) {
      r.aggiungi(33.3, 25);
      expect(Math.abs(r.abbondanza - prima)).toBeLessThan(0.01);
      prima = r.abbondanza;
      if (r.mezzi) mezzi++;
    }
    expect(r.valore).toBe(1);
    expect(r.abbondanza).toBeCloseTo(0.5, 1);
    expect(mezzi).toBeGreaterThan(3000);
  });
  it('dopo un\'interruzione della scheda video riparte più leggera', () => {
    const r = new RisoluzioneAutomatica(2);
    expect(r.ricomincia()).toBeCloseTo(1.375);
    expect(passa(r, 30, 16.7, 6)).toBeCloseTo(1.375);
    expect(passa(r, 120, 16.7, 6)).toBeGreaterThan(1.5);
  });
});
