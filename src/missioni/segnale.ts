import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, float, Fn, max, mix, positionGeometry, select, smoothstep, uniform, varying, vec3, vec4 } from 'three/tsl';
import { CONFIG } from '../config';
import { insegui, limita } from '../physics/numeri';

/** Spicchi del cerchio. */
const N = 72;
const PARETE = 0;
const RIGA = 1;
const COLONNA = 2;
/** Più carichi del giallo dell'interfaccia: la luce del giorno li schiarisce. */
const GIALLO = '#ff9f14';
const VERDE = '#3fd06a';

export interface Meta {
  x: number;
  z: number;
  raggio: number;
}

/**
 * L'obiettivo nel mondo: un cerchio per terra con una parete di luce bassa, e una colonna che si vede da lontano.
 * Tutto in un disegno solo. Il materiale si crea una volta; poi cambiano solo i numeri.
 */
export class Segnale {
  readonly mesh: THREE.Mesh;
  private readonly tempo = uniform(0);
  private readonly centro = uniform(new THREE.Vector3());
  private readonly raggio = uniform(1);
  private readonly parete = uniform(1);
  /** Quanto si vede la colonna: sparisce quando ci si è sopra. */
  private readonly colonna = uniform(1);
  private readonly tinta = uniform(new THREE.Color(GIALLO));
  private readonly forza = uniform(1);
  /** Quota del suolo sotto ogni spicchio, rispetto al centro. */
  private readonly quote: THREE.BufferAttribute;
  private meta: Meta | null = null;
  private verde = 0;

  constructor() {
    const posti: number[] = [];
    const tipi: number[] = [];
    const indici: number[] = [];
    // position = coseno, seno, e 0 (sotto o dentro) o 1 (sopra o fuori)
    for (const tipo of [PARETE, RIGA]) {
      const base = tipi.length;
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * 2 * Math.PI;
        for (const v of [0, 1]) {
          posti.push(Math.cos(a), v, Math.sin(a));
          tipi.push(tipo);
        }
        if (i < N) indici.push(...[0, 1, 2, 1, 3, 2].map((k) => base + i * 2 + k));
      }
    }
    const base = tipi.length;
    for (const [x, v] of [[-1, 0], [1, 0], [-1, 1], [1, 1]] as const) {
      posti.push(x, v, 0);
      tipi.push(COLONNA);
    }
    indici.push(...[0, 1, 2, 1, 3, 2].map((k) => base + k));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(posti, 3));
    g.setAttribute('tipo', new THREE.Float32BufferAttribute(tipi, 1));
    g.setAttribute('suolo', (this.quote = new THREE.Float32BufferAttribute(new Float32Array(tipi.length), 1)));
    g.setIndex(indici);

    const c = CONFIG.missioni.segnale;
    const m = new THREE.MeshBasicNodeMaterial({ name: 'segnale', transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const tipo = attribute<'float'>('tipo', 'float');
    const suolo = attribute<'float'>('suolo', 'float');
    const p = positionGeometry;
    const { centro } = this;
    m.vertexNode = Fn(() => {
      const r = this.raggio;
      const parete = vec3(p.x.mul(r), suolo.add(p.y.mul(this.parete)), p.z.mul(r));
      // la riga per terra resta larga abbastanza da vedersi anche dall'alto
      const spessa = max(float(0.32), centro.distance(cameraPosition).mul(0.003));
      const riga = vec3(p.x, 0, p.z).mul(r.sub(p.y.mul(spessa))).add(vec3(0, suolo.add(0.14), 0));
      const verso = cameraPosition.sub(centro).mul(vec3(1, 0, 1));
      const lontano = verso.length();
      const fianco = vec3(verso.z, 0, verso.x.negate()).div(max(lontano, 0.01));
      const largo = max(float(c.largo), lontano.mul(c.lontano)).mul(0.5);
      const colonna = fianco.mul(p.x.mul(largo)).add(vec3(0, p.y.mul(c.alto), 0));
      const dove = select(tipo.greaterThan(1.5), colonna, select(tipo.greaterThan(0.5), riga, parete)).add(centro);
      return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(dove, 1));
    })();
    const q = varying(vec4(p, tipo), 'vSegnale');
    m.colorNode = this.tinta.mul(this.forza);
    m.opacityNode = Fn(() => {
      const alto = q.y;
      // onde di luce che salgono piano lungo la parete
      const onda = alto.mul(5).sub(this.tempo.mul(0.7)).fract().sub(0.5).abs().mul(2);
      const parete = alto.oneMinus().pow(1.8).mul(mix(float(0.38), float(0.62), onda));
      const colonna = q.x.abs().oneMinus().pow(1.4).mul(alto.oneMinus().pow(1.6)).mul(0.95).mul(this.colonna);
      return select(q.w.greaterThan(1.5), colonna, select(q.w.greaterThan(0.5), smoothstep(0, 0.12, alto).mul(smoothstep(1, 0.88, alto)).mul(0.9), parete)).clamp(0, 1);
    })();
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.name = 'segnale';
  }

  /** Posa il cerchio sul terreno, che può essere in pendenza. */
  private posa(m: Meta, quota: (x: number, z: number) => number): void {
    const centro = quota(m.x, m.z);
    this.centro.value.set(m.x, centro, m.z);
    this.raggio.value = m.raggio;
    const [parte, minimo, massimo] = CONFIG.missioni.segnale.parete as [number, number, number];
    this.parete.value = limita(m.raggio * parte, minimo, massimo);
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * 2 * Math.PI;
      const h = quota(m.x + Math.cos(a) * m.raggio, m.z + Math.sin(a) * m.raggio) - centro;
      for (const k of [0, 2 * (N + 1)]) for (const v of [0, 1]) this.quote.setX(k + i * 2 + v, h);
    }
    this.quote.needsUpdate = true;
  }

  /** `chi` = dov'è l'elicottero (o il carico che va posato); `giorno` da 0 a 1. */
  aggiorna(meta: Meta | null, chi: THREE.Vector3, quota: (x: number, z: number) => number, giorno: number, ora: number, dt: number): void {
    this.mesh.visible = meta !== null;
    if (!meta) {
      this.meta = null;
      return;
    }
    const era = this.meta;
    if (!era || era.raggio !== meta.raggio || Math.hypot(era.x - meta.x, era.z - meta.z) > 0.25) {
      if (!era || Math.hypot(era.x - meta.x, era.z - meta.z) > 5) this.verde = 0;
      this.meta = { x: meta.x, z: meta.z, raggio: meta.raggio };
      this.posa(meta, quota);
    }
    const c = CONFIG.missioni.segnale;
    const d = Math.hypot(chi.x - meta.x, chi.z - meta.z);
    this.verde = insegui(this.verde, d <= meta.raggio ? 1 : 0, 0.15, dt);
    this.tinta.value.set(GIALLO).lerp(new THREE.Color(VERDE), this.verde);
    const fine = Math.max(meta.raggio, 6);
    this.colonna.value = limita((d - fine) / (fine * 1.5), 0, 1);
    this.forza.value = c.notte + (c.giorno - c.notte) * giorno;
    this.tempo.value = ora % 1000;
  }
}
