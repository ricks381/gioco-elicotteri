import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { allinea, Corsa, fase, Impianti, piegaPala, TEMPI } from '../src/vehicles/impianti';

const DT = 1 / 120;
const GRADI = 180 / Math.PI;

describe('portellone e ripiegamento', () => {
  it('ci mettono il tempo previsto e partono e si fermano dolcemente', () => {
    const c = new Corsa(20);
    c.meta = 1;
    const posti: number[] = [];
    let passi = 0;
    while (!c.ferma && passi < 10_000) {
      c.passo(DT);
      posti.push(c.posto);
      passi++;
    }
    expect(passi * DT).toBeCloseTo(20, 1);
    const scatti = posti.slice(1).map((p, i) => p - posti[i]!);
    expect(Math.min(...scatti)).toBeGreaterThan(-1e-9);
    // mai lineare: a metà corsa va molto più svelto che all'inizio e alla fine
    expect(scatti[Math.floor(scatti.length / 2)]!).toBeGreaterThan(20 * scatti[30]!);
    expect(scatti[Math.floor(scatti.length / 2)]!).toBeGreaterThan(20 * scatti.at(-30)!);
  });

  it('si può cambiare idea a metà senza scatti', () => {
    const c = new Corsa(2);
    c.meta = 1;
    for (let i = 0; i < 120; i++) c.passo(DT);
    const prima = c.posto;
    c.meta = 0;
    c.passo(DT);
    expect(Math.abs(c.posto - prima)).toBeLessThan(0.02);
  });

  it('non si vola finché pale e coda non sono di nuovo al loro posto', () => {
    const i = new Impianti();
    expect(i.prontoAlVolo).toBe(true);
    i.pieghe.meta = 1;
    expect(i.prontoAlVolo).toBe(false);
    for (let k = 0; k < 25 / DT; k++) i.passo(DT);
    expect(i.pieghe.t).toBe(1);
    i.pieghe.meta = 0;
    expect(i.prontoAlVolo).toBe(false);
    for (let k = 0; k < 25 / DT; k++) i.passo(DT);
    expect(i.prontoAlVolo).toBe(true);
  });

  it('il rotore si allinea per la strada più breve, con le pale a 45° dal muso', () => {
    for (let a = -400; a < 400; a += 7) {
      const giro = allinea(a / GRADI, 4) * GRADI;
      expect(Math.abs(giro)).toBeLessThanOrEqual(45.001);
      const resto = (((a + giro - 45) % 90) + 90) % 90;
      expect(Math.min(resto, 90 - resto)).toBeLessThan(1e-6);
    }
  });

  it('tutte le pale finiscono verso la coda e quelle davanti più in alto', () => {
    for (const a of [45, 135, -45, -135]) {
      const inizio = piegaPala(a / GRADI, 0);
      expect(Object.values(inizio).every((v) => Math.abs(v) < 1e-9)).toBe(true);
      const { gira } = piegaPala(a / GRADI, 1);
      // girare in senso antiorario fa diminuire l'angolo contato verso destra
      const fine = Math.abs(((a - gira * GRADI + 540) % 360) - 180);
      expect(fine).toBeGreaterThan(170);
    }
    expect(piegaPala(45 / GRADI, 1).alza).toBeGreaterThan(piegaPala(135 / GRADI, 1).alza);
  });

  it('segue l\'ordine giusto: rotore, pale dietro, pale davanti, coda', () => {
    expect(TEMPI.rotore[1]).toBeLessThanOrEqual(TEMPI.paleDietro[0]);
    expect(TEMPI.paleDietro[0]).toBeLessThan(TEMPI.paleDavanti[0]);
    expect(TEMPI.paleDavanti[0]).toBeLessThan(TEMPI.coda[0]);
    expect(TEMPI.semiali[1]).toBeLessThanOrEqual(TEMPI.coda[0]);
    expect(fase('coda', 1)).toBe(1);
    expect(CONFIG.impianti.ripiega).toBe(20);
  });
});
