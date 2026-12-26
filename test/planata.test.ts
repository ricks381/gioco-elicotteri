import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { CARICHI, type IdCarico } from '../src/loads/dati';
import { Carico } from '../src/physics/carico';
import type { Comandi } from '../src/physics/controllo';
import { Corda } from '../src/physics/corda';
import { MondoFisico } from '../src/physics/mondo';
import { Volo, type Evento } from '../src/physics/volo';
import type { IdElicottero } from '../src/vehicles/dati';
import { Rilievo } from '../src/world/rilievo';

const DT = 1 / CONFIG.fisica.passiAlSecondo;
let mondo: MondoFisico;
beforeAll(async () => {
  mondo = await MondoFisico.crea(new Rilievo(4096, 64, new Float32Array(65 * 65)));
});
afterAll(() => mondo.libera());
const pulisci: (() => void)[] = [];
afterEach(() => pulisci.splice(0).forEach((f) => f()));

interface Prova {
  mani?: Partial<Comandi>;
  vento?: number;
  appeso?: IdCarico;
  /** Chiamata a ogni passo dopo lo spegnimento. */
  ogni?: (t: number, v: Volo) => void;
}

/** Vola in Assistita alla quota e alla velocità date, poi i motori si spengono. */
function spegni(id: IdElicottero, altezza: number, avanti: number, { mani = {}, vento = 0, appeso, ogni }: Prova = {}) {
  const v = new Volo(mondo, id, 5);
  pulisci.push(() => v.libera());
  v.riparti({ x: 0, z: Math.min(600, avanti * 14), altezza: appeso ? 12 + 6 : altezza });
  v.vento.velocita = vento;
  const c = appeso ? new Corda(mondo, v, 'gancio') : null;
  const k = appeso ? new Carico(mondo, appeso, CARICHI[appeso]) : null;
  if (c && k) {
    pulisci.unshift(() => c.libera(), () => k.libera());
    const p = v.adesso.posizione;
    c.cala(12);
    k.metti({ x: p.x, z: p.z });
    mondo.passo();
    k.metti({ x: p.x, z: p.z });
  }
  const eventi: Evento[] = [];
  const passo = () => {
    c?.passo(DT);
    k?.passo(DT);
    v.passo(DT);
    mondo.passo();
    v.dopo(DT);
    k?.dopo(DT);
    c?.dopo(DT);
    eventi.push(...v.eventi.splice(0));
  };
  if (c && k) {
    for (let t = 0; t < 6; t += DT) passo();
    c.attacca(k);
    for (let t = 0; t < 2; t += DT) passo();
    v.comandi.su = 0.7;
    for (let t = 0; t < 60 && v.letture.altezza < altezza; t += DT) passo();
    v.comandi.su = 0;
  }
  v.comandi.avanti = avanti;
  for (let t = 0; t < 14; t += DT) passo();
  if (c && c.carico !== k) throw new Error(`${appeso} non è appeso`);
  eventi.length = 0;
  const l = v.letture;
  const m = { suolo: l.suolo, giriMinimi: 1, scende: 0, tempo: 0, girato: 0, salute: 1 };
  const prua = l.prua;
  v.motore.spegni();
  Object.assign(v.comandi, { avanti: 0 }, mani);
  const traccia: string[] = [];
  for (let t = 0; t < 90 && !v.distrutto && !(l.appoggio > 0.9 && l.suolo < 0.3); t += DT) {
    ogni?.(t, v);
    if (v.lasciaCarico) {
      k!.striscia();
      c!.sgancia();
    }
    passo();
    m.tempo = t;
    if (l.altezza > 12) m.giriMinimi = Math.min(m.giriMinimi, v.giri);
    if (l.altezza > 40) m.girato = Math.abs(Math.atan2(Math.sin(l.prua - prua), Math.cos(l.prua - prua)));
    m.scende = Math.max(m.scende, -l.verticale);
    if (Math.floor(t * 2) !== Math.floor((t - DT) * 2)) traccia.push(`${t.toFixed(1)} h${l.altezza.toFixed(0)} vy${l.verticale.toFixed(1)} v${l.suolo.toFixed(0)} g${v.giri.toFixed(2)}`);
  }
  if (k) m.salute = k.salute;
  const colpi = eventi.flatMap((e) => (e.tipo === 'atterraggio' ? [e.velocita] : []));
  const detto = `${id} da ${altezza} m a ${m.suolo.toFixed(0)} m/s${appeso ? ` con ${appeso}` : ''}: ${v.distrutto ? 'DISTRUTTO ' : ''}tocca a ${colpi.map((x) => x.toFixed(1)).join(', ')} m/s dopo ${m.tempo.toFixed(0)} s, scende al massimo a ${m.scende.toFixed(0)}, giri ${m.giriMinimi.toFixed(2)}, carico ${m.salute.toFixed(2)}`;
  if (process.env.MISURA) process.stderr.write(`${detto}\n${process.env.MISURA === '2' ? `   ${traccia.join(' | ')}\n` : ''}`);
  return { v, detto, colpo: Math.max(0, ...colpi), ...m };
}

describe.each(['seahawk', 'ch47'] as IdElicottero[])('%s: motori spenti in volo, in Assistita', (id) => {
  it.each([[8, 0], [15, 0], [30, 0], [60, 0], [120, 0], [15, 0.3], [40, 0.5], [60, 0.8], [150, 0.5], [300, 1], [500, 0]])('da %i metri, leva avanti %f, senza toccare niente: plana e si posa', (altezza, avanti) => {
    const r = spegni(id, altezza, avanti);
    expect(r.v.distrutto, r.detto).toBe(false);
    // non è una caduta: tocca piano, il rotore resta a regime e la discesa ha un limite
    expect(r.colpo, r.detto).toBeLessThan(CONFIG.volo.atterraggio.duro);
    expect(r.giriMinimi, r.detto).toBeGreaterThan(0.9);
    expect(r.scende, r.detto).toBeLessThan(CONFIG.volo.planata.scendeMassimo + 1);
  });

  it('chi pilota sceglie dove andare: la planata vira, e nessun comando la fa precipitare', () => {
    const vira = spegni(id, 300, 0.5, { mani: { destra: 0.6 } });
    expect(vira.girato, vira.detto).toBeGreaterThan(0.5);
    for (const mani of [{ su: 1 }, { su: -1 }, { avanti: 1 }, { avanti: -1 }, { gira: 1 }, { destra: -1 }, { hovering: true }] as Partial<Comandi>[]) {
      const r = spegni(id, 150, 0.5, { mani });
      expect(r.v.distrutto, `${JSON.stringify(mani)} ${r.detto}`).toBe(false);
      expect(r.colpo, `${JSON.stringify(mani)} ${r.detto}`).toBeLessThan(CONFIG.volo.atterraggio.danni - 1);
    }
  });

  it.each((id === 'seahawk' ? ['cassa', 'container', 'auto'] : ['container', 'containerPieno', 'camion']) as IdCarico[])('con %s appeso: tocca prima lui, striscia sulla base e arriva intero', (appeso) => {
    const r = spegni(id, 120, 0.3, { appeso });
    expect(r.v.distrutto, r.detto).toBe(false);
    expect(r.salute, r.detto).toBeGreaterThan(0.8);
  });

  it('anche col vento forte e con un carico appeso', () => {
    for (const vento of [8, 16]) {
      const r = spegni(id, 120, 0.4, { vento });
      expect(r.v.distrutto, `vento ${vento} ${r.detto}`).toBe(false);
    }
    for (const appeso of (id === 'seahawk' ? ['cassa', 'container'] : ['container', 'containerPieno']) as IdCarico[]) {
      const r = spegni(id, 120, 0.3, { appeso });
      expect(r.v.distrutto, r.detto).toBe(false);
    }
  });

  it('se i motori ripartono in aria riprende la quota', () => {
    const r = spegni(id, 300, 0.3, { ogni: (t, v) => t > 4 && v.motore.stato === 'spegnimento' && v.motore.accendi() });
    expect(r.v.motore.stato, r.detto).toBe('acceso');
    expect(r.v.letture.altezza, r.detto).toBeGreaterThan(80);
    expect(Math.abs(r.v.letture.verticale), r.detto).toBeLessThan(0.5);
  });
});

describe('il carico lasciato in corsa', () => {
  const lancia = (avanti: number, giu: number, aiuto: boolean) => {
    const k = new Carico(mondo, 'containerPieno', CARICHI.containerPieno);
    pulisci.push(() => k.libera());
    k.metti({ x: 5, z: 250 }, 0.3);
    k.corpo.setLinvel({ x: 0, y: -giu, z: -avanti }, true);
    if (aiuto) k.striscia();
    for (let t = 0; t < 9; t += DT) {
      k.passo(DT);
      mondo.passo();
      k.dopo(DT);
    }
    const { rotazione, posizione } = k.adesso;
    return { salute: k.salute, dritto: 1 - 2 * (rotazione.x ** 2 + rotazione.z ** 2), corsa: 250 - posizione.z, corre: Math.hypot(k.corpo.linvel().x, k.corpo.linvel().z) };
  };

  it('striscia dritto fino a fermarsi, anche attraversando le giunture del terreno', () => {
    const r = lancia(25, 1.5, true);
    expect(r.salute).toBeGreaterThan(0.9);
    expect(r.dritto).toBeGreaterThan(0.99);
    expect(r.corsa).toBeGreaterThan(30);
    expect(r.corre).toBeLessThan(0.1);
  });

  it('se invece cade forte si rovina come sempre', () => {
    expect(lancia(25, 9, true).salute).toBeLessThan(0.5);
  });
});
