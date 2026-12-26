import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cross, float, Fn, fwidth, hash, max, mix, normalLocal, positionWorld, property, screenCoordinate, smoothstep, texture, textureSize, transformNormalToView, uniform, uv, varying, vec2, vec3 } from 'three/tsl';
import { CONFIG } from '../config';
import { scarica } from '../core/errori';
import { leggiKtx2 } from '../core/glb';
import { STRATI, strato } from '../fx/ombre';
import { soffio } from '../fx/scia';
import type { Terna } from '../fx/tipi';
import type { MondoFisico, Ostacolo } from '../physics/mondo';
import { luceFaro } from './faro';
import { MaterialeOpaco } from './opaco';

/** Alberi e cespugli sparsi dal generatore: x, y, z, altezza; e il loro tipo. */
export interface Alberi {
  posti: Float32Array;
  tipi: Uint8Array;
}

interface Forma {
  nome: string;
  /** Lato della foto da lontano, in altezze della pianta. */
  lato: number;
  livelli: THREE.BufferGeometry[];
}

export interface Piante {
  forme: Forma[];
  rami: THREE.CompressedTexture;
  lontane: THREE.CompressedTexture;
  /** Da che parte guardano le foglie nelle foto da lontano. */
  verso: THREE.CompressedTexture;
}

export const FILE_PIANTE = ['mondo/piante.bin', 'mondo/piante-rami.ktx2', 'mondo/piante-lontane.ktx2', 'mondo/piante-verso.ktx2'] as const;

/** Per ogni tipo del generatore, le forme tra cui scegliere e quanto è largo tronco e chioma, in altezze (vedi `tools/piante/piante.py`); `grande` = ingrandimento rispetto all'altezza del generatore. */
const TIPI: { forme: number[]; tronco: number; chioma: number; grande: number }[] = [
  { forme: [0, 1], tronco: 0.018, chioma: 0.11, grande: 1.12 },
  { forme: [2, 3], tronco: 0.026, chioma: 0.2, grande: 1.35 },
  { forme: [4, 5], tronco: 0.022, chioma: 0.2, grande: 1.2 },
  { forme: [6], tronco: 0.03, chioma: 0.055, grande: 1.1 },
  { forme: [7], tronco: 0, chioma: 0, grande: 1.2 },
  { forme: [8], tronco: 0, chioma: 0, grande: 1.2 },
];
/** Lato dei quadrati in cui sono ordinati gli alberi, in metri, come in `tools/mondo/genera.py`. */
const CASELLA = 320;
/** Di quanto può girarsi la vista dal gancio, in radianti, prima di scegliere di nuovo gli alberi che inquadra. */
const SCARTO = 0.05;
/** Foto da lontano: giri, altezze dello sguardo in gradi, tessere per riga. */
const [GIRI, SGUARDI, PER_RIGA] = [8, [6, 38, 80] as const, 16];

type N1 = THREE.Node<'float'>;
type N2 = THREE.Node<'vec2'>;
type N3 = THREE.Node<'vec3'>;

export async function caricaPiante(renderer: THREE.WebGPURenderer, letto: (file: number) => (byte: number) => void): Promise<Piante> {
  const [dati, rami, lontane, verso] = await scarica('gli alberi', Promise.all([
    fetch(import.meta.env.BASE_URL + FILE_PIANTE[0]).then(async (r) => {
      if (!r.ok || !r.body) throw new Error(`${FILE_PIANTE[0]}: errore ${r.status}`);
      const b = await r.arrayBuffer();
      letto(0)(b.byteLength);
      return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    }),
    leggiKtx2(FILE_PIANTE[1], renderer, letto(1)),
    leggiKtx2(FILE_PIANTE[2], renderer, letto(2)),
    leggiKtx2(FILE_PIANTE[3], renderer, letto(3)),
  ]));
  const testa = new Uint32Array(dati, 0, 1)[0]!;
  const voci = JSON.parse(new TextDecoder().decode(new Uint8Array(dati, 4, testa))) as { nome: string; lato: number; livelli: [number, number][] }[];
  let da = 4 + testa;
  const forme = voci.map((v): Forma => ({
    nome: v.nome,
    lato: v.lato,
    livelli: v.livelli.map(([vertici, indici]) => {
      const q = new Int16Array(dati.slice(da, da + vertici * 16));
      da += vertici * 16;
      const i = new Uint16Array(dati.slice(da, da + indici * 2));
      da += indici * 2;
      return apri(q, i, vertici);
    }),
  }));
  for (const t of [rami, lontane, verso]) {
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
  }
  rami.anisotropy = 4;
  return { forme, rami, lontane, verso };
}

function apri(q: Int16Array, indici: Uint16Array, n: number): THREE.BufferGeometry {
  const [pos, nor, uvs, luce] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 2), new Float32Array(n * 2)];
  for (let i = 0; i < n; i++) {
    const k = i * 8;
    for (let j = 0; j < 3; j++) pos[i * 3 + j] = q[k + j]! / 20000;
    uvs.set([q[k + 4]! / 32767, q[k + 5]! / 32767], i * 2);
    luce.set([q[k + 3]! / 32767, q[k + 7]! / 32767], i * 2);
    // il verso della superficie sta in due byte: si riavvolge l'ottaedro
    const s = q[k + 6]! & 0xffff;
    let [x, z] = [((s & 255) / 255) * 2 - 1, ((s >> 8) / 255) * 2 - 1];
    const y = 1 - Math.abs(x) - Math.abs(z);
    if (y < 0) [x, z] = [(1 - Math.abs(z)) * Math.sign(x || 1), (1 - Math.abs(x)) * Math.sign(z || 1)];
    const l = Math.hypot(x, y, z);
    nor.set([x / l, y / l, z / l], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setAttribute('luce', new THREE.BufferAttribute(luce, 2));
  g.setIndex(new THREE.BufferAttribute(indici, 1));
  return g;
}

/** Bordo netto delle foglie, ammorbidito dai campioni in più dello schermo. Da lontano le foglie più sottili non spariscono. */
export const ritaglia = (alfa: N1, uvs: N2, t: THREE.Texture): N1 => {
  const punti = uvs.mul(vec2(textureSize(texture(t), 0) as unknown as N2));
  const lontano = max(fwidth(punti).length().log2(), 0);
  return Fn(() => {
    const a = alfa.mul(lontano.mul(0.22).add(1)).toVar();
    return a.sub(0.45).div(fwidth(a).max(0.08)).add(0.5).clamp();
  })() as unknown as N1;
};

/** Un mucchio di piante della stessa forma e dello stesso livello: un solo disegno. */
class Mucchio {
  readonly mesh: THREE.Mesh;
  quante = 0;
  private posto: THREE.InstancedBufferAttribute;
  private modo: THREE.InstancedBufferAttribute;

  constructor(private readonly forma: THREE.BufferGeometry, materiale: THREE.Material, nome: string, private capienza: number) {
    [this.posto, this.modo] = this.vettori();
    this.mesh = new THREE.Mesh(this.geometria(), materiale);
    this.mesh.name = nome;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
  }

  private vettori(): [THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute] {
    return [new THREE.InstancedBufferAttribute(new Float32Array(this.capienza * 4), 4), new THREE.InstancedBufferAttribute(new Float32Array(this.capienza * 4), 4)];
  }

  private geometria(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    for (const k of ['position', 'normal', 'uv', 'luce']) g.setAttribute(k, this.forma.getAttribute(k));
    g.setIndex(this.forma.getIndex());
    g.setAttribute('posto', this.posto);
    g.setAttribute('modo', this.modo);
    g.instanceCount = 0;
    return g;
  }

  metti(posti: Float32Array, i: number, giro: number, largo: number, seme: number): void {
    // oltre la capienza le più lontane restano foto: non succede, ma non deve rompere nulla
    if (this.quante >= this.capienza) return;
    const k = this.quante++ * 4;
    (this.posto.array as Float32Array).set([posti[i * 4]!, posti[i * 4 + 1]!, posti[i * 4 + 2]!, posti[i * 4 + 3]!], k);
    (this.modo.array as Float32Array).set([Math.sin(giro), Math.cos(giro), largo, seme], k);
  }

  fine(): void {
    this.mesh.visible = this.quante > 0;
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = this.quante;
    if (!this.quante) return;
    for (const a of [this.posto, this.modo]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.quante * 4);
      a.needsUpdate = true;
    }
  }
}

/** Boschi, alberi sparsi e cespugli: veri modelli da vicino, una foto ciascuno da lontano. */
export class Vegetazione {
  readonly gruppo = new THREE.Group();
  private readonly vicini: Mucchio[][];
  private readonly occhio = uniform(new THREE.Vector3(0, 1e6, 0));
  private readonly vento = uniform(new THREE.Vector3(3, 0, 0));
  private readonly tempo = uniform(0);
  private readonly versoSole = uniform(new THREE.Vector3(0, 1, 0));
  private readonly luceSole = uniform(1);
  private readonly inizio: Uint32Array;
  private readonly lato: number;
  /** Per ogni pianta: forma, giro, larghezza, seme. */
  private readonly forma: Uint8Array;
  private readonly modi: Float32Array;
  private readonly visto = new THREE.Matrix4();
  /** Come guardava la vista dal gancio quando si è scelto l'ultima volta. */
  private guardaGiu: { verso: THREE.Quaternion; da: THREE.Vector3; campo: number } | null = null;
  private readonly solidi = new Map<number, ReturnType<MondoFisico['aggiungi']>[]>();
  private dove = new THREE.Vector3(0, -1e6, 0);

  constructor(private readonly alberi: Alberi, private readonly piante: Piante, lato: number) {
    this.gruppo.name = 'vegetazione';
    const quante = alberi.tipi.length;
    this.lato = Math.ceil(lato / CASELLA);
    this.forma = new Uint8Array(quante);
    this.modi = new Float32Array(quante * 3);
    this.inizio = new Uint32Array(this.lato * this.lato + 1);
    for (let i = 0; i < quante; i++) {
      const caso = (k: number) => ((Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1 + 1) % 1;
      const { forme, grande } = TIPI[alberi.tipi[i]!]!;
      alberi.posti[i * 4 + 3]! *= grande;
      this.forma[i] = forme[Math.floor(caso(1) * forme.length)]!;
      this.modi.set([caso(2) * 2 * Math.PI, 0.82 + 0.4 * caso(3), caso(4)], i * 3);
      this.inizio[this.casella(alberi.posti[i * 4]!, alberi.posti[i * 4 + 2]!) + 1]!++;
    }
    for (let k = 0; k < this.lato * this.lato; k++) this.inizio[k + 1]! += this.inizio[k]!;
    const m = this.daVicino();
    this.vicini = piante.forme.map((f) => f.livelli.map((g, l) => {
      const o = new Mucchio(g, m, `${f.nome}-${l}`, l ? 2600 : 700);
      o.mesh.castShadow = true;
      this.gruppo.add(o.mesh);
      return o;
    }));
    this.gruppo.add(...this.daLontano(lato));
  }

  private casella(x: number, z: number): number {
    const c = Math.min(this.lato - 1, Math.max(0, Math.floor(x / CASELLA + this.lato / 2)));
    const r = Math.min(this.lato - 1, Math.max(0, Math.floor(z / CASELLA + this.lato / 2)));
    return r * this.lato + c;
  }

  /** Colore finale delle foglie: ogni pianta ha la sua sfumatura, e in controluce il sole le attraversa. */
  private foglie(m: MaterialeOpaco, colore: N3, seme: N1): void {
    const tinta = property('vec3', 'tintaFoglie');
    m.colorNode = Fn(() => {
      const caldo = mix(vec3(0.88, 0.95, 0.94), vec3(1.12, 1.04, 0.9), seme);
      tinta.assign(colore.mul(caldo).mul(seme.mul(7.13).fract().mul(0.35).add(0.82)).mul(CONFIG.piante.chiarezza));
      return tinta;
    })();
    const vista = positionWorld.sub(cameraPosition).normalize();
    const contro = max(vista.dot(this.versoSole), 0).pow(3).mul(this.luceSole).mul(CONFIG.piante.controluce);
    m.emissiveNode = tinta.mul(vec3(1.05, 1.1, 0.5).mul(contro).add(luceFaro(positionWorld)));
    m.roughnessNode = float(0.9);
    m.alphaToCoverage = true;
    m.envMapIntensity = 1.1;
    m.riflesso = 0.02;
  }

  /** Quanto una pianta a distanza `d` è già foto (1) o ancora modello (0): cambia a puntini, senza scatti. */
  private cambio(d: N1): N1 {
    const { lontano, passaggio } = CONFIG.piante;
    return smoothstep(lontano - passaggio, lontano, d) as N1;
  }

  private daVicino(): THREE.MeshStandardNodeMaterial {
    const m = new MaterialeOpaco({ name: 'piante', side: THREE.DoubleSide });
    const { rami } = this.piante;
    const [posto, modo, luce] = [attribute<'vec4'>('posto', 'vec4'), attribute<'vec4'>('modo', 'vec4'), attribute<'vec2'>('luce', 'vec2')];
    const gira = (v: N3): N3 => vec3(v.x.mul(modo.y).add(v.z.mul(modo.x)), v.y, v.z.mul(modo.y).sub(v.x.mul(modo.x))) as N3;
    m.positionNode = Fn(() => {
      const p = gira(attribute<'vec3'>('position', 'vec3') as N3).mul(vec3(modo.z, 1, modo.z)).mul(posto.w).toVar();
      // il tronco si piega appena, i rami di più, ognuno con il suo ritmo
      const forza = this.vento.length();
      const t = this.tempo.mul(1.1).add(modo.w.mul(40)).toVar();
      const onda = t.sin().mul(0.5).add(t.mul(2.3).add(p.x).sin().mul(0.3)).add(0.6);
      const trema = this.tempo.mul(6.5).add(p.x.mul(2.1)).add(p.y.mul(1.7)).add(p.z.mul(2.6)).sin().mul(0.035);
      const alto = p.y.div(posto.w).max(0);
      // sotto il rotore: chioma spinta via e rami che frustano
      const via = soffio(posto.xyz.add(vec3(0, p.y, 0)) as Terna).toVar();
      const sbatte = via.length().toVar();
      p.addAssign(vec3(via.x, 0, via.y).mul(onda.mul(0.35).add(0.75)).mul(alto.mul(alto)).mul(posto.w).mul(0.0034).mul(luce.y.mul(0.6).add(0.4)));
      p.addAssign(vec3(this.tempo.mul(17).add(p.x.mul(3.1)).add(p.y.mul(2.3)).sin(), this.tempo.mul(21).add(p.z.mul(2.7)).sin().mul(0.7), this.tempo.mul(19).add(p.y.mul(3.7)).sin()).mul(sbatte.mul(0.0062)).mul(luce.y));
      p.addAssign(vec3(this.vento.x, 0, this.vento.z).mul(onda.mul(alto.mul(alto)).mul(posto.w).mul(0.0022).mul(luce.y.mul(0.5).add(0.5))));
      p.addAssign(vec3(trema, trema.mul(0.6), trema.negate()).mul(luce.y).mul(forza.mul(0.12).min(1.4)));
      normalLocal.assign(gira(normalLocal).normalize());
      return p.add(posto.xyz);
    })();
    const foto = texture(rami, uv());
    const d = varying(posto.xyz.distance(this.occhio), 'vLontanoPianta') as unknown as N1;
    this.foglie(m, foto.rgb.mul(varying(luce.x, 'vLucePianta')) as N3, varying(modo.w, 'vSemePianta') as unknown as N1);
    m.normalNode = transformNormalToView(varying(normalLocal, 'vNormalePianta').normalize());
    const grana = hash(screenCoordinate.x.mul(1.37).add(screenCoordinate.y.mul(311.7)));
    m.opacityNode = ritaglia(foto.a as N1, uv() as N2, rami).mul(grana.greaterThanEqual(this.cambio(d)).toFloat());
    m.maskShadowNode = foto.a.greaterThan(0.4);
    return m;
  }

  /**
   * Un disegno per ogni quarto di mappa per lato: la scheda video scarta da sola le piante vicine e quelle minuscole.
   * Ogni foto ha accanto il verso delle foglie: la chioma prende luce e ombra come il modello. Girandoci attorno, da una foto
   * alla seguente si passa a puntini. Nella mappa delle ombre lontane la stessa carta guarda il sole.
   */
  private daLontano(lato: number): THREE.Mesh[] {
    const m = new MaterialeOpaco({ name: 'piante-lontane', side: THREE.DoubleSide });
    const { lontane, verso: versi, forme } = this.piante;
    const [posto, modo, quale] = [attribute<'vec4'>('posto', 'vec4'), attribute<'vec4'>('modo', 'vec4'), attribute<'vec2'>('quale', 'vec2')];
    const angolo = attribute<'vec3'>('position', 'vec3');
    const [tessera, altra, peso] = [property('vec2', 'tesseraPianta'), property('vec2', 'tesseraAltra'), property('float', 'pesoAltra')];
    const [assi, asseSu, asseFronte] = [property('vec3', 'destraPianta'), property('vec3', 'suPianta'), property('vec3', 'frontePianta')];
    const nitida = property('float', 'nitidezzaPianta');
    const orlo = angolo.xy.mul(0.985).add(0.5);
    /** Dove sta, nell'immagine, la foto presa dall'altezza `riga` e dal lato `giro`. */
    const foto = (riga: N1, giro: N1): N2 => {
      const x = quale.x.mul(GIRI * SGUARDI.length).add(riga.mul(GIRI)).add(giro.add(GIRI).mod(GIRI)).add(0.5).floor().toVar();
      return vec2(x.mod(PER_RIGA).add(orlo.x), x.div(PER_RIGA).floor().add(orlo.y.oneMinus())).div(PER_RIGA) as N2;
    };
    /** Da che lato si guarda la pianta, in passi da una foto all'altra. */
    const lati = (v: N3): N1 => v.x.atan(v.z).sub(modo.x).div((2 * Math.PI) / GIRI).add(GIRI * 2).mod(GIRI) as N1;
    const RAD = Math.PI / 180;
    m.positionNode = Fn(() => {
      const centro = posto.xyz.add(vec3(0, posto.w.mul(0.5), 0)).toVar();
      // la grandezza dipende dall'occhio vero (anche nella vista dal gancio), il cambio con i modelli da quello della telecamera principale
      const v = cameraPosition.sub(centro).toVar();
      const d = v.length().toVar();
      const piano = v.xz.length().max(0.001).toVar();
      const verso = vec3(v.x.div(piano), 0, v.z.div(piano)).toVar();
      const gradi = v.y.div(piano).atan().mul(180 / Math.PI).toVar();
      // tra un'altezza fotografata e l'altra la carta s'inclina a poco a poco
      const riga = smoothstep(14, 30, gradi).add(smoothstep(48, 70, gradi)).toVar();
      const alza = mix(mix(float(SGUARDI[0]), float(SGUARDI[1]), riga.min(1)), float(SGUARDI[2]), riga.sub(1).max(0)).mul(RAD).toVar();
      const destra = cross(vec3(0, 1, 0), verso).toVar();
      const su = vec3(0, alza.cos(), 0).sub(verso.mul(alza.sin())).toVar();
      assi.assign(destra);
      asseSu.assign(su);
      asseFronte.assign(verso.mul(alza.cos()).add(vec3(0, alza.sin(), 0)));
      const giro = lati(v as unknown as N3).toVar();
      const [r, g] = [riga.add(0.5).floor().toVar(), giro.add(0.5).floor().toVar()];
      const [dr, dg] = [riga.sub(r).toVar(), giro.sub(g).toVar()];
      const pesoGiro = smoothstep(0.3, 0.5, dg.abs()).mul(0.5).toVar();
      const diRiga = dr.abs().greaterThan(pesoGiro).toFloat().toVar();
      tessera.assign(foto(r as unknown as N1, g as unknown as N1));
      altra.assign(foto(r.add(dr.sign().mul(diRiga)) as unknown as N1, g.add(dg.sign().mul(diRiga.oneMinus())) as unknown as N1));
      peso.assign(mix(pesoGiro, dr.abs(), diRiga));
      const lato = posto.w.mul(quale.y).toVar();
      nitida.assign(d.div(lato).mul(CONFIG.piante.nitidezza).log2().clamp(0, 4.5));
      const siVede = this.cambio(posto.xyz.distance(this.occhio) as N1).greaterThan(0.001).and(posto.w.div(d).greaterThan(CONFIG.piante.minuscola));
      const p = centro.add(destra.mul(angolo.x).mul(modo.y).add(su.mul(angolo.y)).mul(lato));
      // quelle da non disegnare si schiacciano in un punto
      return siVede.select(p, centro);
    })();
    m.castShadowPositionNode = Fn(() => {
      const centro = posto.xyz.add(vec3(0, posto.w.mul(0.5), 0)).toVar();
      const s = this.versoSole;
      const piano = s.xz.length().max(0.001).toVar();
      const destra = vec3(s.z.div(piano), 0, s.x.div(piano).negate()).toVar();
      const su = s.cross(destra).toVar();
      const alto = s.y.div(piano).atan().div(RAD).toVar();
      tessera.assign(foto(alto.greaterThan(22).toFloat().add(alto.greaterThan(59).toFloat()) as unknown as N1, lati(s as unknown as N3).add(0.5).floor() as unknown as N1));
      // più vicino l'ombra la fa già il modello; più lontano la mappa finisce
      const d = posto.xyz.distance(this.occhio).toVar();
      const siVede = d.greaterThan(CONFIG.piante.lontano).and(d.lessThan(CONFIG.ombre.areaLarga)).and(posto.w.greaterThan(1.2));
      return siVede.select(centro.add(destra.mul(angolo.x).mul(modo.y).add(su.mul(angolo.y)).mul(posto.w.mul(quale.y))), centro);
    })();
    const mia = varying(tessera, 'vTessera') as unknown as N2;
    m.maskShadowNode = texture(lontane, mia).level(float(1)).a.greaterThan(0.4);
    const grana = hash(screenCoordinate.x.mul(1.37).add(screenCoordinate.y.mul(311.7)));
    const sorte = hash(screenCoordinate.x.mul(2.71).add(screenCoordinate.y.mul(173.3)).add(9));
    const uvs = sorte.lessThan(varying(peso, 'vPesoAltra') as unknown as N1).select(varying(altra, 'vAltra') as unknown as N2, mia) as unknown as N2;
    const livello = varying(nitida, 'vNitida') as unknown as N1;
    const colore = texture(lontane, uvs).level(livello);
    this.foglie(m, colore.rgb.mul(CONFIG.piante.lontaneChiare) as N3, varying(modo.z, 'vSemeLontana') as unknown as N1);
    const n = texture(versi, uvs).level(livello.sub(1).max(0)).xyz.mul(2).sub(1);
    m.normalNode = transformNormalToView((varying(assi, 'vDestraPianta') as unknown as N3).mul(n.x).add((varying(asseSu, 'vSuPianta') as unknown as N3).mul(n.y)).add((varying(asseFronte, 'vFrontePianta') as unknown as N3).mul(n.z)).normalize());
    const cambia = this.cambio(varying(posto.xyz.distance(this.occhio), 'vLontanaPianta') as unknown as N1);
    const a = colore.a.mul(livello.mul(0.16).add(1));
    m.opacityNode = a.sub(0.42).div(fwidth(a).max(0.1)).add(0.5).clamp().mul(grana.lessThan(cambia).toFloat());

    const base = new THREE.PlaneGeometry(1, 1);
    const quarti = 4;
    const gruppi: number[][] = Array.from({ length: quarti * quarti }, () => []);
    const { posti, tipi } = this.alberi;
    for (let i = 0; i < tipi.length; i++) {
      const q = (v: number) => Math.min(quarti - 1, Math.max(0, Math.floor((v / lato + 0.5) * quarti)));
      gruppi[q(posti[i * 4 + 2]!) * quarti + q(posti[i * 4]!)]!.push(i);
    }
    return gruppi.filter((g) => g.length).map((lista) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', base.getAttribute('position'));
      g.setIndex(base.getIndex());
      const [a, b, c] = [new Float32Array(lista.length * 4), new Float32Array(lista.length * 4), new Float32Array(lista.length * 2)];
      const scatola = new THREE.Box3();
      lista.forEach((i, k) => {
        a.set(posti.subarray(i * 4, i * 4 + 4), k * 4);
        b.set([this.modi[i * 3]!, this.modi[i * 3 + 1]!, this.modi[i * 3 + 2]!, 0], k * 4);
        c.set([this.forma[i]!, forme[this.forma[i]!]!.lato], k * 2);
        scatola.expandByPoint(new THREE.Vector3(posti[i * 4]!, posti[i * 4 + 1]!, posti[i * 4 + 2]!));
      });
      g.setAttribute('posto', new THREE.InstancedBufferAttribute(a, 4));
      g.setAttribute('modo', new THREE.InstancedBufferAttribute(b, 4));
      g.setAttribute('quale', new THREE.InstancedBufferAttribute(c, 2));
      g.instanceCount = lista.length;
      g.boundingSphere = scatola.getBoundingSphere(new THREE.Sphere());
      g.boundingSphere.radius += 30;
      const o = new THREE.Mesh(g, m);
      o.name = 'piante-lontane';
      o.receiveShadow = false;
      // la loro ombra serve solo nella mappa lontana
      o.castShadow = true;
      strato(o, STRATI.carteAlberi);
      return o;
    });
  }

  /** La vista dal gancio si è accesa, spenta o girata abbastanza da scegliere di nuovo? Il gancio dondola sempre un po'. */
  private girata(giu: THREE.PerspectiveCamera | null): boolean {
    const g = this.guardaGiu;
    if (!giu || !g) return !!giu !== !!g;
    return giu.quaternion.angleTo(g.verso) + Math.abs(giu.fov - g.campo) * 0.012 > SCARTO || giu.position.distanceTo(g.da) > 2;
  }

  aggiorna(camera: THREE.PerspectiveCamera, giu: THREE.PerspectiveCamera | null, vento: THREE.Vector3, tempo: number, sole: THREE.DirectionalLight, versoSole: THREE.Vector3): void {
    this.vento.value.lerp(vento, 0.05);
    this.tempo.value = tempo % 4096;
    this.versoSole.value.copy(versoSole);
    this.luceSole.value = sole.intensity;
    // si riscelgono solo quando la telecamera si è mossa davvero
    const adesso = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const p = camera.position;
    const spostata = p.distanceTo(this.occhio.value as THREE.Vector3) > 0.4;
    if (!spostata && !this.girata(giu) && adesso.elements.every((v, i) => Math.abs(v - this.visto.elements[i]!) < (i === 12 || i === 13 || i === 14 ? 1.5 : 0.006))) return;
    this.visto.copy(adesso);
    (this.occhio.value as THREE.Vector3).copy(p);
    const lati = (m: THREE.Matrix4) => new THREE.Frustum().setFromProjectionMatrix(m).planes.slice(0, 4);
    const piani = lati(adesso);
    // la vista dal gancio, dall'alto, guarda alberi che alla telecamera grande restano fuori dallo schermo
    const sotto = giu && lati(new THREE.Matrix4().multiplyMatrices(giu.projectionMatrix, giu.matrixWorldInverse));
    this.guardaGiu = giu && { verso: giu.quaternion.clone(), da: giu.position.clone(), campo: giu.fov };
    const { vicino, lontano } = CONFIG.piante;
    const { posti } = this.alberi;
    for (const f of this.vicini) for (const l of f) l.quante = 0;
    const q = (v: number) => Math.min(this.lato - 1, Math.max(0, Math.floor(v / CASELLA + this.lato / 2)));
    for (let r = q(p.z - lontano); r <= q(p.z + lontano); r++) {
      for (let c = q(p.x - lontano); c <= q(p.x + lontano); c++) {
        const k = r * this.lato + c;
        for (let i = this.inizio[k]!; i < this.inizio[k + 1]!; i++) {
          const [x, y, z, alto] = [posti[i * 4]!, posti[i * 4 + 1]!, posti[i * 4 + 2]!, posti[i * 4 + 3]!];
          const d = Math.hypot(x - p.x, y - p.y, z - p.z);
          if (d >= lontano) continue;
          // fuori dallo sguardo si tengono solo quelle la cui ombra può entrarci
          if (d > 60) {
            const [my, raggio] = [y + alto / 2, alto * 1.4];
            const fuori = (quali: THREE.Plane[], quanto: number) => quali.some((n) => n.normal.x * x + n.normal.y * my + n.normal.z * z + n.constant < -quanto);
            if (fuori(piani, raggio) && (!sotto || fuori(sotto, raggio + 2 + d * SCARTO))) continue;
          }
          const f = this.vicini[this.forma[i]!]!;
          // i cespugli sono piccoli: il modello leggero basta molto prima
          const soglia = alto < 3 ? vicino * 0.5 : vicino;
          f[d < soglia ? 0 : 1]!.metti(posti, i, this.modi[i * 3]!, this.modi[i * 3 + 1]!, this.modi[i * 3 + 2]!);
        }
      }
    }
    for (const f of this.vicini) for (const l of f) l.fine();
  }

  /** Tronchi e chiome solidi solo attorno all'elicottero. */
  solide(mondo: MondoFisico, p: THREE.Vector3): void {
    const { solidi: raggio } = CONFIG.piante;
    if (Math.hypot(p.x - this.dove.x, p.z - this.dove.z) < raggio * 0.25) return;
    this.dove.copy(p);
    const { posti, tipi } = this.alberi;
    for (const [i, c] of this.solidi) {
      if (Math.hypot(posti[i * 4]! - p.x, posti[i * 4 + 2]! - p.z) < raggio * 1.3) continue;
      c.forEach((o) => mondo.togli(o));
      this.solidi.delete(i);
    }
    const q = (v: number) => Math.min(this.lato - 1, Math.max(0, Math.floor(v / CASELLA + this.lato / 2)));
    for (let r = q(p.z - raggio); r <= q(p.z + raggio); r++) {
      for (let c = q(p.x - raggio); c <= q(p.x + raggio); c++) {
        const k = r * this.lato + c;
        for (let i = this.inizio[k]!; i < this.inizio[k + 1]!; i++) {
          if (this.solidi.has(i) || Math.hypot(posti[i * 4]! - p.x, posti[i * 4 + 2]! - p.z) > raggio) continue;
          const ostacoli = this.ostacoli(posti[i * 4]!, posti[i * 4 + 1]!, posti[i * 4 + 2]!, posti[i * 4 + 3]!, tipi[i]!);
          if (ostacoli.length) this.solidi.set(i, ostacoli.map((o) => mondo.aggiungi(o)));
        }
      }
    }
  }

  private ostacoli(x: number, y: number, z: number, alto: number, tipo: number): Ostacolo[] {
    const t = TIPI[tipo]!;
    if (!t.tronco) return [];
    // solo la parte interna della chioma: sfiorare le punte dei rami non rompe le pale
    const [da, a] = tipo === 0 ? [0.12, 0.8] : tipo === 3 ? [0.05, 0.9] : [0.42, 0.88];
    return [
      { forma: 'cilindro', x, y: y + alto * 0.25, z, raggio: t.tronco * alto, mezzaAltezza: alto * 0.25 },
      { forma: 'cilindro', x, y: y + (alto * (da + a)) / 2, z, raggio: t.chioma * alto * 0.75, mezzaAltezza: (alto * (a - da)) / 2 },
    ];
  }
}

