import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, Fn, max, positionGeometry, select, smoothstep, uniform, varying, vec3, vec4, cameraViewMatrix, cameraProjectionMatrix } from 'three/tsl';

export interface Luce {
  x: number;
  y: number;
  z: number;
  colore: string;
  /** Metri di alone. */
  grande?: number;
  /** 0 = fissa; altrimenti lampeggi al secondo. */
  lampeggia?: number;
  /** Si vede anche di giorno (piste, ostacoli). */
  giorno?: boolean;
}

/** Tutte le lampade del mondo: aloni che si accendono la sera. Un solo disegno. */
export class Luci {
  readonly mesh: THREE.Mesh;
  private readonly tempo = uniform(0);

  constructor(luci: readonly Luce[], notte: THREE.UniformNode<'float', number>) {
    const n = luci.length;
    const posti = new Float32Array(n * 4);
    const colori = new Float32Array(n * 4);
    luci.forEach((l, i) => {
      const c = new THREE.Color(l.colore);
      posti.set([l.x, l.y, l.z, l.grande ?? 0.5], i * 4);
      colori.set([c.r, c.g, c.b, (l.lampeggia ?? 0) + (l.giorno ? 10 : 0)], i * 4);
    });
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('posto', new THREE.InstancedBufferAttribute(posti, 4));
    g.setAttribute('colore', new THREE.InstancedBufferAttribute(colori, 4));
    g.instanceCount = n;
    const m = new THREE.MeshBasicNodeMaterial({ name: 'lampade', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const p = attribute<'vec4'>('posto', 'vec4');
    const c = attribute<'vec4'>('colore', 'vec4');
    const d = p.xyz.distance(cameraPosition);
    // lontano non scende mai sotto un paio di pixel: diventa più debole, non sparisce
    const largo = max(p.w, d.mul(0.0016));
    const diGiorno = c.a.greaterThan(9.5);
    const ritmo = select(diGiorno, c.a.sub(10), c.a);
    const accesa = select(ritmo.greaterThan(0.01), smoothstep(0.75, 0.9, this.tempo.mul(ritmo).add(p.x.mul(0.13)).sin()), float(1));
    const quanta = max(notte, select(diGiorno, float(0.16), float(0))).mul(accesa);
    const luce = c.rgb.mul(quanta).mul(p.w.div(largo).pow(1.3)).mul(28).mul(smoothstep(9000, 5000, d));
    m.vertexNode = Fn(() => {
      const v = cameraViewMatrix.mul(vec4(p.xyz, 1)).toVar();
      // un poco verso chi guarda, così la lampada stessa non copre il suo alone
      const q = v.xyz.sub(v.xyz.normalize().mul(max(p.w.mul(0.6), d.mul(0.002)))).add(vec3(positionGeometry.xy.mul(largo).mul(select(quanta.greaterThan(0.004), float(1), float(0))), 0));
      return cameraProjectionMatrix.mul(vec4(q, 1));
    })();
    const r = varying(positionGeometry.xy, 'vLampada');
    const l = varying(luce, 'vLuceLampada');
    m.colorNode = Fn(() => {
      const d = r.length();
      const forma = smoothstep(1, 0, d).pow(3).add(smoothstep(0.22, 0.1, d).mul(2.5));
      return vec4(l.mul(forma), 1);
    })();
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.name = 'lampade';
  }

  aggiorna(tempo: number): void {
    this.tempo.value = tempo;
  }
}
