import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, max, normalMap, positionGeometry, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { caso, gradino, rumore1 } from '../physics/numeri';

/** Come è fatta: corda intrecciata, fettuccia piatta delle cinghie, fune d'acciaio. */
export type Trama = 'intrecciata' | 'fettuccia' | 'acciaio';
const POSTO: Record<Trama, number> = { intrecciata: 0, fettuccia: 1, acciaio: 2 };
/** Metri di corda coperti da una ripetizione del disegno. */
const PASSO: Record<Trama, number> = { intrecciata: 0.22, fettuccia: 0.12, acciaio: 0.12 };

export interface Linea {
  /** Tre numeri per punto. */
  punti: ArrayLike<number>;
  trama: Trama;
  /** Metà larghezza e metà spessore, in metri. */
  largo: number;
  spesso: number;
  colore: THREE.Color;
  /** Anello chiuso. */
  chiusa?: boolean;
  /** Metri tolti alla fine: lì comincia il gancio. */
  taglia?: number;
  /** Quante sezioni tra un punto e l'altro. */
  fitta?: number;
  /** Cinghia molle: più sezioni solo nelle pieghe (al massimo `fitta`), e la fettuccia si posa di piatto. */
  molle?: boolean;
}

/** Coseno e seno di ogni punto attorno alla fune, per le funi a 6 e a 8 lati. */
const GIRI: Record<number, Float64Array> = Object.fromEntries([6, 8].map((lati) => [lati, Float64Array.from({ length: (lati + 1) * 2 }, (_, i) => (i % 2 ? Math.sin : Math.cos)((Math.floor(i / 2) / lati) * Math.PI * 2))]));

/** Piega, in radianti, che una cinghia molle fa tra una sezione e l'altra. */
const GRADINO = 0.2;

/** Disegno di tutte e tre le trame, una accanto all'altra: colore (alfa = ruvidità) e rilievo. */
function trame(): { colore: THREE.DataTexture; rilievo: THREE.DataTexture } {
  const [w, h] = [768, 256];
  const largo = w / 3;
  const alto = new Float32Array(w * h);
  const chiaro = new Float32Array(w * h);
  const ruvido = new Float32Array(w * h);
  const frac = (x: number) => x - Math.floor(x);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const quale = Math.floor(x / largo);
      const u = (x % largo) / largo;
      const v = y / h;
      const i = y * w + x;
      const grana = caso(i, 71) * 0.5 + rumore1(x * 0.4 + y * 97, 72) * 0.25 + 0.25;
      if (quale === 0) {
        // treccia: due famiglie di trefoli a spirale che si accavallano due a due
        const a = 8 * (u + 2 * v);
        const b = 8 * (u - 2 * v);
        const sopra = (((Math.floor(a) - Math.floor(b)) % 4) + 4) % 4 < 2;
        const [f, altro] = sopra ? [frac(a), frac(b)] : [frac(b), frac(a)];
        const gobba = Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2));
        // ogni trefolo si tuffa sotto quello che lo incrocia
        const tuffo = 0.75 + 0.25 * Math.sin(Math.PI * altro);
        const fibre = 0.5 + 0.5 * Math.sin(2 * Math.PI * (f * 6 + altro * 0.7));
        alto[i] = gobba * tuffo + fibre * 0.07;
        chiaro[i] = (0.42 + 0.58 * gobba ** 0.7 * tuffo) * (0.86 + 0.14 * fibre) * (0.86 + 0.28 * grana);
        // un trefolo scuro ogni otto: si vede la corda girare e scorrere
        if (sopra && ((Math.floor(a) % 8) + 8) % 8 === 0) chiaro[i]! *= 0.34;
        ruvido[i] = 0.86;
      } else if (quale === 1) {
        // fettuccia: spina di pesce fitta, bordi cuciti
        const spina = frac(v * 24 + Math.abs(u * 4 - Math.floor(u * 4) - 0.5) * 3);
        const filo = 0.5 + 0.5 * Math.cos(2 * Math.PI * u * 22);
        const bordo = gradino(Math.abs((u * 2) % 1 - 0.5), 0.4, 0.46);
        alto[i] = 0.35 * Math.sin(Math.PI * spina) + 0.3 * filo + 0.3 * bordo;
        chiaro[i] = (0.62 + 0.22 * Math.sin(Math.PI * spina) + 0.14 * filo) * (1 - 0.35 * bordo) * (0.88 + 0.24 * grana);
        ruvido[i] = 0.9;
      } else {
        const t = frac(6 * u + 3 * v);
        const gobba = Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
        const fili = 0.5 + 0.5 * Math.sin(2 * Math.PI * (t * 4 - v * 30));
        alto[i] = gobba + fili * 0.12;
        chiaro[i] = (0.35 + 0.65 * gobba) * (0.8 + 0.2 * fili) * (0.85 + 0.3 * grana);
        ruvido[i] = 0.42;
      }
    }
  }
  const c = new Uint8Array(w * h * 4);
  const r = new Uint8Array(w * h * 4);
  const profondo = [5, 2.2, 5];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const quale = Math.floor(x / largo);
      const lato = (d: number) => alto[y * w + quale * largo + ((((x % largo) + d) % largo) + largo) % largo]!;
      const su = (d: number) => alto[((y + d + h) % h) * w + x]!;
      const dx = (lato(1) - lato(-1)) * profondo[quale]!;
      const dy = (su(1) - su(-1)) * profondo[quale]!;
      const n = 1 / Math.hypot(dx, dy, 1);
      const g = Math.round(255 * Math.min(1, chiaro[i]!) ** (1 / 2.2));
      c.set([g, g, g, Math.round(255 * ruvido[i]!)], i * 4);
      r.set([127.5 - 127.5 * dx * n, 127.5 - 127.5 * dy * n, 127.5 + 127.5 * n, 255], i * 4);
    }
  }
  const crea = (dati: Uint8Array, spazio: string) => {
    const t = new THREE.DataTexture(dati, w, h);
    t.colorSpace = spazio as THREE.ColorSpace;
    t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  };
  return { colore: crea(c, THREE.SRGBColorSpace), rilievo: crea(r, THREE.NoColorSpace) };
}

let materiale: THREE.MeshStandardNodeMaterial | null = null;
/** Metri coperti da mezzo puntino dello schermo a un metro di distanza: una corda lontana non diventa mai più sottile di così. */
export const mezzoPuntino = uniform(0.0005);
const occhio = uniform(new THREE.Vector3());

function stoffa(): THREE.MeshStandardNodeMaterial {
  if (materiale) return materiale;
  const t = trame();
  const m = new THREE.MeshStandardNodeMaterial();
  const c = texture(t.colore, uv());
  const tinta = attribute<'vec4'>('tinta', 'vec4');
  m.colorNode = vec4(c.rgb.mul(tinta.rgb), 1);
  m.roughnessNode = c.a;
  m.metalnessNode = tinta.a;
  m.normalNode = normalMap(texture(t.rilievo, uv()), vec2(1, 1));
  const fuori = attribute<'vec3'>('fuori', 'vec3');
  const raggio = max(fuori.length(), 1e-4);
  const allarga = (lontano: THREE.Node<'float'>, minimo: number) => positionGeometry.add(fuori.mul(max(float(1), max(lontano.mul(mezzoPuntino).mul(1.1), float(minimo)).div(raggio))));
  m.positionNode = allarga(positionGeometry.sub(cameraPosition).length(), 0);
  // l'ombra di una corda di quattro centimetri è più sottile di un puntino della mappa delle ombre: si allarga quel che basta a vederla
  m.castShadowPositionNode = allarga(positionGeometry.sub(occhio).length(), 0.035);
  m.name = 'funi';
  void vec3;
  return (materiale = m);
}

/** Disegna quante funi si vuole con un solo disegno. Si riempie a ogni cambiamento con `inizia`, `stendi`, `finisci`. */
export class Funi {
  readonly mesh: THREE.Mesh;
  private readonly geometria = new THREE.BufferGeometry();
  private readonly pos: Float32Array;
  private readonly fuori: Float32Array;
  private readonly nor: Float32Array;
  private readonly uv: Float32Array;
  private readonly tinta: Float32Array;
  private readonly indici: Uint32Array;
  private v = 0;
  private i = 0;

  constructor(private readonly massimo: number) {
    this.pos = new Float32Array(massimo * 3);
    this.fuori = new Float32Array(massimo * 3);
    this.nor = new Float32Array(massimo * 3);
    this.uv = new Float32Array(massimo * 2);
    this.tinta = new Float32Array(massimo * 4);
    this.indici = new Uint32Array(massimo * 6);
    for (const [nome, dati, n] of [['position', this.pos, 3], ['fuori', this.fuori, 3], ['normal', this.nor, 3], ['uv', this.uv, 2], ['tinta', this.tinta, 4]] as const) {
      // niente DynamicDrawUsage: Three.js ricaricherebbe tutto lo spazio, anche quello vuoto, a ogni passata (ombre, immagine, riquadro)
      this.geometria.setAttribute(nome, new THREE.BufferAttribute(dati, n));
    }
    this.geometria.setIndex(new THREE.BufferAttribute(this.indici, 1));
    this.geometria.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(this.geometria, stoffa());
    this.mesh.name = 'funi';
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.visible = false;
  }

  static guarda(camera: THREE.PerspectiveCamera, altezza: number): void {
    mezzoPuntino.value = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.max(altezza, 1);
    occhio.value.copy(camera.position);
  }

  inizia(): void {
    this.v = this.i = 0;
  }

  /** Falso se non c'era più posto: la fune non si vede. */
  stendi(l: Linea): boolean {
    const n = l.punti.length / 3;
    const chiusa = l.chiusa ?? false;
    const fitta = l.fitta ?? 3;
    const punto = (i: number, k: number) => {
      const j = chiusa ? ((i % n) + n) % n : i;
      // oltre i capi la curva continua dritta
      if (j < 0) return 2 * l.punti[k]! - l.punti[3 + k]!;
      if (j >= n) return 2 * l.punti[(n - 1) * 3 + k]! - l.punti[(n - 2) * 3 + k]!;
      return l.punti[j * 3 + k]!;
    };
    const centri: THREE.Vector3[] = [];
    const tratti = chiusa ? n : n - 1;
    const verso = (i: number) => new THREE.Vector3(punto(i + 1, 0) - punto(i - 1, 0), punto(i + 1, 1) - punto(i - 1, 1), punto(i + 1, 2) - punto(i - 1, 2));
    for (let i = 0; i < tratti; i++) {
      const quante = l.molle ? THREE.MathUtils.clamp(Math.ceil(verso(i).angleTo(verso(i + 1)) / GRADINO), 1, fitta) : fitta;
      for (let s = 0; s < quante; s++) {
        const t = s / quante;
        const q = [0, 1, 2].map((k) => {
          const [a, b, c, d] = [punto(i - 1, k), punto(i, k), punto(i + 1, k), punto(i + 2, k)];
          return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
        });
        centri.push(new THREE.Vector3(q[0], q[1], q[2]));
      }
    }
    centri.push(new THREE.Vector3(punto(tratti, 0), punto(tratti, 1), punto(tratti, 2)));
    // il disegno si misura dal fondo: quando la corda si srotola, la trama esce dall'elicottero invece di allungarsi
    const dalFondo = new Array<number>(centri.length).fill(0);
    for (let i = centri.length - 2; i >= 0; i--) dalFondo[i] = dalFondo[i + 1]! + centri[i]!.distanceTo(centri[i + 1]!);
    const taglia = l.taglia ?? 0;
    if (taglia > 0) {
      while (centri.length > 2 && dalFondo[centri.length - 2]! < taglia) {
        centri.pop();
        dalFondo.pop();
      }
      const u = centri.length - 1;
      const resta = dalFondo[u - 1]! - dalFondo[u]!;
      if (resta > 1e-6) centri[u]!.lerp(centri[u - 1]!, THREE.MathUtils.clamp((taglia - dalFondo[u]!) / resta, 0, 0.999));
      dalFondo[u] = Math.max(taglia, dalFondo[u]!);
    }
    const lati = l.trama === 'fettuccia' ? 6 : 8;
    if (this.v + centri.length * (lati + 1) > this.massimo) return false;
    // senza oggetti nuovi nel giro più interno: sono decine di migliaia di punti
    const { pos, fuori, nor, tinta, indici } = this;
    const giro = GIRI[lati]!;
    const tangente = new THREE.Vector3();
    const x = new THREE.Vector3();
    const y = new THREE.Vector3();
    const piatta = new THREE.Vector3();
    const inizio = this.v;
    const posto = POSTO[l.trama];
    const metallo = l.trama === 'acciaio' ? 0.75 : 0;
    for (let i = 0; i < centri.length; i++) {
      const ultimo = centri.length - 1;
      tangente.copy(centri[Math.min(i + 1, ultimo)]!).sub(centri[Math.max(i - 1, 0)]!);
      if (chiusa && (i === 0 || i === ultimo)) tangente.copy(centri[1]!).sub(centri[ultimo - 1]!);
      if (tangente.lengthSq() < 1e-14) tangente.set(0, -1, 0);
      tangente.normalize();
      // la fettuccia resta con la faccia larga di piatto; le altre portano avanti la loro direzione senza avvitarsi
      if (i === 0) x.set(0, 1, 0).cross(tangente);
      if (l.molle && l.trama === 'fettuccia') {
        // molle si posa con la faccia larga verso l'alto, senza mai girarsi di colpo
        piatta.set(0, 1, 0).cross(tangente);
        if (piatta.dot(x) < 0) piatta.negate();
        x.lerp(piatta, 0.55 * piatta.length());
      }
      if (x.lengthSq() < 1e-4) x.set(1, 0, 0);
      x.addScaledVector(tangente, -x.dot(tangente)).normalize();
      y.copy(tangente).cross(x);
      const q = centri[i]!;
      for (let j = 0; j <= lati; j++) {
        const c = giro[j * 2]!;
        const s = giro[j * 2 + 1]!;
        const v = this.v++;
        const [cl, sl, cs, ss] = [c * l.largo, s * l.largo, c * l.spesso, s * l.spesso];
        const [mx, my, mz] = [x.x * cs + y.x * sl, x.y * cs + y.y * sl, x.z * cs + y.z * sl];
        const lungo = Math.sqrt(mx * mx + my * my + mz * mz);
        const w = v * 3;
        pos[w] = q.x;
        pos[w + 1] = q.y;
        pos[w + 2] = q.z;
        fuori[w] = x.x * cl + y.x * ss;
        fuori[w + 1] = x.y * cl + y.y * ss;
        fuori[w + 2] = x.z * cl + y.z * ss;
        nor[w] = mx / lungo;
        nor[w + 1] = my / lungo;
        nor[w + 2] = mz / lungo;
        this.uv[v * 2] = (posto + 0.004 + 0.992 * (j / lati)) / 3;
        this.uv[v * 2 + 1] = dalFondo[i]! / PASSO[l.trama];
        tinta[v * 4] = l.colore.r;
        tinta[v * 4 + 1] = l.colore.g;
        tinta[v * 4 + 2] = l.colore.b;
        tinta[v * 4 + 3] = metallo;
        if (i > 0 && j < lati) {
          const k = inizio + i * (lati + 1) + j;
          const p = k - lati - 1;
          indici[this.i++] = p;
          indici[this.i++] = p + 1;
          indici[this.i++] = k;
          indici[this.i++] = p + 1;
          indici[this.i++] = k + 1;
          indici[this.i++] = k;
        }
      }
    }
    return true;
  }

  finisci(): void {
    this.mesh.visible = this.i > 0;
    this.geometria.setDrawRange(0, this.i);
    for (const [nome, n] of [['position', 3], ['fuori', 3], ['normal', 3], ['uv', 2], ['tinta', 4]] as const) this.manda(this.geometria.getAttribute(nome) as THREE.BufferAttribute, this.v * n);
    this.manda(this.geometria.index!, this.i);
  }

  private manda(a: THREE.BufferAttribute, quanti: number): void {
    a.clearUpdateRanges();
    if (!quanti) return;
    a.addUpdateRange(0, quanti);
    a.needsUpdate = true;
  }
}
