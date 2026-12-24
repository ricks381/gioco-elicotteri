import { describe, expect, it } from 'vitest';
import { ecoTerreno, GiriTurbina, schiocco, vicinanza } from '../src/audio/ascolto';
import { SUONI } from '../src/audio/ricette';
import { CONFIG } from '../src/config';
import { terrenoVicino } from '../src/physics/terreno';
import { Turbina } from '../src/physics/turbina';
import { Centralino, type Situazione, verso } from '../src/ui/radio';
import { bande, daIPad, media, picco, ritmo, scatti, volume } from './suoni/analisi';
import { FS, registra, SCENE } from './suoni/scene';

/** Registra una scena e la misura. I primi 0,3 secondi servono ai filtri per assestarsi. */
function ascolta(nome: string, cambia: Partial<(typeof SCENE)[string]> = {}, fs = FS) {
  const r = registra({ ...SCENE[nome]!, ...cambia }, fs);
  const da = Math.round(fs * 0.3);
  const [s, d] = [r.sinistra.subarray(da), r.destra.subarray(da)];
  return { s, d, ...r, volume: volume([s, d], fs), alto: Math.max(picco(r.sinistra), picco(r.destra)) };
}
const corto = { secondi: 4 };

describe('colpi delle pale', () => {
  it.each([['seahawk-solo-pale', 17.2], ['chinook-solo-pale', 11.25]] as const)('%s: %f al secondo, netti, anche dagli altoparlanti dell’iPad', (nome, colpi) => {
    const { s } = ascolta(nome, corto);
    for (const x of [s, daIPad(s, FS)]) {
      const r = ritmo(x, FS);
      expect(r.colpi).toBeGreaterThan(colpi * 0.97);
      expect(r.colpi).toBeLessThan(colpi * 1.03);
      expect(r.batte).toBeGreaterThan(0.8);
    }
    const [bassissimi, colpiBassi] = bande(s, FS);
    expect(colpiBassi).toBeGreaterThan(bassissimi! * 4);
  });
  it('i due rotori del Chinook insieme battono 22,5 volte al secondo, sfalsati', () => expect(ritmo(ascolta('chinook-fermo', corto).s, FS).colpi).toBeCloseTo(22.5, 0));
  it('a metà giri il ritmo è la metà', () => {
    const valori = { ...SCENE['seahawk-solo-pale']!.valori, giri: 0.6 };
    expect(ritmo(ascolta('seahawk-solo-pale', { ...corto, valori }).s, FS).colpi).toBeCloseTo(10.3, 0);
  });
  it('funziona anche a 44.100 campioni al secondo, come con certe cuffie', () => expect(ritmo(ascolta('seahawk-solo-pale', corto, 44_100).s, 44_100).colpi).toBeCloseTo(17.2, 0));
});

describe('spazio', () => {
  it('più è lontano più è piano, e restano solo i colpi bassi', () => {
    const [qui, medio, lontano] = ['seahawk-fermo', 'seahawk-500m', 'seahawk-1500m'].map((n) => ascolta(n, corto));
    expect(qui!.volume - medio!.volume).toBeGreaterThan(12);
    expect(medio!.volume).toBeGreaterThan(lontano!.volume);
    const quanti = bande(lontano!.s, FS);
    expect(quanti[0]! + quanti[1]!).toBeGreaterThan(0.85);
  });
  it('in cabina è ovattato, con la porta aperta torna il rumore', () => {
    for (const chi of ['seahawk', 'chinook']) {
      const chiusa = ascolta(`${chi}-cabina`, corto);
      const aperta = ascolta(`${chi}-cabina-aperta`, corto);
      const alti = (x: Float32Array) => { const b = bande(x, FS); return b[2]! + b[3]! + b[4]!; };
      expect(aperta.volume - chiusa.volume).toBeGreaterThan(3);
      expect(alti(aperta.s)).toBeGreaterThan(alti(chiusa.s) * 1.8);
    }
  });
  it('da che lato arriva', () => {
    const valori = { ...SCENE['seahawk-fermo']!.valori, latoA: 1, latoB: 1, latoM: 1 };
    const r = ascolta('seahawk-fermo', { ...corto, valori });
    expect(media(r.d)).toBeGreaterThan(media(r.s) * 1.5);
  });
  it('l’eco del terreno arriva prima quando si è bassi e lontani', () => {
    expect(ecoTerreno(10, 30, 2)).toBeGreaterThan(ecoTerreno(300, 30, 2));
    expect(ecoTerreno(0, 10, 2)).toBeCloseTo((4 / 343) * 1000, 1);
    expect(vicinanza(26, 26)).toBeCloseTo(0.5);
  });
});

describe('qualità', () => {
  it('nemmeno tutto insieme al massimo supera il tetto o si spezza', () => {
    const r = ascolta('tutto', { secondi: 9 });
    expect(r.alto).toBeLessThanOrEqual(CONFIG.suoni.tetto + 1e-3);
    expect(scatti(r.s)).toBe(0);
  });
  it('in volo normale il limitatore non lavora, e il volume non stanca', () => {
    for (const n of ['seahawk-fermo', 'chinook-fermo', 'seahawk-veloce', 'chinook-veloce']) {
      const r = ascolta(n, corto);
      expect(r.frena, n).toBeGreaterThan(0.95);
      expect(r.volume, n).toBeGreaterThan(-19);
      expect(r.volume, n).toBeLessThan(-12);
      expect(scatti(r.s), n).toBe(0);
      // il fruscio acuto è ciò che affatica l'orecchio
      expect(bande(r.s, FS)[4]!, n).toBeLessThan(0.05);
    }
  });
  it('accensione e spegnimento senza scatti', () => {
    for (const n of ['seahawk-accensione', 'chinook-accensione']) expect(scatti(ascolta(n, { secondi: 34 }).s), n).toBe(0);
  });
  it('ogni suono breve si sente dall’iPad e non distorce', () => {
    for (const n of SUONI) {
      const r = ascolta(`colpo-${n}`, { secondi: 1.6, colpi: [[0.4, n, 1]] });
      expect(r.alto, n).toBeGreaterThan(0.02);
      expect(r.alto, n).toBeLessThanOrEqual(CONFIG.suoni.tetto + 1e-3);
      expect(picco(daIPad(r.s, FS)), n).toBeGreaterThan(0.015);
    }
  });
  it('senza nulla attorno c’è silenzio, e a volume zero anche', () => {
    expect(ascolta('corda', { secondi: 1, valori: {} }).alto).toBeLessThan(1e-4);
    expect(ascolta('chinook-fermo', { secondi: 1, volumi: { generale: 0 } }).alto).toBeLessThan(1e-4);
  });
  it('passando da un elicottero all’altro non c’è uno scatto', () => {
    const valori = SCENE['seahawk-fermo']!.valori;
    expect(scatti(ascolta('seahawk-fermo', { secondi: 3, valori, nel: (t) => ({ tipo: t > 1.5 ? 1 : 0 }) }).s)).toBe(0);
  });
});

describe('dal volo ai suoni', () => {
  it('lo schiocco nasce in discesa e in virata, non in crociera né da fermi', () => {
    expect(schiocco(0, 3, 1)).toBe(0);
    expect(schiocco(45, 0, 1)).toBe(0);
    expect(schiocco(30, 3.5, 1)).toBeGreaterThan(0.9);
    expect(schiocco(40, 0, 1.45)).toBeGreaterThan(0.8);
  });
  it('all’accensione la turbina parte prima delle pale; allo spegnimento cala prima lei', () => {
    const [m, g] = [new Turbina(1, 6), new GiriTurbina()];
    m.durataAvvio = CONFIG.volo.avvioCompleto;
    m.accendi();
    const fai = (s: number) => { for (let i = 0; i < s * 60; i++) (m.passo(1 / 60, 0.02, true), g.passo(1 / 60, m.stato, m.durataAvvio, 0.2)); };
    fai(3);
    expect(g.starter).toBe(1);
    expect(g.giri).toBeGreaterThan(m.giri * 3);
    fai(40);
    expect(g.starter).toBeLessThan(0.01);
    expect(g.giri).toBeGreaterThan(0.85);
    m.spegni();
    fai(6);
    expect(g.giri).toBeLessThan(m.giri);
  });
});

describe('terreno vicino', () => {
  const piano = () => 0;
  const volo = { x: 0, z: 0, quota: 60, altezza: 60, vx: 0, vy: 0, vz: 0 };
  it('tace in volo normale, anche basso e veloce sul piano, e in atterraggio', () => {
    expect(terrenoVicino(volo, piano)).toBeNull();
    expect(terrenoVicino({ ...volo, quota: 8, altezza: 8, vx: 50 }, piano)).toBeNull();
    expect(terrenoVicino({ ...volo, quota: 5, altezza: 5, vy: -1.5 }, piano)).toBeNull();
    expect(terrenoVicino({ ...volo, quota: 25, altezza: 25, vy: -3, vx: 10 }, piano)).toBeNull();
  });
  it('avvisa se si scende troppo in fretta', () => expect(terrenoVicino({ ...volo, quota: 15, altezza: 15, vy: -8 }, piano)).toBe('giu'));
  it('avvisa se davanti c’è un monte, ma non se lo si scavalca', () => {
    const monte = (x: number) => Math.max(0, x - 80) * 0.8;
    expect(terrenoVicino({ ...volo, vx: 45 }, monte)).toBe('davanti');
    expect(terrenoVicino({ ...volo, quota: 260, altezza: 260, vx: 45 }, monte)).toBeNull();
    expect(terrenoVicino({ ...volo, vx: -45 }, monte)).toBeNull();
  });
});

describe('radio', () => {
  const terra: Situazione = { nome: 'Seahawk', base: 0, faro: 4500, posato: true, avvio: false, distrutto: false, carburante: 0.8, meteo: 'sereno', ventoDa: 268, vento: 5 };
  const parla = (c: Centralino, s: Partial<Situazione>, secondi = 20) => {
    const dette: string[] = [];
    for (let t = 0; t < secondi; t += 0.1) {
      const f = c.passo(0.1, { ...terra, ...s });
      if (f) dette.push(`${f.chi}: ${f.testo}`);
    }
    return dette;
  };
  it('un volo intero: avvio, decollo, faro, ritorno; ogni frase una volta sola', () => {
    const c = new Centralino();
    expect(parla(c, {})).toEqual([]);
    expect(parla(c, { avvio: true })).toEqual(['Torre: Seahawk, avviamento approvato, vento da ovest, 10 nodi']);
    expect(parla(c, { posato: false })).toEqual(['Torre: Decollo approvato. Buon volo']);
    expect(parla(c, { posato: false, base: 4000, faro: 700 })).toEqual(['Faro: Qui faro: piazzola libera, ti vedo bene']);
    expect(parla(c, { posato: true, base: 4600, faro: 10 })).toEqual(['Faro: A terra. Benvenuto sull’isolotto']);
    expect(parla(c, { posato: false, base: 900 })).toEqual(['Torre: Ti vediamo. Piazzale libero, vento da ovest, 10 nodi']);
    expect(parla(c, { posato: true })).toEqual(['Torre: Bentornato, sei a terra']);
    expect(parla(c, { posato: true })).toEqual([]);
  });
  it('avvisa quando cambia il tempo', () => {
    const c = new Centralino();
    parla(c, { posato: false });
    expect(parla(c, { posato: false, meteo: 'nebbia' })[0]).toMatch(/nebbia/);
  });
  it('le frasi sono brevi', () => {
    const c = new Centralino();
    const tutte = [parla(c, { avvio: true, ventoDa: 45, vento: 14 }), parla(c, { posato: false, carburante: 0.1 }), ...(['sabbia', 'vento', 'pioggia', 'sereno', 'nuvoloso'] as const).map((meteo) => parla(c, { posato: false, meteo }))].flat();
    expect(tutte.length).toBeGreaterThan(5);
    for (const f of tutte) expect(f.length, f).toBeLessThan(80);
  });
  it('i punti cardinali', () => expect([0, 90, 181, 271, 359, -45].map(verso)).toEqual(['nord', 'est', 'sud', 'ovest', 'nord', 'nord-ovest']));
});
