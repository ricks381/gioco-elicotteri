import RAPIER from '@dimforge/rapier3d-compat';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Vector3 } from 'three/webgpu';
import { CONFIG } from '../src/config';
import { CARICHI } from '../src/loads/dati';
import { Carico } from '../src/physics/carico';
import type { PosaCorda } from '../src/physics/corda';
import { Filo } from '../src/physics/filo';
import { MondoFisico } from '../src/physics/mondo';
import { terrenoDiProva } from './terrenoDiProva';

const DT = 1 / CONFIG.fisica.passiAlSecondo;
let mondo: MondoFisico;
beforeAll(async () => {
  mondo = await MondoFisico.crea(terrenoDiProva());
  mondo.passo();
});
afterAll(() => mondo.libera());

const aria = (vento = 0, tensione = 0, soffio = 0) => ({ vento: new Vector3(vento, 0, 0), soffio, tensione, tempo: 0 });
const posa = (a: [number, number, number], b: [number, number, number], lunghezza: number): PosaCorda => ({ alto: new Vector3(...a), basso: new Vector3(...b), lunghezza });

function lunga(f: Filo): number {
  let t = 0;
  for (let i = 3; i < f.adesso.length; i += 3) t += Math.hypot(f.adesso[i]! - f.adesso[i - 3]!, f.adesso[i + 1]! - f.adesso[i - 2]!, f.adesso[i + 2]! - f.adesso[i - 1]!);
  return t;
}
/** Quanto si muove il nodo più svelto in un passo, in m/s. */
const mossa = (f: Filo) => Math.max(...Array.from(f.adesso, (x, i) => Math.abs(x - f.prima[i]!))) / DT;

function vivi(f: Filo, secondi: number, p: (t: number) => PosaCorda, a: ReturnType<typeof aria>, legacci: { p: Vector3; lunga: number }[] | null = null, ogni?: () => void): void {
  let prima = p(0);
  for (let i = 1; i <= secondi / DT; i++) {
    const ora = p(i * DT);
    a.tempo += DT;
    f.passo(DT, prima, ora, a, legacci);
    prima = ora;
    ogni?.();
  }
}

describe('come si vede la corda', () => {
  it('lenta: si piega tra i due capi, senza allungarsi', () => {
    const f = new Filo(mondo, 0.022);
    const p = posa([0, 40, 0], [6, 38, 0], 12);
    f.stendi(p);
    vivi(f, 6, () => p, aria());
    let basso = Infinity;
    for (let i = 1; i < f.adesso.length; i += 3) basso = Math.min(basso, f.adesso[i]!);
    expect(basso).toBeLessThan(36);
    expect(lunga(f)).toBeGreaterThan(11.6);
    expect(lunga(f)).toBeLessThan(12.3);
  });

  it('in volo veloce il gancio vuoto la incurva e la fa sventolare, un carico pesante la tiene dritta', () => {
    const vola = (tiro: number) => {
      const f = new Filo(mondo, 0.022);
      const v = 28;
      const posa = (t: number): PosaCorda => ({ alto: new Vector3(0, 60, -v * t), basso: new Vector3(0, 42, -v * t), lunghezza: 18 });
      f.stendi(posa(0));
      let [minima, massima] = [Infinity, -Infinity];
      for (let i = 1; i <= 600; i++) {
        f.passo(DT, posa((i - 1) * DT), posa(i * DT), { ...aria(0, tiro), tempo: i * DT }, null);
        if (i < 360) continue;
        // quanto il centro resta indietro rispetto alla retta tra i due capi
        const dietro = f.adesso[Math.floor(f.n / 2) * 3 + 2]! + v * i * DT;
        minima = Math.min(minima, dietro);
        massima = Math.max(massima, dietro);
      }
      return { media: (minima + massima) / 2, sventola: massima - minima };
    };
    const vuoto = vola(400);
    const pieno = vola(100_000);
    expect(vuoto.media).toBeGreaterThan(0.5);
    expect(vuoto.sventola).toBeGreaterThan(0.06);
    expect(vuoto.sventola).toBeLessThan(0.8);
    expect(Math.abs(pieno.media)).toBeLessThan(0.06);
  });

  it('tesa: dritta a meno di qualche centimetro, e vibra', () => {
    const f = new Filo(mondo, 0.022);
    const p = posa([0, 40, 0], [0, 19.8, 0], 20);
    f.stendi(p);
    let massimo = 0;
    vivi(f, 6, () => p, aria(8, 98_000), null, () => (massimo = Math.max(massimo, ...Array.from({ length: 32 }, (_, i) => Math.hypot(f.adesso[i * 3]!, f.adesso[i * 3 + 2]!)))));
    expect(massimo).toBeGreaterThan(0.004);
    expect(massimo).toBeLessThan(0.12);
  });

  it('posata a terra: non attraversa il terreno e, da ferma, non trema', () => {
    const f = new Filo(mondo, 0.022);
    const suolo = mondo.rilievo.altezza(200, 0);
    const p = posa([200, suolo + 3, 0], [203, suolo + 0.14, 0], 14);
    f.stendi(p);
    const a = aria();
    vivi(f, 12, () => p, a);
    let mosso = 0;
    vivi(f, 2, () => p, a, null, () => (mosso = Math.max(mosso, mossa(f))));
    expect(mosso).toBeLessThan(0.02);
    for (let i = 0; i < 32; i++) expect(f.adesso[i * 3 + 1]! - mondo.rilievo.altezza(f.adesso[i * 3]!, f.adesso[i * 3 + 2]!)).toBeGreaterThan(-0.005);
  });

  it('ristesa altrove dimentica le superfici toccate prima, e non esplode', () => {
    const f = new Filo(mondo, 0.022);
    // sotto una lastra: la superficie più vicina è sopra la corda, e la spinge in giù
    const lastra = mondo.rapier.createCollider(RAPIER.ColliderDesc.cuboid(6, 0.1, 6).setTranslation(-300, 60, 0));
    mondo.aggiorna();
    const sotto = posa([-300, 59.8, 0], [-299, 59.5, 0], 3);
    f.stendi(sotto);
    vivi(f, 1, () => sotto, aria());
    mondo.rapier.removeCollider(lastra, false);
    mondo.aggiorna();
    const nuova = posa([400, 200, 0], [400, 199.98, 0], 0.03);
    f.stendi(nuova);
    let lontano = 0;
    vivi(f, 1, () => nuova, aria(8), null, () => { for (let i = 0; i < f.n; i++) lontano = Math.max(lontano, Math.hypot(f.adesso[i * 3]! - 400, f.adesso[i * 3 + 1]! - 200)); });
    expect(lontano).toBeLessThan(0.3);
  });

  it('con le cinghie lente il gancio si posa sul tetto del carico, senza attraversarlo', () => {
    const k = new Carico(mondo, 'container', CARICHI.container);
    k.metti({ x: 300, z: 0 });
    for (let i = 0; i < 120; i++) mondo.passo();
    const suolo = k.corpo.translation().y;
    const f = new Filo(mondo, 0.022);
    const p = posa([300, suolo + 9, 0], [300, suolo + 6.4, 0], 12);
    f.stendi(p);
    const legacci = CARICHI.container.punti.map((q) => ({ p: new Vector3(q[0] + 300, q[1] + suolo, q[2]), lunga: Math.hypot(q[0], q[1] - 6.4, q[2]) }));
    vivi(f, 8, () => p, aria(), legacci);
    const y = f.adesso[31 * 3 + 1]! - suolo;
    expect(y).toBeGreaterThan(2.6);
    expect(y).toBeLessThan(3.1);
    for (let i = 0; i < 32; i++) {
      const [x, h, z] = [f.adesso[i * 3]! - 300, f.adesso[i * 3 + 1]! - suolo, f.adesso[i * 3 + 2]!];
      expect(Math.abs(x) < 1.18 && Math.abs(z) < 2.98 && h < 2.55, `nodo ${i} dentro il container`).toBe(false);
    }
    k.libera();
  });

  it('da lenta a tesa e ritorno non scatta', () => {
    const f = new Filo(mondo, 0.022);
    const quota = (t: number) => 34 + 6.3 * Math.min(1, t / 6) - 3 * Math.max(0, Math.min(1, (t - 9) / 3));
    f.stendi(posa([0, quota(0), 0], [0, 20, 0], 20));
    const a = aria(4);
    let massimo = 0;
    vivi(f, 13, (t) => ((a.tensione = quota(t) > 40 ? 60_000 : 0), posa([0, quota(t), 0], [0, 20, 0], 20)), a, null, () => (massimo = Math.max(massimo, mossa(f))));
    // lo strappo che la raddrizza è svelto, ma in un fotogramma non fa salti da un posto all'altro
    expect(massimo / 60).toBeLessThan(0.3);
    expect(Number.isFinite(lunga(f))).toBe(true);
  });
});
