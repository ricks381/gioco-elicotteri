import { beforeAll, describe, expect, it } from 'vitest';
import { curva, Pilota } from '../src/core/comandi';
import { leggiImpostazioni, PREDEFINITE } from '../src/core/impostazioni';
import { Leva } from '../src/core/leva';
import { RisoluzioneAutomatica } from '../src/core/risoluzione';
import type { Volo } from '../src/physics/volo';

const finto = (modalita: 'assistita' | 'realistica') =>
  ({ controllo: { modalita }, letture: { passo: 0.62 }, comandi: { su: 0, gira: 0, avanti: 0, destra: 0, collettivo: 0.5, hovering: false } }) as unknown as Volo;
const imp = (altro = {}) => ({ ...PREDEFINITE, posti: {}, ...altro });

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

describe('dita, tastiera e gamepad', () => {
  beforeAll(() => {
    if (!globalThis.navigator) Object.defineProperty(globalThis, 'navigator', { value: {} });
  });
  it('la direzione della leva destra resta quella del dito', () => {
    const p = new Pilota(imp());
    const v = finto('assistita');
    Object.assign(p.dita, { destra: 0.3, avanti: 0.6 });
    p.aggiorna(0.016, v);
    expect(v.comandi.avanti / v.comandi.destra).toBeCloseTo(2);
    expect(v.comandi.avanti).toBeGreaterThan(0);
  });
  it('inverte gli assi quando richiesto', () => {
    const p = new Pilota(imp({ invertiAvanti: true, invertiSali: true }));
    const v = finto('assistita');
    Object.assign(p.dita, { avanti: 0.8, su: 0.8 });
    p.aggiorna(0.016, v);
    expect(v.comandi.avanti).toBeLessThan(0);
    expect(v.comandi.su).toBeLessThan(0);
  });
  it('in realistica la leva sinistra è il collettivo e lasciandola non cambia', () => {
    const p = new Pilota(imp());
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
    const p = new Pilota(imp());
    const v = finto('realistica');
    expect(p.hovering(v)).toBe(true);
    expect(p.levaResta(v)).toBe(false);
    p.hovering(v);
    expect(v.comandi.collettivo).toBeCloseTo(0.62);
  });
  it('i tasti muovono i comandi, le interruzioni li azzerano', () => {
    const p = new Pilota(imp());
    const v = finto('assistita');
    expect(p.tasto('KeyW', true)).toBe(true);
    expect(p.tasto('KeyQ', true)).toBe(false);
    for (let i = 0; i < 60; i++) p.aggiorna(1 / 60, v);
    expect(p.fonte).toBe('tastiera');
    expect(v.comandi.su).toBeCloseTo(1);
    p.azzera(v);
    p.aggiorna(1 / 60, v);
    expect(v.comandi.su).toBe(0);
  });
  it('il gamepad comanda le leve e i pulsanti scattano una volta sola', () => {
    const p = new Pilota(imp());
    const v = finto('assistita');
    const azioni: string[] = [];
    p.azione = (a) => azioni.push(a);
    const premi = (si: boolean) => ({ connected: true, axes: [0, -1, 0, -1], buttons: Array.from({ length: 12 }, (_, i) => ({ pressed: si && i === 0 })) });
    let pad = premi(true);
    Object.defineProperty(navigator, 'getGamepads', { value: () => [null, pad], configurable: true });
    p.aggiorna(0.016, v);
    p.aggiorna(0.016, v);
    pad = premi(false);
    p.aggiorna(0.016, v);
    expect(p.fonte).toBe('gamepad');
    expect(azioni).toEqual(['hovering']);
    expect(v.comandi.su).toBeCloseTo(1);
    expect(v.comandi.avanti).toBeCloseTo(1);
    Object.defineProperty(navigator, 'getGamepads', { value: () => [], configurable: true });
  });
});

describe('impostazioni salvate', () => {
  it('si rileggono uguali', () => {
    const i = { ...PREDEFINITE, modalita: 'realistica' as const, sensibilita: 1.3, mancino: true, posti: { sinistra: { x: 0.2, y: 0.7 } } };
    expect(leggiImpostazioni(JSON.stringify(i))).toEqual(i);
  });
  it('dati rovinati non rompono il gioco', () => {
    for (const t of [null, '', '{', '[]', 'null', '7', '{"modalita":"drago","sensibilita":99,"suoni":"si","posti":{"sinistra":{"x":4,"y":0},"destra":null}}']) expect(leggiImpostazioni(t)).toEqual(PREDEFINITE);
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
});
