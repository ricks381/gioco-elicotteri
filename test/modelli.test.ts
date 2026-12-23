import { readFileSync } from 'node:fs';
import { NodeIO, type Node as Nodo } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import { ELICOTTERI, type IdElicottero } from '../src/vehicles/dati';
import { rampa } from '../src/vehicles/impianti';

/** Triangoli dell'originale: la copia di gioco non deve averne persi. */
const originali: Record<IdElicottero, number> = { seahawk: 63968, ch47: 15386 };
const LIMITE = 90_000;

describe.each(Object.keys(ELICOTTERI) as IdElicottero[])('modello di gioco %s', (id) => {
  const nodi = new Map<string, Nodo>();
  /** Triangoli del modello completo e delle due versioni leggere. */
  const triangoli = [0, 0, 0];
  let radice: Nodo;
  let materiali: string[] = [];
  beforeAll(async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const doc = await io.readBinary(new Uint8Array(readFileSync(`public/${ELICOTTERI[id].file}`)));
    radice = doc.getRoot().listScenes()[0]!.listChildren()[0]!;
    materiali = doc.getRoot().listMaterials().map((m) => m.getName());
    for (const n of doc.getRoot().listNodes()) {
      nodi.set(n.getName(), n);
      const livello = Number(/_lod(\d)$/.exec(n.getName())?.[1] ?? 0);
      for (const p of n.getMesh()?.listPrimitives() ?? []) triangoli[livello]! += p.getIndices()!.getCount() / 3;
    }
  });

  it('non ha perso triangoli rispetto all\'originale e sta nei limiti', () => {
    expect(triangoli[0]).toBeGreaterThanOrEqual(originali[id]);
    expect(triangoli[0]).toBeLessThanOrEqual(LIMITE);
  });

  it('ha le versioni leggere per quando è lontano', () => {
    expect(triangoli[1]! / triangoli[0]!).toBeLessThan(0.5);
    expect(triangoli[2]! / triangoli[0]!).toBeLessThan(0.15);
    expect(triangoli[2]).toBeGreaterThan(3000);
  });

  it('ha tutti i punti di riferimento e le luci', () => {
    const comuni = ['corpo', 'vetri', 'punto_gancio', 'cam_pilota', 'cam_gancio', 'luce_rossa', 'luce_verde', 'luce_bianca', 'luce_anticoll_1', 'luce_anticoll_2', 'faro', 'luce_faro', 'testa_1', 'testa_2'];
    const suoi = { seahawk: ['punto_verricello', 'imbracatura', 'gancio_verricello'], ch47: ['rampa', 'rampa_alette', 'porta_ant_dx', 'piatto_ant', 'piatto_post', 'luce_vano'] };
    for (const n of [...comuni, ...suoi[id]]) expect(nodi.has(n), n).toBe(true);
    const dove = (n: string) => nodi.get(n)!.getWorldTranslation();
    // rosso a sinistra, verde a destra, come su ogni aereo
    expect(dove('luce_rossa')[0]).toBeLessThan(-0.9);
    expect(dove('luce_verde')[0]).toBeGreaterThan(0.9);
    if (id === 'seahawk') {
      // rotore di coda e verricello a destra
      expect(dove('mozzo_coda')[0]).toBeGreaterThan(0.2);
      expect(dove('punto_verricello')[0]).toBeGreaterThan(1.1);
    } else {
      // il pilone dietro è più alto di quello davanti
      expect(dove('mozzo_post')[1]).toBeGreaterThan(dove('mozzo_ant')[1] + 0.8);
    }
    const occhi = dove('cam_pilota');
    ELICOTTERI[id].volo.occhi.forEach((v, i) => expect(Math.abs(v - occhi[i]!)).toBeLessThan(0.12));
  });

  it('ha i materiali con i nomi che il gioco riconosce', () => {
    const nomi = { seahawk: ['vernice', 'cabina', 'abitacolo', 'vetro', 'pilota', 'accessori', 'lente'], ch47: ['vernice', 'cabina', 'abitacolo', 'fodera', 'pale', 'plancia', 'vetro', 'pilota', 'meccanica', 'lente'] };
    expect(new Set(materiali)).toEqual(new Set(nomi[id]));
  });

  it('contiene tutte le parti mobili dichiarate nel gioco', () => {
    for (const gruppo of ELICOTTERI[id].parti) for (const nome of gruppo.nodi) expect(nodi.has(nome), nome).toBe(true);
  });

  it('ha le ruote a terra dove dice il gioco e una lunghezza credibile', () => {
    const b = getBounds(radice);
    expect(b.min[1]!).toBeCloseTo(ELICOTTERI[id].suolo, 1);
    const f = getBounds(nodi.get('corpo')!);
    // la coda del Seahawk è un pezzo a parte: si ripiega
    const fine = nodi.has('coda_pieghevole') ? getBounds(nodi.get('coda_pieghevole')!).max[2]! : f.max[2]!;
    expect(fine - f.min[2]!).toBeGreaterThan(ELICOTTERI[id].reale.lunghezzaFusoliera - 1.2);
    expect(fine - f.min[2]!).toBeLessThan(ELICOTTERI[id].reale.lunghezzaFusoliera + 1.2);
  });

  it('ha il muso verso -Z: il rotore di coda / la rampa stanno dietro', () => {
    const dietro = nodi.get(id === 'seahawk' ? 'mozzo_coda' : 'rampa')!;
    expect(dietro.getWorldTranslation()[2]).toBeGreaterThan(2);
  });

  it.runIf(id === 'ch47')('la rampa aperta tocca terra, chiudendosi sale e non sporge dalla coda', () => {
    const [piano, passerelle] = [nodi.get('rampa')!, nodi.get('rampa_alette')!];
    const metti = (t: number) => {
      const a = rampa(t);
      piano.setRotation([Math.sin(a.piano / 2), 0, 0, Math.cos(a.piano / 2)]);
      passerelle.setRotation([Math.sin(a.passerelle / 2), 0, 0, Math.cos(a.passerelle / 2)]);
      return getBounds(piano);
    };
    const { suolo } = ELICOTTERI.ch47;
    const coda = getBounds(nodi.get('corpo')!).max[2]!;
    for (let t = 0; t <= 1; t += 0.05) expect(metti(t).min[1]!, `a ${t.toFixed(2)}`).toBeGreaterThan(suolo - 0.03);
    expect(metti(1).min[1]!).toBeLessThan(suolo + 0.06);
    const chiusa = metti(0);
    expect(chiusa.max[2]!).toBeLessThan(coda - 0.3);
    expect(chiusa.max[1]!).toBeGreaterThan(-0.15);
    expect(chiusa.min[1]!).toBeGreaterThan(-1.45);
    metti(1);
  });

  it('non fa girare con i mozzi pezzi fissi della fusoliera', () => {
    // l'antenna sul tetto del Seahawk dista 0,96 m dall'asse; il mozzo vero sta tutto entro 0,93 m
    for (const r of ELICOTTERI[id].rotori.filter((x) => x.asse === 'y')) {
      const perno = nodi.get(r.mozzo)!.getWorldTranslation();
      const b = getBounds(nodi.get(`${r.mozzo}_mesh`)!);
      for (const k of [0, 2] as const) expect(Math.max(b.max[k]! - perno[k], perno[k] - b.min[k]!)).toBeLessThan(0.93);
    }
  });

  it('ha i rotori del diametro reale', () => {
    for (const r of ELICOTTERI[id].rotori) {
      const perno = nodi.get(r.mozzo)!.getWorldTranslation();
      let raggio = 0;
      for (const nome of r.pale) {
        const b = getBounds(nodi.get(nome)!);
        for (const u of [b.min[0]!, b.max[0]!]) for (const w of [b.min[2]!, b.max[2]!]) raggio = Math.max(raggio, Math.hypot(u - perno[0], w - perno[2]));
      }
      if (r.asse === 'y') { expect(raggio).toBeGreaterThan(r.diametro / 2 - 0.05); expect(raggio).toBeLessThan(r.diametro / 2 + 0.6); }
    }
  });
});
