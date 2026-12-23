import * as THREE from 'three/webgpu';
import { Fn, deltaTime, float, hash, instanceIndex, instancedArray, mix, sin, cos, smoothstep, uv, vec2, vec3, vec4 } from 'three/tsl';
import { CONFIG } from '../config';

/**
 * Nuvola calcolata sulla GPU che si apre ad anello attorno a un punto.
 * Serve solo alla prova automatica: misura quante particelle trasparenti regge questo iPad.
 */
export class ParticelleProva {
  readonly oggetto: THREE.Sprite;
  private readonly materiale = new THREE.SpriteNodeMaterial();
  private readonly inizia: THREE.ComputeNode;
  private readonly aggiorna: THREE.ComputeNode;

  constructor(private readonly renderer: THREE.WebGPURenderer, quante: number) {
    // xyz = posizione, w = età da 0 a 1
    const stato = instancedArray(quante, 'vec4');
    const caso = (n: number) => hash(instanceIndex.add(n * 7919));
    const angolo = caso(1).mul(Math.PI * 2);
    const verso = vec3(cos(angolo), 0, sin(angolo));

    this.inizia = Fn(() => {
      stato.element(instanceIndex).assign(vecStato(verso, caso(3), caso));
    })().compute(quante);

    this.aggiorna = Fn(() => {
      const s = stato.element(instanceIndex);
      const eta = s.w.add(deltaTime.mul(mix(float(0.1), float(0.22), caso(2)))).fract();
      s.assign(vecStato(verso, eta, caso));
    })().compute(quante);

    const s = stato.toAttribute();
    const m = this.materiale;
    m.positionNode = s.xyz;
    m.scaleNode = vec2(CONFIG.prova.diametroParticelle).mul(mix(float(0.4), float(1.6), s.w));
    const bordo = smoothstep(0.5, 0.05, uv().sub(0.5).length());
    m.colorNode = vec3(6.2, 4.9, 3.4).mul(mix(float(0.75), float(1.15), hash(instanceIndex.add(11))));
    m.opacityNode = bordo.mul(smoothstep(0, 0.12, s.w)).mul(smoothstep(1, 0.45, s.w)).mul(0.1);
    m.transparent = true;
    m.depthWrite = false;

    this.oggetto = new THREE.Sprite(m);
    this.oggetto.count = quante;
    this.oggetto.frustumCulled = false;
    renderer.compute(this.inizia);
  }

  avanza(): void {
    this.renderer.compute(this.aggiorna);
  }

  libera(): void {
    this.oggetto.removeFromParent();
    this.materiale.dispose();
    this.inizia.dispose();
    this.aggiorna.dispose();
  }
}

type NodoNumero = THREE.Node<'float'>;
type NodoVettore = THREE.Node<'vec3'>;

/** Posizione lungo l'anello in base all'età: corre rasoterra, poi il bordo si arrotola verso l'alto. */
function vecStato(verso: NodoVettore, eta: NodoNumero, caso: (n: number) => NodoNumero) {
  const raggio = mix(float(5), float(22), eta.pow(0.6)).add(caso(4).sub(0.5).mul(5));
  const alto = eta.pow(2.2).mul(mix(float(2), float(9), caso(5))).add(0.25);
  return vec4(verso.mul(raggio).add(vec3(0, alto, 0)), eta);
}
