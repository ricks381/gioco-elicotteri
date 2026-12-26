import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, cross, dot, float, Fn, int, mix, mx_noise_float, normalLocal, positionLocal, positionWorld, property, smoothstep, texture, varying, vec3 } from 'three/tsl';
import { CONFIG } from '../config';
import { dado } from './cantiere';
import { luceFaro } from './faro';
import type { Superfici } from './superfici';

export interface Masso {
  x: number;
  y: number;
  z: number;
  raggio: number;
  giro: number;
}

/** Posto dello strato di roccia nella pila del terreno (vedi `terreno.ts`). */
const ROCCIA = 3;

/** Una pietra: palla smussata da tagli piatti, come quelle spaccate davvero. */
function pietra(seme: number, dettaglio: number): THREE.BufferGeometry {
  const caso = dado(seme);
  const g = new THREE.IcosahedronGeometry(1, dettaglio);
  const p = g.getAttribute('position') as THREE.BufferAttribute;
  const tagli = Array.from({ length: 16 }, () => {
    const n = new THREE.Vector3(caso() * 2 - 1, caso() * 2 - 1, caso() * 2 - 1).normalize();
    return { n, d: 0.42 + caso() ** 0.7 * 0.42 };
  });
  const v = new THREE.Vector3();
  const somma = new Map<string, THREE.Vector3>();
  const chiave = (i: number) => `${p.getX(i).toFixed(3)} ${p.getY(i).toFixed(3)} ${p.getZ(i).toFixed(3)}`;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const { n, d } of tagli) {
      const fuori = v.dot(n) - d;
      if (fuori > 0) v.addScaledVector(n, -fuori * 0.93);
    }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // normali medie tra le facce vicine, ma non troppo: gli spigoli restano
  g.computeVertexNormals();
  const n = g.getAttribute('normal') as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const k = chiave(i);
    const s = somma.get(k) ?? new THREE.Vector3();
    somma.set(k, s.add(v.fromBufferAttribute(n, i)));
  }
  for (let i = 0; i < p.count; i++) {
    const m = somma.get(chiave(i))!.clone().normalize();
    v.fromBufferAttribute(n, i).multiplyScalar(1.1).add(m).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  g.deleteAttribute('uv');
  return g;
}

/** Fin dove arriva ogni dettaglio, in metri: pietra intera, media, semplice, e pochi triangoli per quelle grandi come una formica. */
const FASCE = [38, 150, 550, 3500] as const;

interface Luogo {
  livelli: { mesh: THREE.Mesh; g: THREE.InstancedBufferGeometry; posto: THREE.InstancedBufferAttribute; forma: THREE.InstancedBufferAttribute }[];
  posto: Float32Array;
  forma: Float32Array;
  centro: THREE.Vector3;
  raggio: number;
  /** Da dove si guardava quando le pietre sono state divise. */
  da: THREE.Vector3;
}

/** Massi e scogli di roccia vera, a istanze: ogni pietra è dettagliata solo se è vicina. */
export class Rocce {
  readonly gruppo = new THREE.Group();
  private readonly materiale: THREE.MeshStandardNodeMaterial;
  private readonly forme = [pietra(5, 3), pietra(5, 2), pietra(5, 1), pietra(5, 0)] as const;
  private readonly luoghi: Luogo[] = [];

  constructor({ colore }: Superfici) {
    const m = new THREE.MeshStandardNodeMaterial({ name: 'rocce', roughness: 0.92 });
    const posto = attribute<'vec4'>('posto', 'vec4');
    const forma = attribute<'vec4'>('forma', 'vec4');
    // ogni pietra è girata e allungata a modo suo, così la stessa forma non si riconosce
    const gira = (v: THREE.Node<'vec3'>) => v.add(cross(forma.xyz, cross(forma.xyz, v).add(v.mul(forma.w))).mul(2));
    const allunga = vec3(forma.x.mul(0.25).add(1.1), forma.y.mul(0.2).add(0.85), forma.z.mul(0.3).add(1));
    m.positionNode = gira(positionLocal.mul(allunga)).mul(posto.w).add(posto.xyz);
    m.normalNode = Fn(() => {
      const n = varying(gira(normalLocal.div(allunga)).normalize(), 'vNormaleRoccia');
      return n.normalize().transformDirection(cameraViewMatrix);
    })();
    const tinta = property('vec3', 'tintaRoccia');
    m.colorNode = Fn(() => {
      const p = positionWorld.toVar();
      const an = varying(gira(normalLocal), 'vLatoRoccia').abs().pow(vec3(4)).toVar();
      const w = an.div(dot(an, vec3(1))).toVar();
      const foto = (uv: THREE.Node<'vec2'>) => texture(colore, uv.div(5)).depth(int(ROCCIA)).rgb;
      const c = foto(p.zy).mul(w.x).add(foto(p.xz).mul(w.y)).add(foto(p.xy).mul(w.z)).toVar();
      // muschio e licheni sopra, alghe e bagnato vicino all'acqua
      const macchia = mx_noise_float(p.mul(0.9)).mul(0.5).add(0.5);
      const sopra = smoothstep(0.45, 0.85, w.y).mul(smoothstep(0.5, 0.75, macchia));
      const asciutto = mix(c, c.mul(vec3(0.75, 0.86, 0.5)), sopra.mul(0.55));
      const bagnato = smoothstep(1.7, 0.7, p.y.add(macchia.mul(0.6)));
      const alghe = smoothstep(1, 0.2, p.y.add(macchia.mul(0.5)));
      tinta.assign(mix(asciutto, mix(c.mul(0.42), vec3(0.05, 0.075, 0.02), alghe.mul(0.7)), bagnato).mul(CONFIG.terreno.chiarezza).mul(smoothstep(0, 3000, p.distance(cameraPosition)).mul(0.1).add(1)));
      return tinta;
    })();
    m.emissiveNode = tinta.mul(luceFaro(positionWorld));
    m.roughnessNode = mix(float(0.92), float(0.35), smoothstep(1.6, 0.6, positionWorld.y));
    this.materiale = m;
  }

  metti(nome: string, massi: readonly Masso[]): void {
    if (!massi.length) return;
    const posto = new Float32Array(massi.length * 4);
    const forma = new Float32Array(massi.length * 4);
    const scatola = new THREE.Box3();
    massi.forEach((m, i) => {
      posto.set([m.x, m.y, m.z, m.raggio], i * 4);
      // inclinata un po' a caso oltre che girata
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(m.giro * 13) * 0.9, m.giro, Math.cos(m.giro * 29) * 0.9));
      forma.set([q.x, q.y, q.z, q.w], i * 4);
      scatola.expandByPoint(new THREE.Vector3(m.x, m.y, m.z));
    });
    const sfera = scatola.getBoundingSphere(new THREE.Sphere());
    sfera.radius += 4;
    const livelli = this.forme.map((pezzo) => {
      const g = new THREE.InstancedBufferGeometry();
      const [p, f] = [new THREE.InstancedBufferAttribute(posto.slice(), 4), new THREE.InstancedBufferAttribute(forma.slice(), 4)];
      g.setAttribute('position', pezzo.getAttribute('position'));
      g.setAttribute('normal', pezzo.getAttribute('normal'));
      g.setAttribute('posto', p);
      g.setAttribute('forma', f);
      g.instanceCount = massi.length;
      g.boundingSphere = sfera;
      const mesh = new THREE.Mesh(g, this.materiale);
      mesh.name = `rocce-${nome}`;
      mesh.receiveShadow = true;
      this.gruppo.add(mesh);
      return { mesh, g, posto: p, forma: f };
    });
    this.luoghi.push({ livelli, posto, forma, centro: sfera.center, raggio: sfera.radius, da: new THREE.Vector3(Infinity, 0, 0) });
  }

  aggiorna(camera: THREE.Vector3): void {
    for (const l of this.luoghi) {
      const via = camera.distanceTo(l.centro) - l.raggio;
      if (via > FASCE[3]) {
        for (const { mesh } of l.livelli) mesh.visible = false;
        continue;
      }
      // da lontano basta guardare ogni tanto; da vicino ogni pochi metri
      if (camera.distanceTo(l.da) < Math.max(4, via * 0.2)) continue;
      l.da.copy(camera);
      const quante = [0, 0, 0, 0];
      for (let i = 0; i < l.posto.length; i += 4) {
        const d = Math.hypot(l.posto[i]! - camera.x, l.posto[i + 1]! - camera.y, l.posto[i + 2]! - camera.z);
        const k = d < FASCE[0] ? 0 : d < FASCE[1] ? 1 : d < FASCE[2] ? 2 : 3;
        const v = l.livelli[k]!;
        const n = quante[k]!++ * 4;
        for (let j = 0; j < 4; j++) {
          v.posto.array[n + j] = l.posto[i + j]!;
          v.forma.array[n + j] = l.forma[i + j]!;
        }
      }
      l.livelli.forEach((v, k) => {
        v.g.instanceCount = quante[k]!;
        v.mesh.visible = quante[k]! > 0;
        if (v.mesh.visible) v.posto.needsUpdate = v.forma.needsUpdate = true;
      });
    }
  }
}
