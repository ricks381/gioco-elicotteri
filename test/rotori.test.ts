import { readFileSync } from 'node:fs';
import { NodeIO, type Node as Nodo } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import * as THREE from 'three/webgpu';
import { beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { ELICOTTERI } from '../src/vehicles/dati';
import { RotoreVisivo, type AssettoDisco, type Pala, type Piatto } from '../src/vehicles/rotori';

interface Finto {
  mozzo: THREE.Object3D;
  pale: { nodo: THREE.Object3D; punti: THREE.Vector3[] }[];
  piatto: Piatto;
  visivo: RotoreVisivo;
}
type Punto = [number, number];
const V = ELICOTTERI.ch47.volo;
const FERMO: AssettoDisco = { avanti: 0, destra: 0, carico: 0.5, passo: 0.5 };

/** Distanza in pianta tra due poligoni convessi: zero se si toccano. */
function distanza(a: Punto[], b: Punto[]): number {
  const lati = (p: Punto[]) => p.map((v, i) => [v, p[(i + 1) % p.length]!] as const);
  const separa = (p: Punto[], q: Punto[]) => Math.max(...lati(p).map(([u, v]) => {
    const n = [v[1] - u[1], u[0] - v[0]] as const;
    const l = Math.hypot(...n) || 1;
    const su = (w: Punto) => ((w[0] - u[0]) * n[0] + (w[1] - u[1]) * n[1]) / l;
    const verso = Math.sign(p.map(su).reduce((s, x) => (Math.abs(x) > Math.abs(s) ? x : s), 0)) || 1;
    return Math.min(...q.map((w) => -su(w) * verso));
  }));
  if (Math.max(separa(a, b), separa(b, a)) <= 0) return 0;
  const punto = (w: Punto, [u, v]: readonly [Punto, Punto]) => {
    const d = [v[0] - u[0], v[1] - u[1]] as const;
    const t = Math.min(1, Math.max(0, ((w[0] - u[0]) * d[0] + (w[1] - u[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2 || 1)));
    return Math.hypot(w[0] - u[0] - t * d[0], w[1] - u[1] - t * d[1]);
  };
  return Math.min(...a.flatMap((w) => lati(b).map((l) => punto(w, l))), ...b.flatMap((w) => lati(a).map((l) => punto(w, l))));
}

/** Contorno convesso di una nuvola di punti in pianta. */
function contorno(p: Punto[]): Punto[] {
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const meta = (q: Punto[]) => {
    const r: Punto[] = [];
    for (const v of q) {
      while (r.length > 1 && (r.at(-1)![0] - r.at(-2)![0]) * (v[1] - r.at(-2)![1]) - (r.at(-1)![1] - r.at(-2)![1]) * (v[0] - r.at(-2)![0]) <= 0) r.pop();
      r.push(v);
    }
    return r.slice(0, -1);
  };
  return [...meta(s), ...meta(s.reverse())];
}

describe('rotori del Chinook', () => {
  const rotori: Finto[] = [];
  beforeAll(async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
    const doc = await io.readBinary(new Uint8Array(readFileSync(`public/${ELICOTTERI.ch47.file}`)));
    const nodi = new Map(doc.getRoot().listNodes().map((n) => [n.getName(), n] as const));
    const copia = (n: Nodo) => {
      const o = new THREE.Object3D();
      o.position.fromArray(n.getTranslation());
      o.quaternion.fromArray(n.getRotation());
      return o;
    };
    V.rotori.forEach((r, k) => {
      const mozzo = copia(nodi.get(r.mozzo)!);
      new THREE.Object3D().add(mozzo);
      const pale = ELICOTTERI.ch47.rotori[k]!.pale.map((nome) => {
        const n = nodi.get(nome)!;
        const nodo = copia(n);
        mozzo.add(nodo);
        const mesh = n.listChildren().find((c) => c.getName() === `${nome}_mesh`)!;
        const m = new THREE.Matrix4().compose(new THREE.Vector3(...mesh.getTranslation()), new THREE.Quaternion(...mesh.getRotation()), new THREE.Vector3(...mesh.getScale()));
        const punti: THREE.Vector3[] = [];
        for (const p of mesh.getMesh()!.listPrimitives()) {
          const a = p.getAttribute('POSITION')!;
          for (let i = 0; i < a.getCount(); i++) punti.push(new THREE.Vector3().fromArray(a.getElement(i, [] as number[])).applyMatrix4(m));
        }
        const pala: Pala = { nodo, riposo: nodo.quaternion.clone(), direzione: new THREE.Vector3().fromArray(n.getExtras().direzione as number[]).normalize() };
        return { nodo, punti, pala };
      });
      const np = copia(nodi.get(r.mozzo.replace('mozzo', 'piatto'))!);
      mozzo.add(np);
      const piatto = { nodo: np, riposo: np.quaternion.clone(), posizione: np.position.clone() };
      const visivo = new RotoreVisivo(mozzo, mozzo.quaternion.clone(), pale.map((p) => p.pala), r.raggio, CONFIG.rotori.corda.ch47, V.giri, r.senso, false, CONFIG.rotori.battimento.ch47, piatto);
      rotori.push({ mozzo, pale, piatto, visivo });
    });
  });

  /** Contorni in pianta delle pale di un rotore dopo un certo giro. */
  const pianta = (r: Finto) => {
    r.mozzo.updateWorldMatrix(true, true);
    return r.pale.map(({ nodo, punti }) => contorno(punti.map((p) => { const q = p.clone().applyMatrix4(nodo.matrixWorld); return [q.x, q.z]; })));
  };

  // test 6 della specifica
  it('le pale dei due rotori non si toccano mai in un giro completo, nemmeno viste dall\'alto', () => {
    let minima = Infinity;
    for (const giri of [0.1, 1])
      for (let g = 0; g < 360; g += 2) {
        for (const r of rotori) r.visivo.anima((g * Math.PI) / 180, giri, { avanti: 0.12, destra: 0.08, carico: 1, passo: 0.9 });
        const [a, b] = rotori.map(pianta) as [Punto[][], Punto[][]];
        for (const p of a) for (const q of b) minima = Math.min(minima, distanza(p, q));
      }
    console.info(`distanza minima tra le pale: ${minima.toFixed(2)} m`);
    expect(minima).toBeGreaterThan(0.3);
  });

  it('i dischi si sovrappongono davvero: senza sfasamento le pale si urterebbero', () => {
    const distanzaAlberi = Math.abs(V.rotori[1]!.centro[2] - V.rotori[0]!.centro[2]);
    expect(distanzaAlberi).toBeLessThan(V.rotori[0]!.raggio + V.rotori[1]!.raggio);
    let minima = Infinity;
    for (let g = 0; g < 120; g += 4) {
      rotori[0]!.visivo.anima((g * Math.PI) / 180, 1, FERMO);
      rotori[1]!.visivo.anima(((g + 60) * Math.PI) / 180, 1, FERMO);
      const [a, b] = rotori.map(pianta) as [Punto[][], Punto[][]];
      for (const p of a) for (const q of b) minima = Math.min(minima, distanza(p, q));
    }
    expect(minima).toBe(0);
  });

  it('il piatto oscillante sale col collettivo e si inclina con la cloche, e le aste restano attaccate alle pale', () => {
    const [lungo, davanti] = CONFIG.rotori.passo.asta as [number, number];
    rotori.forEach((r, k) => {
      const senso = V.rotori[k]!.senso;
      const altezza = (passo: number, avanti = 0) => {
        r.visivo.anima(0.3, 1, { avanti, destra: 0, carico: 0.5, passo });
        return r.piatto.nodo.position.y;
      };
      expect(altezza(1)).toBeGreaterThan(altezza(0) + 0.04);
      expect(new THREE.Vector3(0, 1, 0).applyQuaternion(r.piatto.nodo.quaternion).y).toBeGreaterThan(0.9999);
      altezza(0.5, 0.1);
      expect(new THREE.Vector3(0, 1, 0).applyQuaternion(r.piatto.nodo.quaternion).y).toBeLessThan(0.9985);
      for (const p of r.pale) {
        const d = p.punti.reduce((s, v) => s.add(v), new THREE.Vector3()).setY(0).normalize();
        const attacco = d.clone().multiplyScalar(lungo).addScaledVector(new THREE.Vector3(0, 1, 0).cross(d), senso * davanti);
        const sulPiatto = attacco.clone().applyQuaternion(r.piatto.nodo.quaternion).add(r.piatto.nodo.position).sub(r.piatto.posizione);
        const sullaPala = attacco.clone().applyQuaternion(p.nodo.quaternion).add(p.nodo.position);
        expect(sulPiatto.distanceTo(sullaPala)).toBeLessThan(0.02);
      }
    });
  });
});
