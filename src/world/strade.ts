import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, Fn, mix, normalMap, positionGeometry, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { Cantiere, pasta, type V3 } from './cantiere';
import { P } from './edifici';
import type { Rilievo } from './rilievo';
import tracciati from './tracciati.json';

export interface Strada {
  nome: string;
  tipo: string;
  punti: [number, number, number][];
}

export const STRADE = tracciati.strade as unknown as Strada[];
const MEZZA = { asfalto: 3.6, sterrata: 2.3 } as Record<string, number>;
const TERRA = pasta('intonaco', '#8d775a');

/** Punti ogni `passo` metri lungo una linea, arrotondata dove piega. */
export function fitta(punti: readonly (readonly number[])[], passo: number): [number, number][] {
  const c = new THREE.CatmullRomCurve3(punti.map((p) => new THREE.Vector3(p[0], 0, p[1])), false, 'centripetal');
  c.arcLengthDivisions = punti.length * 4;
  const n = Math.max(2, Math.round(c.getLength() / passo));
  return c.getSpacedPoints(n).map((p) => [p.x, p.z]);
}

/** Nastri d'asfalto con le righe dipinte e piste di terra, uno per strada. */
export function strade(rilievo: Rilievo): Cantiere[] {
  const quota = (x: number, z: number) => rilievo.altezza(x, z);
  const pezzi: Cantiere[] = [];
  for (const s of STRADE) {
    const linea = fitta(s.punti, 5);
    const mezza = MEZZA[s.tipo]!;
    // pezzi da mezzo chilometro circa, così quelli lontani o alle spalle non si disegnano
    for (let i = 0; i < linea.length - 1; i += 100) {
      const pezzo = linea.slice(i, i + 101);
      if (pezzo.length < 2) continue;
      const c = new Cantiere();
      if (s.tipo === 'asfalto') {
        c.nastro(pezzo, mezza * 2, quota, 0.07, P.asfalto, 0, 4);
        for (const k of [-1, 1]) c.nastro(pezzo, 0.12, quota, 0.09, P.segno, k * (mezza - 0.3), 1);
        for (let j = 0; j + 1 < pezzo.length; j += 2) c.nastro(pezzo.slice(j, j + 2), 0.13, quota, 0.09, P.segno, 0, 1);
      } else {
        // due solchi più battuti nella terra
        c.nastro(pezzo, mezza * 2, quota, 0.05, TERRA, 0, 4);
        for (const k of [-0.85, 0.85]) c.nastro(pezzo, 0.55, quota, 0.065, pasta('intonaco', '#75614a'), k, 1);
      }
      pezzi.push(c);
    }
  }
  return pezzi;
}

/** Acqua del torrente che scende dalla gola fino al mare, bianca dove il letto è ripido. */
export class Torrente {
  readonly mesh: THREE.Mesh;
  /** Archi di pietra dove l'acqua passa sotto una strada. */
  readonly tombini = new Cantiere();
  private readonly passaggi: { x: number; z: number; verso: boolean }[] = [];
  private readonly tempo = uniform(0);

  constructor(rilievo: Rilievo, grana: THREE.Texture) {
    const linea = fitta(tracciati.torrente as unknown as number[][], 6);
    const pos: number[] = [];
    const uvs: number[] = [];
    const ripido: number[] = [];
    const ind: number[] = [];
    let lungo = 0;
    // il livello scende sempre: l'acqua non torna su
    let livello = Infinity;
    const largo = (i: number) => 2.6 + (i / linea.length) * 3.2;
    linea.forEach((p, i) => {
      const [a, b] = [linea[Math.max(0, i - 1)]!, linea[Math.min(linea.length - 1, i + 1)]!];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const [dx, dz] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const prima = livello;
      livello = Math.min(livello, rilievo.altezza(p[0], p[1]) + 0.55);
      lungo += i ? Math.hypot(p[0] - a[0], p[1] - a[1]) : 0;
      const w = largo(i);
      for (let j = 0; j <= 4; j++) {
        const k = (j / 2 - 1) * w;
        pos.push(p[0] - dz * k, livello, p[1] + dx * k);
        uvs.push(k, lungo);
        ripido.push(Math.min(1, Math.max(0, (prima === Infinity ? 0 : prima - livello) / 3)), j / 2 - 1);
      }
      if (i) for (let j = 0; j < 4; j++) ind.push(i * 5 + j - 5, i * 5 + j - 4, i * 5 + j + 1, i * 5 + j - 5, i * 5 + j + 1, i * 5 + j);
    });
    this.archi(linea, pos, rilievo);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setAttribute('ripido', new THREE.Float32BufferAttribute(ripido, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(ind);
    const m = new THREE.MeshStandardNodeMaterial({ name: 'torrente', transparent: true, roughness: 0.16 });
    // x = quanto è ripido, y = da una sponda (−1) all'altra (1)
    const dove = attribute<'vec2'>('ripido', 'vec2');
    const corre = dove.x;
    const passo = this.tempo.mul(0.9);
    const n1 = texture(grana, vec2(uv().x.div(5), uv().y.sub(passo).div(21)));
    const n2 = texture(grana, vec2(uv().x.div(2.1).add(0.4), uv().y.sub(passo.mul(1.7)).div(9)));
    const schiuma = Fn(() => {
      const riva = smoothstep(0.6, 1, dove.y.abs());
      return smoothstep(0.6, 0.86, n1.r.mul(0.5).add(n2.g.mul(0.5)).add(corre.mul(0.24)).add(riva.mul(0.03))).mul(0.8);
    })();
    m.colorNode = mix(vec3(0.018, 0.05, 0.047), vec3(0.42, 0.47, 0.48), schiuma);
    // sponde irregolari e sfumate: l'acqua bassa lascia vedere i sassi
    const sponda = smoothstep(1, 0.55, dove.y.abs().add(n1.g.sub(0.5).mul(0.7)));
    m.opacityNode = mix(float(0.7), float(0.92), schiuma).mul(sponda);
    m.roughnessNode = mix(float(0.16), float(0.7), schiuma);
    m.normalNode = normalMap(vec3(n1.rg.add(n2.rg).mul(0.5), 1), vec2(0.35));
    m.positionNode = positionGeometry.add(vec3(0, positionGeometry.distance(cameraPosition).sub(260).max(0).mul(0.0016), 0));
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'torrente';
    this.mesh.renderOrder = 1;
  }

  /** Dove il terreno copre l'acqua c'è un terrapieno: un muro con l'arco da una parte e dall'altra. */
  private archi(linea: [number, number][], pos: number[], rilievo: Rilievo): void {
    const livello = (i: number) => pos[i * 15 + 1]!;
    const coperto = (i: number) => rilievo.altezza(...linea[i]!) > livello(i) + 0.4;
    const pietra = pasta('pietra', '#a69c8a');
    const vicino = (x: number, z: number) => STRADE.some((s) => s.punti.some((p) => Math.hypot(p[0] - x, p[1] - z) < 26));
    for (let i = 8; i < linea.length - 1; i++) {
      if (coperto(i) === coperto(i - 1)) continue;
      // solo sotto una strada vera, e una coppia di archi per ogni passaggio
      const [px, pz] = linea[i]!;
      if (!vicino(px, pz) || this.passaggi.some((o) => o.verso === coperto(i) && Math.hypot(o.x - px, o.z - pz) < 90)) continue;
      this.passaggi.push({ x: px, z: pz, verso: coperto(i) });
      const verso = coperto(i) ? -1 : 1;
      const k = coperto(i) ? i - 1 : i;
      const [p, q] = [linea[k]!, linea[k + verso]!];
      const giro = Math.atan2(q[0] - p[0], q[1] - p[1]);
      this.tombini.in({ x: p[0] + Math.sin(giro) * 1.5, y: livello(k), z: p[1] + Math.cos(giro) * 1.5, giro }, () => {
        const c = this.tombini;
        const [r, l, a] = [1.5, 4.6, 2.3];
        const arco = (t: number): V3 => [Math.cos(t) * r, 0.2 + Math.sin(t) * r, 0];
        for (let j = 0; j < 12; j++) {
          const [t, u] = [(j / 12) * Math.PI, ((j + 1) / 12) * Math.PI];
          const su = (v: number): V3 => [Math.cos(v) * r, a, 0];
          c.faccia([arco(t), su(t), su(u), arco(u)], pietra);
        }
        for (const s of [-1, 1]) c.faccia(s > 0 ? [[r, -3, 0], [l, -3, 0], [l, a, 0], [r, a, 0]] : [[-l, -3, 0], [-r, -3, 0], [-r, a, 0], [-l, a, 0]], pietra);
        c.scatola(l * 2 + 0.6, 0.35, 1, pietra, { y: a, z: -0.3, senza: '' });
        c.faccia([[-r, -3, -1.2], [r, -3, -1.2], [r, a, -1.2], [-r, a, -1.2]], P.scuro);
        c.urto(l * 2, a + 3, 1.2, { y: -3, z: -0.6 });
      }, true);
    }
  }

  aggiorna(tempo: number): void {
    this.tempo.value = tempo % 4096;
  }
}
