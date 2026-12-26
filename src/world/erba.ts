import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, max, mix, normalLocal, positionWorld, property, smoothstep, texture, transformNormalToView, uniform, uv, varying, vec3, Fn } from 'three/tsl';
import { CONFIG } from '../config';
import { onda as ondaScia, raso } from '../fx/scia';
import type { Coppia } from '../fx/tipi';
import type { Ostacolo } from '../physics/mondo';
import { luceFaro } from './faro';
import { MaterialeOpaco } from './opaco';
import { ritaglia } from './piante';
import type { Rilievo } from './rilievo';
import type { Suolo } from './suolo';

/** Tessere dei ciuffi in `piante-rami.ktx2` (vedi `tools/piante/piante.py`). */
const [CIUFFO, CIUFFO2, SPIGHE] = [10, 11, 15];
/** Quando l'erba si dirada, quanti ciuffi alla volta si stanno accorciando (0,1 = uno su dieci). */
const SFUMA = 0.1;
/** Lato di una zolla in metri e di un quadratino della griglia dei pavimenti. */
const ZOLLA = 6;
const MAGLIA = 4;
/** Zolle che ricrescono in un fotogramma: sono oltre il bordo dove l'erba si vede, e farne diciassette insieme faceva uno scatto ogni sei metri. */
const PER_VOLTA = 4;
/** Oltre queste, ci si è spostati di colpo: si rifà tutto subito. */
const TROPPE = 90;

/** Dove sotto l'erba c'è cemento, asfalto o un muro. */
export class Pavimenti {
  private readonly triangoli = new Map<number, number[]>();
  private readonly scatole = new Map<number, Ostacolo[]>();

  private static chiave = (x: number, z: number): number => (Math.floor(x / MAGLIA) + 4096) * 8192 + Math.floor(z / MAGLIA) + 4096;

  private static per<T>(m: Map<number, T[]>, x0: number, x1: number, z0: number, z1: number, v: T[]): void {
    for (let x = Math.floor(x0 / MAGLIA); x <= Math.floor(x1 / MAGLIA); x++) {
      for (let z = Math.floor(z0 / MAGLIA); z <= Math.floor(z1 / MAGLIA); z++) {
        const k = (x + 4096) * 8192 + z + 4096;
        const c = m.get(k);
        if (c) c.push(...v);
        else m.set(k, [...v]);
      }
    }
  }

  pavimento(g: THREE.BufferGeometry): void {
    const p = g.getAttribute('position');
    const i = g.getIndex();
    const quanti = i ? i.count : p.count;
    for (let t = 0; t < quanti; t += 3) {
      const v = [0, 1, 2].flatMap((k) => {
        const j = i ? i.getX(t + k) : t + k;
        return [p.getX(j), p.getZ(j)];
      }) as [number, number, number, number, number, number];
      const area = (v[2] - v[0]) * (v[5] - v[1]) - (v[4] - v[0]) * (v[3] - v[1]);
      if (Math.abs(area) < 0.02) continue;
      Pavimenti.per(this.triangoli, Math.min(v[0], v[2], v[4]), Math.max(v[0], v[2], v[4]), Math.min(v[1], v[3], v[5]), Math.max(v[1], v[3], v[5]), v);
    }
  }

  ostacolo(o: Ostacolo): void {
    const r = o.forma === 'cilindro' ? o.raggio : Math.hypot(o.mezzi[0], o.mezzi[2]);
    Pavimenti.per(this.scatole, o.x - r, o.x + r, o.z - r, o.z + r, [o]);
  }

  /** Il punto è coperto da un pavimento o da un edificio, con un margine di `orlo` metri per gli edifici. */
  coperto(x: number, z: number, orlo = 0.25): boolean {
    const k = Pavimenti.chiave(x, z);
    const t = this.triangoli.get(k);
    if (t) {
      for (let i = 0; i < t.length; i += 6) {
        const lato = (a: number, b: number) => (t[i + b]! - t[i + a]!) * (z - t[i + a + 1]!) - (t[i + b + 1]! - t[i + a + 1]!) * (x - t[i + a]!);
        const [p, q, r] = [lato(0, 2), lato(2, 4), lato(4, 0)];
        if ((p >= 0 && q >= 0 && r >= 0) || (p <= 0 && q <= 0 && r <= 0)) return true;
      }
    }
    return (this.scatole.get(k) ?? []).some((o) => {
      const [dx, dz] = [x - o.x, z - o.z];
      if (o.forma === 'cilindro') return Math.hypot(dx, dz) < o.raggio + orlo;
      const [s, c] = [Math.sin(o.giro ?? 0), Math.cos(o.giro ?? 0)];
      return Math.abs(dx * c - dz * s) < o.mezzi[0] + orlo && Math.abs(dx * s + dz * c) < o.mezzi[2] + orlo;
    });
  }
}

/** Ciuffi d'erba veri attorno alla telecamera: le zolle che restano indietro ricrescono davanti. */
export class Erba {
  readonly mesh: THREE.Mesh;
  private readonly occhio = uniform(new THREE.Vector3());
  private readonly vento = uniform(new THREE.Vector3(3, 0, 0));
  private readonly tempo = uniform(0);
  private readonly versoSole = uniform(new THREE.Vector3(0, 1, 0));
  private readonly luceSole = uniform(1);
  /** Quanta erba disegnare, da 0 a 1. */
  private readonly quanta = uniform(1);
  private readonly posto: THREE.InstancedBufferAttribute;
  private readonly modo: THREE.InstancedBufferAttribute;
  private readonly zolle: { x: number; z: number }[];
  private readonly lato: number;
  private readonly perZolla: number;

  constructor(rami: THREE.Texture, private readonly rilievo: Rilievo, private readonly suolo: Suolo, private readonly pavimenti: Pavimenti) {
    const c = CONFIG.erba;
    this.lato = Math.ceil((c.raggio * 2) / ZOLLA) + 1;
    this.perZolla = Math.round((ZOLLA / c.distanza) ** 2);
    this.zolle = Array.from({ length: this.lato * this.lato }, () => ({ x: NaN, z: NaN }));
    const quanti = this.zolle.length * this.perZolla;
    this.posto = new THREE.InstancedBufferAttribute(new Float32Array(quanti * 4), 4);
    this.modo = new THREE.InstancedBufferAttribute(new Float32Array(quanti * 4), 4);
    const g = new THREE.InstancedBufferGeometry();
    const f = Erba.ciuffo();
    for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, f.getAttribute(k));
    g.setIndex(f.getIndex());
    g.setAttribute('posto', this.posto);
    g.setAttribute('modo', this.modo);
    g.instanceCount = quanti;
    this.mesh = new THREE.Mesh(g, this.materiale(rami));
    this.mesh.name = 'erba';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
  }

  /** Tre foglietti incrociati, un po' aperti in alto. */
  private static ciuffo(): THREE.BufferGeometry {
    const [pos, uvs, ind]: [number[], number[], number[]] = [[], [], []];
    for (let j = 0; j < 3; j++) {
      const a = (j / 3) * Math.PI;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const apre = 0.14;
      for (const [x, y] of [[-0.5, 0], [0.5, 0], [-0.5, 1], [0.5, 1]] as const) {
        pos.push(x * c + y * apre * -s, y, x * s + y * apre * c);
        uvs.push(x + 0.5, y);
      }
      ind.push(j * 4, j * 4 + 1, j * 4 + 3, j * 4, j * 4 + 3, j * 4 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(ind);
    return g;
  }

  private materiale(rami: THREE.Texture): MaterialeOpaco {
    const m = new MaterialeOpaco({ name: 'erba', side: THREE.DoubleSide });
    m.riflesso = 0.04;
    // posto: x, y, z, altezza (0 = niente); modo: giro, larghezza, tessera, sfumatura
    const [posto, modo] = [attribute<'vec4'>('posto', 'vec4'), attribute<'vec4'>('modo', 'vec4')];
    m.positionNode = Fn(() => {
      const p = attribute<'vec3'>('position', 'vec3').toVar();
      const d = posto.xz.distance(this.occhio.xz);
      const r = CONFIG.erba.raggio;
      const alto = posto.w.mul(smoothstep(r, r * 0.7, d)).mul(smoothstep(this.quanta, this.quanta.sub(SFUMA), modo.w)).toVar();
      const [s, c] = [modo.x.sin(), modo.x.cos()];
      // dritto dall'alto i foglietti si vedono di taglio e sembrano asterischi: svaniscono, e resta il prato disegnato
      const sguardo = cameraPosition.sub(posto.xyz).toVar();
      const diTaglio = smoothstep(0.6, 0.85, sguardo.y.div(sguardo.length())).mul(smoothstep(3, 9, sguardo.length())).oneMinus().toVar();
      alto.mulAssign(diTaglio);
      // un ciuffo senza altezza non deve avere nemmeno larghezza: resterebbe steso piatto, come una stella
      const largo = modo.y.mul(diTaglio).mul(alto.greaterThan(0.005).toFloat());
      const q = vec3(p.x.mul(c).add(p.z.mul(s)).mul(largo), p.y.mul(alto), p.z.mul(c).sub(p.x.mul(s)).mul(largo)).toVar();
      const onda = this.tempo.mul(2.1).add(posto.x.mul(0.35)).add(posto.z.mul(0.22)).sin().mul(0.5).add(this.tempo.mul(5.3).add(posto.x.mul(1.9)).sin().mul(0.18)).add(0.6);
      q.addAssign(vec3(this.vento.x, 0, this.vento.z).mul(onda.mul(p.y).mul(alto).mul(0.035)));
      // sotto il rotore si stende verso l'esterno, a onde che corrono via
      const via = raso(posto.xz as Coppia).toVar();
      const forte = via.length().toVar();
      const piega = smoothstep(0.5, 17, forte).mul(1.02).mul(ondaScia(posto.xz as Coppia, 3.4, 9).mul(0.2).add(0.86).add(this.tempo.mul(23).add(posto.x.mul(5)).sin().mul(0.09))).toVar();
      const lungo = p.y.mul(alto).toVar();
      q.addAssign(vec3(via.x, 0, via.y).div(forte.max(0.01)).mul(piega.sin().mul(lungo)));
      q.y.subAssign(lungo.mul(piega.cos().oneMinus()));
      normalLocal.assign(vec3(0, 1, 0));
      return q.add(posto.xyz);
    })();
    const tessera = varying(vec3(modo.z.mod(4), modo.z.div(4).floor(), modo.w.mul(7.7).fract()), 'vCiuffo');
    // margine: la tessera ha un bordo vuoto
    const uvs = uv().mul(0.965).add(0.017);
    const dove = tessera.xy.add(uvs.mul(vec3(1, -1, 0).xy).add(vec3(0, 1, 0).xy)).div(4);
    const foto = texture(rami, dove);
    const tinta = property('vec3', 'tintaErba');
    m.colorNode = Fn(() => {
      // alla base si confonde con il prato
      const luce = mix(float(0.45), float(1.05), smoothstep(0, 0.6, uv().y));
      tinta.assign(foto.rgb.mul(luce).mul(mix(vec3(0.85, 0.95, 0.8), vec3(1.15, 1.05, 0.85), tessera.z)).mul(CONFIG.erba.chiarezza));
      return tinta;
    })();
    const contro = max(positionWorld.sub(cameraPosition).normalize().dot(this.versoSole), 0).pow(3).mul(this.luceSole).mul(0.08);
    m.emissiveNode = tinta.mul(vec3(1.05, 1.1, 0.5).mul(contro).add(luceFaro(positionWorld)));
    m.normalNode = transformNormalToView(vec3(0, 1, 0));
    m.roughnessNode = float(0.9);
    m.alphaToCoverage = true;
    m.opacityNode = ritaglia(foto.a as THREE.Node<'float'>, dove as THREE.Node<'vec2'>, rami);
    return m;
  }

  /** Che ciuffo cresce qui: altezza (0 = niente) e tessera. */
  private cresce(x: number, z: number, caso: number, altro: number): [number, number] {
    const { suolo, pavimenti } = this;
    if (suolo.materiale(x, z) !== 'erba' || suolo.strada(x, z) < 6.5) return [0, 0];
    // sul fondo del mare e sulla battigia non cresce
    if (this.rilievo.altezza(x, z) < 0.6) return [0, 0];
    const campo = suolo.campo(x, z);
    if (campo === 'arato') return [0, 0];
    if (pavimenti.coperto(x, z)) return [0, 0];
    if (campo === 'grano') return [0.55 + 0.25 * caso, SPIGHE];
    if (campo === 'medica') return altro < 0.55 ? [0.16 + 0.12 * caso, CIUFFO2] : [0, 0];
    // nei prati rasati attorno a piste e piazzole l'erba è corta e rada
    const corto = suolo.curato(x, z);
    if (corto) return altro < 0.35 ? [0.09 + 0.06 * caso, CIUFFO2] : [0, 0];
    return altro < 0.72 ? [0.2 + 0.42 * caso * caso, altro < 0.1 ? SPIGHE : altro < 0.4 ? CIUFFO : CIUFFO2] : [0, 0];
  }

  private semina(k: number, zx: number, zz: number): void {
    const { perZolla } = this;
    const riga = Math.round(Math.sqrt(perZolla));
    let h = Math.imul(zx * 73856093, 1) ^ Math.imul(zz * 19349663, 1);
    const caso = () => {
      h = Math.imul(h ^ (h >>> 15), 2246822519) + 0x9e3779b9;
      return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
    };
    const [p, m] = [this.posto.array as Float32Array, this.modo.array as Float32Array];
    for (let i = 0; i < perZolla; i++) {
      const j = (k * perZolla + i) * 4;
      const x = (zx + ((i % riga) + caso()) / riga) * ZOLLA;
      const z = (zz + (Math.floor(i / riga) + caso()) / riga) * ZOLLA;
      const [alto, tessera] = this.cresce(x, z, caso(), caso());
      p[j] = x;
      p[j + 1] = alto ? this.rilievo.altezza(x, z) - 0.03 : 0;
      p[j + 2] = z;
      p[j + 3] = alto;
      m[j] = caso() * 6.283;
      m[j + 1] = 0.35 + alto * 0.75;
      m[j + 2] = tessera;
      m[j + 3] = caso();
    }
  }

  /** `quanta` = da 0 a 1, meno sui dispositivi in affanno. */
  aggiorna(camera: THREE.Vector3, vento: THREE.Vector3, tempo: number, sole: THREE.DirectionalLight, versoSole: THREE.Vector3, quanta: number): void {
    const alto = camera.y - this.rilievo.altezza(camera.x, camera.z);
    this.mesh.visible = alto < CONFIG.erba.raggio * 0.9;
    // da più in alto non si vede, ma cresce già: scendendo si trova pronta
    if (alto > CONFIG.erba.raggio * 2) return;
    this.occhio.value.copy(camera);
    this.vento.value.lerp(vento, 0.05);
    this.tempo.value = tempo % 4096;
    this.versoSole.value.copy(versoSole);
    this.luceSole.value = sole.intensity;
    // chi è di troppo si accorcia fino a sparire, invece di spegnersi di colpo
    this.quanta.value = quanta * (1 + SFUMA);
    const [cx, cz] = [Math.round(camera.x / ZOLLA), Math.round(camera.z / ZOLLA)];
    const mezzo = Math.floor(this.lato / 2);
    const nuove: { k: number; x: number; z: number; d: number }[] = [];
    for (let i = -mezzo; i < this.lato - mezzo; i++) {
      for (let j = -mezzo; j < this.lato - mezzo; j++) {
        const [x, z] = [cx + i, cz + j];
        // ogni zolla del mondo ha un posto fisso nella memoria: si riscrivono solo quelle nuove
        const k = (((x % this.lato) + this.lato) % this.lato) * this.lato + (((z % this.lato) + this.lato) % this.lato);
        const o = this.zolle[k]!;
        if (o.x !== x || o.z !== z) nuove.push({ k, x, z, d: Math.hypot(x * ZOLLA - camera.x, z * ZOLLA - camera.z) });
      }
    }
    if (!nuove.length) return;
    // prima le più vicine; se restano indietro se ne fanno di più
    const subito = nuove.length > TROPPE && this.mesh.visible;
    if (!subito) nuove.sort((a, b) => a.d - b.d).splice(Math.min(PER_VOLTA * 3, Math.max(PER_VOLTA, Math.ceil(nuove.length / 6))));
    for (const { k, x, z } of nuove) {
      const o = this.zolle[k]!;
      o.x = x;
      o.z = z;
      this.semina(k, x, z);
    }
    const n = this.perZolla * 4;
    for (const a of [this.posto, this.modo]) {
      a.clearUpdateRanges();
      if (!subito) for (const { k } of nuove) a.addUpdateRange(k * n, n);
      a.needsUpdate = true;
    }
  }
}
