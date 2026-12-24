import * as THREE from 'three/webgpu';
import { abs, attribute, float, Fn, mix, normalLocal, positionLocal, smoothstep, vec3 } from 'three/tsl';
import { CONFIG } from '../config';
import { dado } from './cantiere';
import { LUOGHI } from './luoghi';
import type { Rilievo } from './rilievo';

/** Un gabbiano: corpo a fuso, coda, ali in due pezzi. Le ali si aprono lungo X; il becco guarda −Z. */
function forma(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const tri = (a: number[], b: number[], c: number[], k: number[]) => {
    pos.push(...a, ...b, ...c);
    col.push(...k, ...k, ...k);
  };
  const [bianco, grigio, nero, giallo] = [[0.86, 0.86, 0.84], [0.42, 0.46, 0.5], [0.04, 0.04, 0.045], [0.85, 0.5, 0.06]];
  const anelli = [[-0.3, 0.012, 0.01], [-0.24, 0.045, 0.02], [-0.16, 0.05, 0.02], [-0.05, 0.085, 0], [0.12, 0.075, 0], [0.26, 0.03, 0.01]] as const;
  for (let i = 0; i < anelli.length - 1; i++) for (let j = 0; j < 6; j++) {
    const q = (k: number, g: number) => {
      const [z, r, y] = anelli[k]!;
      const a = (g / 6) * 6.2832;
      return [Math.cos(a) * r, y + Math.sin(a) * r * 0.9, z];
    };
    const k = Math.sin(((j + 0.5) / 6) * 6.2832) > 0.3 && i > 2 ? grigio : bianco;
    tri(q(i, j), q(i, j + 1), q(i + 1, j + 1), i === 0 ? giallo : k);
    tri(q(i, j), q(i + 1, j + 1), q(i + 1, j), i === 0 ? giallo : k);
  }
  tri([0, 0.01, 0.2], [-0.075, 0.012, 0.4], [0.075, 0.012, 0.4], bianco);
  for (const s of [-1, 1]) {
    const p = (x: number, z: number) => [s * x, 0.03, z];
    const quad = (a: number[], b: number[], c: number[], d: number[], k: number[]) => (tri(a, b, c, k), tri(a, c, d, k));
    quad(p(0.05, -0.1), p(0.32, -0.16), p(0.32, 0.03), p(0.05, 0.09), grigio);
    quad(p(0.32, -0.16), p(0.56, -0.1), p(0.56, 0.03), p(0.32, 0.03), grigio);
    quad(p(0.56, -0.1), p(0.74, 0.06), p(0.72, 0.09), p(0.56, 0.03), nero);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

interface Uccello {
  casa: THREE.Vector3;
  p: THREE.Vector3;
  v: THREE.Vector3;
  /** Giro che fa in volo: centro, raggio, quota, verso. */
  centro: THREE.Vector3;
  raggio: number;
  fase: number;
  verso: number;
  posato: boolean;
  /** Secondi di pace prima di tornare a posarsi. */
  attesa: number;
  batte: number;
  sempre: boolean;
}

/** Gabbiani posati sull'isolotto e in giro sul porto: si alzano tutti insieme quando arriva l'elicottero. */
export class Gabbiani {
  readonly mesh: THREE.Mesh;
  private readonly uccelli: Uccello[] = [];
  private readonly posti: THREE.InstancedBufferAttribute;
  private readonly modi: THREE.InstancedBufferAttribute;

  constructor(rilievo: Rilievo) {
    const caso = dado(3);
    const { faro, porto } = LUOGHI;
    const c = CONFIG.gabbiani;
    const nuovo = (casa: THREE.Vector3, centro: THREE.Vector3, sempre: boolean) => this.uccelli.push({
      casa, centro, sempre, p: casa.clone(), v: new THREE.Vector3(), raggio: 22 + caso() * 55, fase: caso() * 6.28, verso: caso() < 0.7 ? 1 : -1, posato: !sempre, attesa: caso() * 20, batte: caso() * 6,
    });
    while (this.uccelli.length < c.isolotto) {
      const [a, r] = [caso() * 6.28, 25 + caso() * 85];
      const [x, z] = [faro.x - 15 + Math.cos(a) * r * 1.2, faro.z + Math.sin(a) * r * 0.7];
      const y = rilievo.altezza(x, z);
      if (y < 3 || rilievo.normale(x, z)[1] < 0.93 || Math.hypot(x - faro.x, z - faro.z) < 24 || Math.hypot(x - faro.x + 62, z - faro.z - 4) < 12) continue;
      nuovo(new THREE.Vector3(x, y + 0.16, z), new THREE.Vector3(faro.x - 40 + caso() * 50, y + 18 + caso() * 28, faro.z + (caso() - 0.5) * 40), caso() < 0.2);
    }
    for (let i = 0; i < c.porto; i++) {
      const p = new THREE.Vector3(porto.x + caso() * 60, 14 + caso() * 22, porto.z + (caso() - 0.5) * 220);
      nuovo(p, p.clone(), true);
    }
    const n = this.uccelli.length;
    const g = new THREE.InstancedBufferGeometry();
    const f = forma();
    for (const k of ['position', 'color', 'normal']) g.setAttribute(k, f.getAttribute(k));
    g.setAttribute('posto', (this.posti = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)));
    g.setAttribute('modo', (this.modi = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)));
    g.instanceCount = n;
    const m = new THREE.MeshStandardNodeMaterial({ name: 'gabbiani', side: THREE.DoubleSide, roughness: 0.8 });
    const posto = attribute<'vec4'>('posto', 'vec4');
    // modo: angolo del battito, ali aperte 0-1, inclinazione di lato, beccheggio
    const modo = attribute<'vec4'>('modo', 'vec4');
    m.positionNode = Fn(() => {
      const p = positionLocal.toVar();
      const lato = abs(p.x);
      const ala = smoothstep(0.05, 0.12, lato);
      const aperto = modo.y;
      // la punta segue in ritardo il resto dell'ala
      const su = modo.x.sin().mul(lato).mul(0.62).add(modo.x.sub(0.9).sin().mul(lato.sub(0.3).max(0)).mul(0.9)).add(lato.mul(0.12));
      const chiuso = vec3(p.x.mul(0.13).add(p.x.sign().mul(0.05)), float(0.045), p.z.add(lato.mul(0.42)));
      const volo = vec3(p.x.mul(su.abs().mul(0.35).oneMinus()), p.y.add(su), p.z);
      p.assign(mix(p, mix(chiuso, volo, aperto), ala));
      const [ci, si, cb, sb, cg, sg] = [modo.z.cos(), modo.z.sin(), modo.w.cos(), modo.w.sin(), posto.w.cos(), posto.w.sin()];
      const gira = (v: THREE.Node<'vec3'>) => {
        const a = vec3(v.x.mul(ci).sub(v.y.mul(si)), v.x.mul(si).add(v.y.mul(ci)), v.z);
        const b = vec3(a.x, a.y.mul(cb).sub(a.z.mul(sb)), a.y.mul(sb).add(a.z.mul(cb)));
        return vec3(b.x.mul(cg).add(b.z.mul(sg)), b.y, b.z.mul(cg).sub(b.x.mul(sg)));
      };
      normalLocal.assign(gira(normalLocal));
      return gira(p).mul(1.25).add(posto.xyz);
    })();
    m.colorNode = attribute<'vec3'>('color', 'vec3').mul(0.75);
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'gabbiani';
    this.mesh.frustumCulled = false;
  }

  aggiorna(camera: THREE.Vector3, dt: number, elicottero: { p: THREE.Vector3; gira: boolean } | null): void {
    const { faro, porto } = LUOGHI;
    const fino = CONFIG.gabbiani.vista;
    this.mesh.visible = Math.min(Math.hypot(camera.x - faro.x, camera.z - faro.z), Math.hypot(camera.x - porto.x, camera.z - porto.z)) < fino;
    if (!this.mesh.visible) return;
    const [a, meta, via] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    this.uccelli.forEach((u, i) => {
      const paura = elicottero?.gira ? u.p.distanceTo(elicottero.p) : Infinity;
      if (paura < CONFIG.gabbiani.paura) u.attesa = 14 + (i % 7) * 3;
      else u.attesa -= dt;
      if (u.posato && paura < CONFIG.gabbiani.paura - (i % 5) * 9) {
        u.posato = false;
        u.v.set(Math.sin(i * 2.4) * 2, 3.5, Math.cos(i * 2.4) * 2);
      }
      const torna = !u.sempre && u.attesa < 0;
      if (!u.posato) {
        u.fase += (u.verso * 8 * dt) / u.raggio;
        meta.set(u.centro.x + Math.cos(u.fase) * u.raggio, u.centro.y + Math.sin(u.fase * 1.7 + i) * 4, u.centro.z + Math.sin(u.fase) * u.raggio);
        if (torna) meta.copy(u.casa);
        const manca = a.copy(meta).sub(u.p).length();
        const rapido = torna ? Math.min(8, 0.6 + manca * 0.7) : 8.5 + Math.min(4, manca * 0.05);
        a.setLength(rapido);
        // lontano dalle pale
        if (paura < 75) a.addScaledVector(via.copy(u.p).sub(elicottero!.p).setY(1).normalize(), (75 - paura) * 0.35);
        u.v.lerp(a, 1 - Math.exp(-dt * 1.6));
        u.p.addScaledVector(u.v, dt);
        if (torna && manca < 0.6) {
          u.posato = true;
          u.p.copy(u.casa);
          u.v.set(0, 0, 0);
        }
      }
      const piano = Math.hypot(u.v.x, u.v.z);
      // batte le ali per salire e frenare, plana quando scende
      const sforzo = u.posato ? 0 : THREE.MathUtils.clamp(0.35 + u.v.y * 0.3 + (piano < 5 ? 0.6 : 0) + Math.sin(u.fase * 5 + i) * 0.4, 0, 1);
      u.batte += dt * (6 + 13 * sforzo) * (sforzo > 0.12 ? 1 : 0);
      const giro = u.posato ? i * 1.9 : Math.atan2(-u.v.x, -u.v.z);
      this.posti.setXYZW(i, u.p.x, u.p.y, u.p.z, giro);
      this.modi.setXYZW(i, u.batte, u.posato ? 0 : 1, u.posato || torna ? 0 : u.verso * 0.4, u.posato ? 0 : Math.atan2(u.v.y, Math.max(3, piano)) * 0.7);
    });
    this.posti.needsUpdate = this.modi.needsUpdate = true;
  }
}
