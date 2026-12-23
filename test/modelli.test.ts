import { readFileSync } from 'node:fs';
import { NodeIO, type Node as Nodo } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import { beforeAll, describe, expect, it } from 'vitest';
import { ELICOTTERI, type IdElicottero } from '../src/vehicles/dati';

const triangoliAttesi: Record<IdElicottero, number> = { seahawk: 63968, ch47: 15386 };

describe.each(Object.keys(ELICOTTERI) as IdElicottero[])('modello di gioco %s', (id) => {
  const nodi = new Map<string, Nodo>();
  let triangoli = 0;
  let radice: Nodo;
  beforeAll(async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const doc = await io.readBinary(new Uint8Array(readFileSync(`public/${ELICOTTERI[id].file}`)));
    radice = doc.getRoot().listScenes()[0]!.listChildren()[0]!;
    for (const n of doc.getRoot().listNodes()) {
      nodi.set(n.getName(), n);
      for (const p of n.getMesh()?.listPrimitives() ?? []) triangoli += p.getIndices()!.getCount() / 3;
    }
  });

  it('non ha perso triangoli rispetto all\'originale', () => expect(triangoli).toBe(triangoliAttesi[id]));

  it('contiene tutte le parti mobili dichiarate nel gioco', () => {
    for (const gruppo of ELICOTTERI[id].parti) for (const nome of gruppo.nodi) expect(nodi.has(nome), nome).toBe(true);
  });

  it('ha le ruote a terra dove dice il gioco e una lunghezza credibile', () => {
    const b = getBounds(radice);
    expect(b.min[1]!).toBeCloseTo(ELICOTTERI[id].suolo, 1);
    const f = getBounds(nodi.get('corpo')!);
    expect(f.max[2]! - f.min[2]!).toBeGreaterThan(ELICOTTERI[id].reale.lunghezzaFusoliera - 1.2);
    expect(f.max[2]! - f.min[2]!).toBeLessThan(ELICOTTERI[id].reale.lunghezzaFusoliera + 1.2);
  });

  it('ha il muso verso -Z: il rotore di coda / la rampa stanno dietro', () => {
    const dietro = nodi.get(id === 'seahawk' ? 'mozzo_coda' : 'rampa')!;
    expect(dietro.getWorldTranslation()[2]).toBeGreaterThan(2);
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
