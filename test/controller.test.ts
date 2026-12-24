import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { PREDEFINITE } from '../src/core/impostazioni';
import type { IdAzione } from '../src/input/azioni';
import { corridoio, curvaCoppia, grilletto, levetta, PartenzaLenta, Rampa } from '../src/input/curve';
import { Ingressi } from '../src/input/ingressi';
import { Pilota } from '../src/input/pilota';
import { leggiScelte, SCELTE_INIZIALI } from '../src/input/scelte';
import { CLASSICO, SIMULATORE, TASTI, type Tasto } from '../src/input/schemi';
import type { Volo } from '../src/physics/volo';

/** Controller finto: si preme e si muove come quello vero. */
class Finto {
  tasti: number[] = Array.from({ length: 17 }, () => 0);
  assi = [0, 0, 0, 0];
  collegato = true;
  constructor(readonly index = 0, public mapping = 'standard', public id = 'Xbox Wireless Controller') {}
  premi(t: Tasto, v = 1): void {
    this.tasti[TASTI.indexOf(t)] = v;
  }
  foto(): unknown {
    return { index: this.index, id: this.id, mapping: this.mapping, connected: this.collegato, axes: [...this.assi], buttons: this.tasti.map((v) => ({ pressed: v > 0.1, value: v })) };
  }
}
let pads: Finto[] = [];
beforeAll(() => {
  if (!globalThis.navigator) Object.defineProperty(globalThis, 'navigator', { value: {} });
  Object.defineProperty(navigator, 'getGamepads', { value: () => pads.map((p) => (p.collegato ? p.foto() : null)), configurable: true });
});
let pad: Finto;
beforeEach(() => (pads = [(pad = new Finto())]));
afterEach(() => (pads = []));

const DT = 1 / 60;
const carattere = { avanti: 69.4, indietro: 11, lato: 14 };
const volo = (modalita: 'assistita' | 'realistica' = 'assistita', hovering = false) => ({ controllo: { modalita }, carattere, letture: { passo: 0.62 }, comandi: { su: 0, gira: 0, avanti: 0, destra: 0, collettivo: 0.5, hovering } }) as unknown as Volo;

function prepara(scelte: Partial<Ingressi['scelte']> = {}) {
  const i = new Ingressi();
  Object.assign(i.scelte, scelte);
  i.cambiate();
  let dove: 'volo' | 'menu' | 'foto' = 'volo';
  i.doveSono = () => dove;
  const azioni: IdAzione[] = [];
  i.scatta = (a) => void azioni.push(a);
  const p = new Pilota({ ...PREDEFINITE, posti: {} }, i);
  const v = volo();
  const passa = (secondi: number, su = v) => {
    for (let n = Math.max(1, Math.round(secondi / DT)); n > 0; n--) {
      i.passo(DT);
      p.aggiorna(DT, su);
    }
  };
  passa(0.05);
  return { i, p, v, passa, azioni, vai: (d: typeof dove) => (dove = d) };
}

describe('sensibilità', () => {
  it('0 esatto nella zona morta, in ogni direzione', () => {
    for (let g = 0; g < 360; g += 15) {
      const c = levetta(Math.cos((g * Math.PI) / 180) * 0.0999, Math.sin((g * Math.PI) / 180) * 0.0999);
      expect(c.x === 0 && c.y === 0).toBe(true);
    }
    expect(grilletto(0.03)).toBe(0);
    expect(corridoio(-0.12)).toBe(0);
  });
  it('1 esatto da 0,97 in poi, anche in diagonale e con levette che vanno oltre', () => {
    expect(levetta(0.97, 0).x).toBeCloseTo(1, 10);
    expect(levetta(1, 0).x).toBe(1);
    for (const m of [0.98, 1, 1.2]) expect(Math.hypot(...Object.values(levetta(m * Math.SQRT1_2, -m * Math.SQRT1_2)))).toBeCloseTo(1, 10);
    expect(grilletto(0.98)).toBe(1);
    expect(curvaCoppia({ x: 0, y: -1 }).y).toBeCloseTo(-1, 10);
  });
  it('nessuno scatto: appena fuori dalla zona morta si parte da zero, e la risposta cresce con continuità', () => {
    let prima = 0;
    for (let m = 0; m <= 1; m += 0.001) {
      const ora = curvaCoppia(levetta(m, 0)).x;
      expect(ora).toBeGreaterThanOrEqual(prima);
      expect(ora - prima).toBeLessThan(0.005);
      prima = ora;
    }
    expect(curvaCoppia(levetta(0.101, 0)).x).toBeLessThan(0.001);
    expect(curvaCoppia(levetta(0.4, 0)).x).toBeLessThan(0.2);
  });
  it('un valore che non è un numero vale come levetta ferma', () => {
    expect(levetta(NaN, 0.5)).toEqual({ x: 0, y: 0 });
    expect(grilletto(NaN)).toBe(0);
  });
  it('LB e RB: cresce in 0,25 s, cala in 0,15 s e torna a 0 esatto', () => {
    const r = new Rampa();
    let t = 0;
    while (r.passo(0.01, 1, 0.25, 0.15) < 1) t += 0.01;
    expect(t).toBeCloseTo(0.24, 1);
    t = 0;
    while (r.passo(0.01, 0, 0.25, 0.15) > 0) t += 0.01;
    expect(t).toBeCloseTo(0.14, 1);
    expect(r.valore).toBe(0);
  });
  it('la corda parte lenta e dopo mezzo secondo accelera', () => {
    const c = new PartenzaLenta();
    expect(c.passo(0.1, -1)).toBeCloseTo(-CONFIG.controller.corda.lenta);
    let v = 0;
    for (let t = 0; t < 1; t += 0.1) v = c.passo(0.1, -1);
    expect(v).toBe(-1);
    expect(c.passo(0.1, 1)).toBeCloseTo(CONFIG.controller.corda.lenta);
    expect(c.passo(0.1, 0)).toBe(0);
  });
});

describe('volo col controller', () => {
  it('Classico: levetta sinistra inclina, grilletti in proporzione, dorsali ruotano', () => {
    const { i, v, passa } = prepara();
    pad.assi = [0, -1, 0, 0];
    pad.premi('RT', 0.6);
    pad.premi('RB');
    passa(0.5);
    expect(i.fonte).toBe('controller');
    expect(v.comandi.avanti).toBeCloseTo(1);
    expect(v.comandi.su).toBeGreaterThan(0.2);
    expect(v.comandi.su).toBeLessThan(0.7);
    expect(v.comandi.gira).toBeCloseTo(1);
    pad.assi = [0.05, 0.06, 0, 0];
    pad.premi('RT', 0.02);
    pad.premi('RB', 0);
    passa(0.3);
    expect([v.comandi.su, v.comandi.gira, v.comandi.avanti, v.comandi.destra].every((x) => x === 0)).toBe(true);
  });
  it('un tocco breve di RB dà solo una piccola correzione', () => {
    const { v, passa } = prepara();
    let gradi = 0;
    pad.premi('RB');
    for (let n = 0; n < 30; n++) {
      if (n === 5) pad.premi('RB', 0);
      passa(DT);
      gradi += v.comandi.gira * CONFIG.volo.seahawk.ruota * DT;
    }
    expect(gradi).toBeGreaterThan(0.1);
    expect(gradi).toBeLessThan(5);
  });
  it('Simulatore: levetta sinistra sale e ruota, destra inclina; spingendo dritto non ruota', () => {
    const { v, passa } = prepara({ schema: 'simulatore' });
    pad.assi = [0.09, -1, 0, -1];
    passa(0.2);
    expect(v.comandi.su).toBeGreaterThan(0.9);
    expect(v.comandi.gira).toBe(0);
    expect(v.comandi.avanti).toBeCloseTo(1);
  });
  it('Simulatore: con LB la levetta destra guarda, i grilletti zoomano, e dopo tornano al volo solo dal centro', () => {
    const { i, v, passa } = prepara({ schema: 'simulatore' });
    pad.premi('LB');
    pad.assi = [0, 0, 1, 0];
    pad.premi('RT');
    passa(0.2);
    expect(v.comandi.destra).toBe(0);
    expect(i.sguardo()).toEqual({ x: 1, y: 0, zoom: 1 });
    expect(i.quanto('recupera')).toBe(0);
    pad.premi('LB', 0);
    passa(0.2);
    expect(v.comandi.destra).toBe(0);
    expect(i.quanto('recupera')).toBe(0);
    pad.assi = [0, 0, 0, 0];
    pad.premi('RT', 0);
    passa(0.1);
    pad.assi = [0, 0, 1, 0];
    pad.premi('RT');
    passa(0.1);
    expect(v.comandi.destra).toBeCloseTo(1);
    expect(i.quanto('recupera')).toBe(1);
  });
  it('comandi fini: tutto al 40%, accesi da L3 o tenendo RB nel Simulatore', () => {
    const { p, v, passa } = prepara();
    p.fini = true;
    pad.assi = [1, 0, 0, 0];
    pad.premi('RT');
    pad.premi('LB');
    passa(0.5);
    expect(v.comandi.destra).toBeCloseTo(0.4);
    expect(v.comandi.su).toBeCloseTo(0.4);
    expect(v.comandi.gira).toBeCloseTo(-0.4);
    const s = prepara({ schema: 'simulatore' });
    pad.tasti.fill(0);
    pad.assi = [0, 0, 0, 0];
    s.passa(0.1);
    pad.assi = [0, 0, 1, 0];
    pad.premi('RB');
    s.passa(0.2);
    expect(s.v.comandi.destra).toBeCloseTo(0.4);
  });
  it('hovering: tutta la corsa della levetta sta dentro la velocità lenta', () => {
    const { passa } = prepara();
    const v = volo('assistita', true);
    pad.assi = [0, -1, 0, 0];
    passa(0.2, v);
    expect(v.comandi.avanti * carattere.avanti).toBeCloseTo(CONFIG.comandi.hoveringMassimo);
    pad.assi = [0, -0.5, 0, 0];
    passa(0.2, v);
    expect(v.comandi.avanti * carattere.avanti).toBeLessThan(1.5);
    expect(v.comandi.avanti).toBeGreaterThan(0);
  });
  it('Realistica: i grilletti muovono la leva del collettivo, che resta dove la si lascia', () => {
    const { passa } = prepara();
    const v = volo('realistica');
    pad.premi('RT');
    passa(0.5, v);
    pad.premi('RT', 0);
    passa(0.1, v);
    const dove = v.comandi.collettivo;
    expect(dove).toBeGreaterThan(0.65);
    passa(2, v);
    expect(v.comandi.collettivo).toBe(dove);
    expect(v.comandi.su).toBe(0);
  });
  it('inversioni, sensibilità e levette scambiate', () => {
    const { v, passa } = prepara({ invertiInclina: true, scambiaLevette: true });
    pad.assi = [0, 0, 0, -1];
    passa(0.1);
    expect(v.comandi.avanti).toBeCloseTo(-1);
  });
  it('zoom: R3 tenuto e levetta su, poi la levetta deve tornare al centro prima di girare la telecamera', () => {
    const { i, passa, azioni } = prepara();
    pad.premi('R3');
    passa(0.1);
    pad.assi = [0, 0, 0.8, -1];
    passa(0.1);
    expect(i.sguardo()).toEqual({ x: 0, y: 0, zoom: 0 });
    passa(0.4);
    expect(i.sguardo().zoom).toBeGreaterThan(0.7);
    expect(i.sguardo().x).toBe(0);
    pad.premi('R3', 0);
    passa(0.1);
    expect(i.sguardo()).toEqual({ x: 0, y: 0, zoom: 0 });
    pad.assi = [0, 0, 0, 0];
    passa(0.05);
    pad.assi = [0, 0, 1, 0];
    passa(0.05);
    expect(i.sguardo().x).toBe(1);
    expect(azioni).not.toContain('telecamera');
  });
});

describe('pressioni brevi e lunghe', () => {
  it('A scatta subito, una volta sola', () => {
    const { azioni, passa } = prepara();
    pad.premi('A');
    passa(DT);
    expect(azioni).toEqual(['gancio']);
    passa(1);
    pad.premi('A', 0);
    passa(0.1);
    expect(azioni).toEqual(['gancio']);
  });
  it('B breve al rilascio, B lungo dopo 0,8 s con il cerchio che si riempie', () => {
    const { i, azioni, passa } = prepara();
    pad.premi('B');
    passa(0.15);
    expect(azioni).toEqual([]);
    expect(i.cerchio).toBeNull();
    pad.premi('B', 0);
    passa(DT);
    expect(azioni).toEqual(['riquadro']);
    pad.premi('B');
    passa(0.5);
    expect(i.cerchio).toMatchObject({ tasto: 'B', azione: 'emergenza' });
    expect(i.cerchio!.quanto).toBeGreaterThan(0.5);
    passa(0.4);
    expect(azioni).toEqual(['riquadro', 'emergenza']);
    expect(i.cerchio).toBeNull();
    pad.premi('B', 0);
    passa(0.1);
    expect(azioni).toEqual(['riquadro', 'emergenza']);
  });
  it('lasciando a metà del cerchio non succede nulla', () => {
    const { azioni, passa } = prepara();
    pad.premi('X');
    passa(0.6);
    pad.premi('X', 0);
    passa(0.2);
    expect(azioni).toEqual([]);
  });
  it('la durata del "tieni premuto" si può allungare', () => {
    const { azioni, passa } = prepara({ tieni: 1.6 });
    pad.premi('B');
    passa(1);
    expect(azioni).toEqual([]);
    passa(0.4);
    expect(azioni).toEqual(['emergenza']);
  });
  it('la ruota resta aperta finché si tiene View', () => {
    const { i, passa } = prepara();
    pad.premi('View');
    passa(0.5);
    expect(i.quanto('ruota')).toBe(1);
    pad.premi('View', 0);
    passa(DT);
    expect(i.quanto('ruota')).toBe(0);
  });
});

describe('niente sorprese', () => {
  it('un tasto già premuto quando il controller compare, o al cambio di schermata, non fa nulla finché non si rilascia', () => {
    pads = [];
    const { i, azioni, passa, vai, v } = prepara();
    pad.premi('A');
    pad.assi = [0, -1, 0, 0];
    pads = [pad];
    passa(0.3);
    expect(i.fonte).toBe('controller');
    expect(azioni).toEqual([]);
    expect(v.comandi.avanti).toBe(0);
    vai('menu');
    pad.premi('A', 0);
    pad.assi = [0, 0, 0, 0];
    passa(0.1);
    pad.premi('A');
    pad.premi('RT');
    passa(0.1);
    expect(azioni).toEqual(['conferma']);
    vai('volo');
    passa(0.3);
    expect(azioni).toEqual(['conferma']);
    expect(v.comandi.su).toBe(0);
    pad.premi('RT', 0);
    passa(0.1);
    pad.premi('RT');
    passa(0.1);
    expect(v.comandi.su).toBeGreaterThan(0.5);
  });
  it('scollegato: comandi a zero, un solo avviso, si torna alle dita', () => {
    const { i, v, passa } = prepara();
    let avvisi = 0;
    i.alloScollegamento = () => avvisi++;
    pad.assi = [0, -1, 0, 0];
    passa(0.2);
    expect(v.comandi.avanti).toBeCloseTo(1);
    pad.collegato = false;
    passa(0.5);
    expect(avvisi).toBe(1);
    expect(i.fonte).toBe('dita');
    expect(v.comandi.avanti).toBe(0);
  });
  it('con due controller vale l’ultimo usato', () => {
    const altro = new Finto(1, 'standard', 'Altro');
    pads = [pad, altro];
    const { i, passa } = prepara();
    pad.premi('L3');
    passa(0.1);
    expect(i.lettore.pad?.indice).toBe(0);
    pad.premi('L3', 0);
    altro.assi = [0, 0, 1, 0];
    passa(0.1);
    expect(i.lettore.pad?.indice).toBe(1);
  });
  it('un controller appoggiato con le levette che tremano non toglie i comandi a chi usa le dita', () => {
    const { i, passa } = prepara();
    for (let n = 0; n < 60; n++) {
      pad.assi = [Math.sin(n) * 0.2, 0.1, 0, Math.cos(n) * 0.15];
      passa(DT);
    }
    expect(i.fonte).toBe('dita');
  });
  it('la funzione che intercetta si prende il tasto intero', () => {
    const { i, azioni, passa } = prepara();
    const presi: string[] = [];
    i.intercetta = (t) => (presi.push(t), true);
    pad.premi('B');
    passa(1);
    i.intercetta = null;
    passa(0.2);
    pad.premi('B', 0);
    passa(0.2);
    expect(presi).toEqual(['B']);
    expect(azioni).toEqual([]);
  });
  it('se il browser vieta la lettura si resta con le dita', () => {
    const vero = navigator.getGamepads;
    Object.defineProperty(navigator, 'getGamepads', { value: () => { throw new Error('vietato'); }, configurable: true });
    const { i } = prepara();
    expect(i.fonte).toBe('dita');
    Object.defineProperty(navigator, 'getGamepads', { value: vero, configurable: true });
  });
  it('un controller con una disposizione sconosciuta chiede la procedura guidata, poi funziona', () => {
    pad.mapping = '';
    const { i, v, passa } = prepara();
    pad.tasti[5] = 1;
    passa(0.1);
    expect(i.lettore.daGuidare).toMatchObject({ id: pad.id });
    pad.tasti[5] = 0;
    i.lettore.impara(pad.id, { A: { tasto: 5 }, LSy: { asse: 3, riposo: 0, pieno: -1 }, RT: { asse: 2, riposo: -1, pieno: 1 } });
    pad.assi = [0, 0, -1, 0];
    passa(0.1);
    expect(i.lettore.daGuidare).toBeNull();
    pad.assi = [0, 0, 1, -1];
    passa(0.1);
    expect(v.comandi.avanti).toBeCloseTo(1);
    expect(v.comandi.su).toBeCloseTo(1);
  });
});

describe('scelte salvate', () => {
  it('si rileggono uguali', () => {
    const s = { ...SCELTE_INIZIALI, schema: 'personale' as const, personale: { base: 'simulatore' as const, tasti: SIMULATORE.tasti }, volo: 0.7, tieni: 1.3, scambiaLevette: true };
    expect(leggiScelte(JSON.stringify(s))).toEqual(s);
  });
  it('dati rovinati tornano ai valori iniziali', () => {
    for (const t of [null, '', '{', '[]', 'null', '{"schema":"drago","volo":9,"mortaLevette":0.9,"tieni":"x"}', '{"schema":"personale","personale":{"base":"classico","tasti":{}}}']) expect(leggiScelte(t)).toEqual(SCELTE_INIZIALI);
    expect(leggiScelte(JSON.stringify({ schema: 'personale', personale: { base: 'classico', tasti: CLASSICO.tasti } })).schema).toBe('personale');
  });
});
