import * as THREE from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, float, Fn, instanceIndex, normalLocal, positionGeometry, smoothstep, texture, uniform, varying, vec2, vec3, vec4 } from 'three/tsl';
import { soffio } from '../fx/scia';
import type { Terna } from '../fx/tipi';
import type { V3 } from './cantiere';

/** Ciò che il vento muove: fumo dai camini e bandiere. Due disegni in tutto. */
export class Aria {
  readonly gruppo = new THREE.Group();
  private readonly vento = uniform(new THREE.Vector3(3, 0, 0));
  private readonly tempo = uniform(0);

  constructor(camini: readonly V3[], aste: readonly { p: V3; colori: [string, string, string]; grande?: number }[], grana: THREE.Texture, notte: THREE.UniformNode<'float', number>) {
    this.gruppo.name = 'aria';
    this.gruppo.add(this.fumo(camini, grana, notte), this.bandiere(aste));
  }

  private fumo(camini: readonly V3[], grana: THREE.Texture, notte: THREE.UniformNode<'float', number>): THREE.Mesh {
    const sbuffi = 14;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('camino', new THREE.InstancedBufferAttribute(new Float32Array(camini.flatMap((c) => Array.from({ length: sbuffi }, () => c).flat())), 3));
    g.instanceCount = camini.length * sbuffi;
    const m = new THREE.MeshBasicNodeMaterial({ name: 'fumo', transparent: true, depthWrite: false });
    const n = float(instanceIndex);
    const eta = this.tempo.mul(0.09).add(n.div(sbuffi)).fract();
    const caso = n.mul(12.9898).sin().mul(43.7).fract();
    m.vertexNode = Fn(() => {
      const spinto = soffio(attribute<'vec3'>('camino', 'vec3') as Terna);
      const via = vec3(this.vento.x.add(spinto.x), 0, this.vento.z.add(spinto.y)).mul(eta.pow(1.25).mul(6.5));
      const su = eta.sqrt().mul(5.5).add(eta.mul(1.5));
      const p = attribute<'vec3'>('camino', 'vec3').add(via).add(vec3(caso.sub(0.5).mul(eta).mul(1.8), su, caso.mul(7).sin().mul(eta))).toVar();
      const r = float(0.28).add(eta.mul(2.6));
      const a = caso.mul(6.28).add(eta.mul(1.5));
      const q = positionGeometry.xy;
      const giro = vec2(q.x.mul(a.cos()).sub(q.y.mul(a.sin())), q.x.mul(a.sin()).add(q.y.mul(a.cos())));
      return cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1)).add(vec4(giro.mul(r), 0, 0)));
    })();
    const q = varying(positionGeometry.xy, 'vSbuffo');
    const e = varying(eta, 'vEta');
    const k = varying(caso, 'vCasoFumo');
    m.colorNode = Fn(() => {
      const ombra = texture(grana, q.mul(0.09).add(vec2(k, k.mul(3.1)))).r;
      const forma = smoothstep(1, 0.15, q.length().add(ombra.sub(0.5).mul(0.9)));
      const alfa = forma.mul(e.oneMinus().pow(1.6)).mul(smoothstep(0, 0.05, e)).mul(0.42);
      return vec4(vec3(0.5, 0.52, 0.55).mul(ombra.mul(0.4).add(0.75)).mul(notte.oneMinus().mul(0.97).add(0.015)), alfa);
    })();
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    o.renderOrder = 3;
    return o;
  }

  private bandiere(aste: readonly { p: V3; colori: [string, string, string]; grande?: number }[]): THREE.Mesh {
    const base = new THREE.PlaneGeometry(1.5, 1, 14, 5).translate(0.75, 0, 0);
    const g = new THREE.InstancedBufferGeometry();
    for (const k of ['position', 'normal']) g.setAttribute(k, base.getAttribute(k));
    g.setIndex(base.getIndex());
    const colori = (i: number) => new THREE.InstancedBufferAttribute(new Float32Array(aste.flatMap((a) => new THREE.Color(a.colori[i]!).toArray())), 3);
    g.setAttribute('asta', new THREE.InstancedBufferAttribute(new Float32Array(aste.flatMap((a) => [...a.p, a.grande ?? 1])), 4));
    [0, 1, 2].forEach((i) => g.setAttribute(`banda${i}`, colori(i)));
    g.instanceCount = aste.length;
    const m = new THREE.MeshStandardNodeMaterial({ name: 'bandiere', side: THREE.DoubleSide, roughness: 0.9 });
    const asta = attribute<'vec4'>('asta', 'vec4');
    const p = positionGeometry;
    m.positionNode = Fn(() => {
      const via = soffio(asta.xyz as Terna);
      const qui = this.vento.add(vec3(via.x, 0, via.y)).toVar();
      const forza = qui.length().toVar();
      const verso = qui.div(forza.max(0.01)).toVar();
      const teso = smoothstep(0.5, 7, forza).toVar();
      // il ritmo dello sventolio segue il vento comune: se cambiasse con quello del rotore, il drappo farebbe scatti
      const t = this.tempo.mul(this.vento.length().mul(0.55).add(2.2)).add(this.tempo.mul(9).mul(smoothstep(3, 12, via.length()))).add(asta.x);
      const x = p.x;
      const onda = x.mul(4.2).sub(t.mul(1.6)).add(p.y.mul(0.8)).sin().mul(0.13).add(x.mul(7.7).sub(t.mul(2.3)).sin().mul(0.045)).mul(x.div(1.5));
      // con poco vento il drappo cade lungo l'asta
      const lungo = x.mul(teso.mul(0.62).add(0.33));
      const cade = x.mul(teso.oneMinus()).mul(-0.62);
      const fuori = vec3(verso.z.negate(), 0, verso.x);
      const pende = x.mul(4.2).sub(t.mul(1.6)).cos().mul(0.55).mul(x.div(1.5));
      normalLocal.assign(fuori.sub(verso.mul(pende)).normalize());
      return verso.mul(lungo).add(fuori.mul(onda)).add(vec3(0, p.y.add(cade), 0)).mul(asta.w).add(asta.xyz);
    })();
    const [a, b, c] = [attribute<'vec3'>('banda0', 'vec3'), attribute<'vec3'>('banda1', 'vec3'), attribute<'vec3'>('banda2', 'vec3')];
    const u = varying(p.x.div(1.5), 'vBandiera');
    m.colorNode = Fn(() => a.mul(u.lessThan(0.333).toFloat()).add(b.mul(u.greaterThanEqual(0.333).and(u.lessThan(0.666)).toFloat())).add(c.mul(u.greaterThanEqual(0.666).toFloat())).mul(0.8))();
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    o.castShadow = true;
    return o;
  }

  aggiorna(vento: THREE.Vector3, tempo: number): void {
    // il fumo cambia direzione piano: si disegna tutto dal vento di adesso
    this.vento.value.lerp(vento, 0.02);
    this.tempo.value = tempo % 4096;
  }
}
