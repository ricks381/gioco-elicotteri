import * as THREE from 'three/webgpu';
import {
  attribute, cameraPosition, cameraProjectionMatrix, cameraProjectionMatrixInverse, cameraViewMatrix, cameraWorldMatrix, float, Fn, If, Loop, mix, screenCoordinate, screenUV, smoothstep, texture, texture3D, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { CONFIG } from '../config';
import { scarica } from '../core/errori';
import { gradino } from '../physics/numeri';
import { luce } from '../world/luce';
import type { Fondo as Profondita } from './composizione';
import { CAMPO, GRIGLIA, IMPRONTA, presenza, type Polvere } from './polvere';
import type { Coppia, Numero, Quaterna, Terna } from './tipi';
import { vortici } from './vortici';

const { nx, ny, nz, largo, alto } = GRIGLIA;
/** La fittezza sta in un byte: si scrive la sua radice, così anche la foschia più leggera non fa gradini. */
const PIENA = 0.7;
/** Larghezza in metri del cubo di grumi, e metri che percorrono prima di ricominciare. */
const LARGO_GRUMI = 15;
const CORRE = 6.5;
/** Uno sbuffo che copre meno di così non si distingue: non si disegna. Sono spesso i più grandi, e quindi i più cari. */
const INVISIBILE = 0.012;
/** Vicino all'occhio lo sbuffo svanisce: distanza divisa per raggio a cui sparisce, e a cui è pieno. */
const SVANISCE = [0.25, 1.1] as const;
/** Il disegno è più largo della nuvoletta: dentro, lo sbuffo non arriva ai bordi. */
const LARGO = 1.35;

/** Faro di atterraggio che illumina la polvere: posizione, direzione, colore già con la sua forza. */
export interface FaroAcceso {
  p: THREE.Vector3;
  verso: THREE.Vector3;
  colore: THREE.Color;
  /** Coseno del bordo del cono. */
  bordo: number;
}

/** Ombra della nuvola e segni soffiati: un'immagine piccola ferma sul terreno, che si ripete ogni 160 m. */
const impronta = new THREE.DataTexture(new Uint8Array(IMPRONTA.lato ** 2 * 2).fill(255), IMPRONTA.lato, IMPRONTA.lato, THREE.RGFormat);
impronta.wrapS = impronta.wrapT = THREE.RepeatWrapping;
impronta.magFilter = impronta.minFilter = THREE.LinearFilter;
impronta.name = 'impronta';
/** Centro della zona in cui l'impronta vale, altezza del suolo lì sotto, e 1 se c'è qualcosa da leggere. */
const zona = uniform(new THREE.Vector4(0, 0, 0, 0));

/** Legge l'impronta a terra in un punto: luce che passa (x) e terreno soffiato via (y). */
export const leggiImpronta = (p: Coppia): Coppia =>
  Fn(() => {
    const m = IMPRONTA.lato * IMPRONTA.passo;
    const v = texture(impronta, p.div(m)).level(float(0)).rg;
    const d = p.sub(zona.xy).abs();
    const dentro = smoothstep(m / 2 - 4, m / 2 - 22, d.x.max(d.y)).mul(zona.w);
    return vec2(mix(float(1), v.x, dentro), v.y.mul(dentro));
  })() as unknown as Coppia;

/** Quanta luce del sole lascia passare la polvere: piena a terra, sempre meno ombra salendo. Va tra le `altre` di `Ombre`. */
export const ombraPolvere = (p: Terna): Numero => mix(leggiImpronta(p.xz as Coppia).x, float(1), smoothstep(2, 16, p.y.sub(zona.z))) as unknown as Numero;

/**
 * Disegna la polvere a metà risoluzione, nella scena `Composizione.aria`: una foschia continua letta dalla griglia
 * più nuvolette con i loro grumi, illuminate dal lato da cui arriva il sole.
 */
export class Nuvola {
  readonly gruppo = new THREE.Group();
  private readonly griglia: THREE.Data3DTexture;
  private readonly byte = new Uint8Array(nx * ny * nz * 4);
  private readonly origine = uniform(new THREE.Vector3());
  /** Parte occupata della griglia, in metri del mondo. */
  private readonly basso = uniform(new THREE.Vector3());
  private readonly alta = uniform(new THREE.Vector3());
  private readonly tinta = uniform(new THREE.Vector3(1, 1, 1));
  private readonly tempo = uniform(0);
  private readonly grumi = vortici();
  /** Strada fatta dai grumi, in giri di `GIRO` metri: corre quando il rotore spinge. */
  private readonly corsa = uniform(0);
  private prima = 0;
  /** 0 = si guarda da vicino, 1 = da lontano: lì la nuvola prende volute grandi, altrimenti mostrerebbe il quadrato della griglia. */
  private readonly lontana = uniform(0);
  private readonly umida = uniform(0);
  /** Quanto splende la polvere: sotto il sole e sotto il cielo. */
  private readonly rende = uniform(new THREE.Vector2(1, 1));
  private readonly faroP = uniform(new THREE.Vector3());
  private readonly faroV = uniform(new THREE.Vector3(0, -1, 0));
  private readonly faroC = uniform(new THREE.Color(0, 0, 0));
  private readonly faroB = uniform(0.9);
  private readonly quanti = CONFIG.polvere.nuvole + CONFIG.polvere.veli;
  private readonly attributi: Record<'posto' | 'modo' | 'colore' | 'spinta', THREE.InstancedBufferAttribute>;
  private readonly sprite: THREE.Mesh;
  private readonly foschia: THREE.Mesh;
  private readonly ordine: { k: number; d: number; massa: number }[] = [];

  constructor(immagini: readonly [THREE.Texture, THREE.Texture], private readonly fondo: Profondita) {
    this.gruppo.name = 'polvere';
    this.griglia = new THREE.Data3DTexture(this.byte, nx, ny, nz);
    this.griglia.format = THREE.RGBAFormat;
    this.griglia.magFilter = this.griglia.minFilter = THREE.LinearFilter;
    this.griglia.name = 'polvere';
    this.griglia.needsUpdate = true;
    const crea = () => new THREE.InstancedBufferAttribute(new Float32Array(this.quanti * 4), 4);
    this.attributi = { posto: crea(), modo: crea(), colore: crea(), spinta: crea() };
    this.foschia = this.faiFoschia();
    this.sprite = this.faiSprite(immagini);
    this.gruppo.add(this.foschia, this.sprite);
  }

  static async scarica(): Promise<[THREE.Texture, THREE.Texture]> {
    const loader = new THREE.TextureLoader();
    const [a, b] = await Promise.all(['luce', 'forma'].map(async (n) => {
      const t = await scarica(`le nuvole di polvere (${n})`, loader.loadAsync(`${import.meta.env.BASE_URL}effetti/sbuffi-${n}.webp`));
      t.colorSpace = THREE.NoColorSpace;
      t.name = `sbuffi-${n}`;
      return t;
    }));
    return [a!, b!];
  }

  /** Fittezza (1/m), sole e cielo in un punto del mondo. */
  private leggi(p: Terna): Terna {
    const uvw = p.sub(this.origine).div(vec3(nx * largo, ny * alto, nz * largo));
    const v = texture3D(this.griglia, uvw).level(float(0) as never);
    return vec3(v.r.mul(v.r).mul(PIENA), v.g, v.b) as unknown as Terna;
  }

  /** Grumi portati verso l'esterno: quanto è più o meno fitto qui (media 1) e quanta luce del sole prende questo lato. */
  private grumo(p: Terna): Coppia {
    return Fn(() => {
      const via = p.xz.sub(zona.xy).toVar();
      const verso = via.div(via.length().max(3)).toVar();
      const v = vec3(verso.x, 0.24, verso.y).mul(CORRE).toVar();
      const q = vec4(0).toVar();
      // due copie sfasate che si danno il cambio: nessuna fa in tempo a stirarsi troppo
      for (const [sfasa, spostato] of [[0, 0], [0.5, 0.37]] as const) {
        const f = this.corsa.add(sfasa).fract().toVar();
        q.addAssign(texture3D(this.grumi, p.sub(v.mul(f)).div(vec3(LARGO_GRUMI, LARGO_GRUMI * 0.7, LARGO_GRUMI)).add(this.corsa.add(sfasa).floor().mul(0.31).add(spostato))).level(float(0) as never).mul(f.mul(2).sub(1).abs().oneMinus()));
      }
      const fitto = smoothstep(0.26, 0.74, q.x).mul(CONFIG.polvere.contrasto * 2).add(1 - CONFIG.polvere.contrasto);
      const lato = q.yzw.sub(0.5).dot(luce.verso).mul(-CONFIG.polvere.rilievo).add(1).clamp(0.25, 1.9);
      return vec2(fitto, lato);
    })() as unknown as Coppia;
  }

  /** Volute grandi, per chi guarda da lontano: quanto sono gonfie qui (x) e verso dove si gonfiano (yzw). */
  private voluta(p: Terna): Quaterna {
    const { largo: grande } = CONFIG.polvere.daLontano;
    return texture3D(this.grumi, p.sub(vec3(0, this.tempo.mul(1.1), 0)).div(vec3(grande, grande * 0.8, grande))).level(float(0) as never) as unknown as Quaterna;
  }

  /** Quanto resta della polvere tra una voluta e l'altra (x), e quanta luce prende questo lato (y). */
  private gonfia(v: Quaterna, fitta: Numero): Coppia {
    const gonfia = smoothstep(0.28, 0.72, v.x);
    const resta = fitta.div(CONFIG.polvere.daLontano.morde).add(gonfia.mul(1.5)).sub(0.85).clamp().mul(gonfia.mul(0.9).add(0.5));
    return vec2(resta, v.yzw.sub(0.5).dot(luce.verso).mul(-CONFIG.polvere.rilievo).add(1).clamp(0.4, 1.7)) as unknown as Coppia;
  }

  /** Luce del faro in un punto: cono morbido che cala con il quadrato della distanza. */
  private faro(p: Terna): Terna {
    const v = p.sub(this.faroP);
    const d2 = v.dot(v).max(16);
    const c = v.div(v.length().max(0.01)).dot(this.faroV);
    return this.faroC.mul(smoothstep(this.faroB, this.faroB.mul(0.35).add(0.65), c)).div(d2) as unknown as Terna;
  }

  /**
   * Luce del faro che arriva all'occhio lungo uno sguardo. Il pezzo dentro il cono si trova con una formula e si divide in angoli uguali
   * visti dalla lampada: così bastano sei punti e il fascio non ha righe.
   */
  private fascio(vista: Terna, da: Numero, fino: Numero, passa: Numero): Terna {
    return Fn(() => {
      const o = cameraPosition.sub(this.faroP).toVar();
      const c2 = this.faroB.mul(this.faroB).toVar();
      const [dv, ov, dof] = [vista.dot(this.faroV).toVar(), o.dot(this.faroV).toVar(), vista.dot(o).toVar()];
      const a = dv.mul(dv).sub(c2).toVar();
      a.assign(mix(a, float(1e-5), a.abs().lessThan(1e-5).toFloat()));
      const b = dv.mul(ov).sub(dof.mul(c2)).toVar();
      const c = ov.mul(ov).sub(o.dot(o).mul(c2)).toVar();
      const delta = b.mul(b).sub(a.mul(c)).toVar();
      const fuori = vec3(0).toVar();
      If(delta.greaterThan(0), () => {
        const r = delta.sqrt().toVar();
        const [p, q] = [b.negate().sub(r).div(a).toVar(), b.negate().add(r).div(a).toVar()];
        const [prima, dopo] = [p.min(q).toVar(), p.max(q).toVar()];
        // di traverso si sta tra le due intersezioni; guardando lungo il fascio, da una in poi o fino all'altra
        const verso = dv.greaterThan(0);
        const t0 = mix(prima, mix(float(-1e4), dopo, verso.toFloat()), a.greaterThan(0).toFloat()).max(da).toVar();
        const t1 = mix(dopo, mix(prima, float(1e4), verso.toFloat()), a.greaterThan(0).toFloat()).min(fino).toVar();
        const davanti = ov.add(dv.mul(t0.add(t1).mul(0.5))).greaterThan(0);
        If(t1.greaterThan(t0).and(davanti), () => {
          const m = dof.negate().toVar();
          const h = o.dot(o).sub(m.mul(m)).max(0.16).sqrt().toVar();
          const [g0, g1] = [t0.sub(m).div(h).atan().toVar(), t1.sub(m).div(h).atan().toVar()];
          const luci = float(0).toVar();
          const lungo = fino.sub(da).max(0.01).toVar();
          for (const f of [0.083, 0.25, 0.417, 0.583, 0.75, 0.917]) {
            const t = m.add(h.mul(mix(g0, g1, f).tan())).toVar();
            const p = cameraPosition.add(vista.mul(t)).toVar();
            const via = p.sub(this.faroP);
            const orlo = smoothstep(this.faroB, this.faroB.mul(0.35).add(0.65), via.div(via.length().max(0.01)).dot(this.faroV));
            luci.addAssign(this.leggi(p as unknown as Terna).x.mul(orlo).mul(passa.max(1e-4).pow(t.sub(da).div(lungo).clamp())));
          }
          fuori.assign(this.faroC.mul(luci.mul(g1.sub(g0)).div(h).div(6)).mul(CONFIG.polvere.luceFaro));
        });
      });
      return fuori;
    })() as unknown as Terna;
  }

  /** Quanta luce rimanda verso l'occhio la polvere attraversata dal sole: di più in controluce. Media 1 su tutte le direzioni. */
  private fase(vista: Terna): Numero {
    const g = 0.5;
    const c = vista.dot(luce.verso);
    const hg = float(1 - g * g).div(float(1 + g * g).sub(c.mul(2 * g)).pow(1.5));
    return mix(float(1), hg, 0.36) as unknown as Numero;
  }

  private static miscela(m: THREE.NodeMaterial): void {
    Object.assign(m, { transparent: true, depthTest: false, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor });
  }

  /** Foschia: si cammina lungo lo sguardo dentro la griglia e si somma la luce che la polvere rimanda. */
  private faiFoschia(): THREE.Mesh {
    const m = new THREE.NodeMaterial();
    m.name = 'foschia';
    Nuvola.miscela(m);
    const angolo = attribute<'vec3'>('position', 'vec3');
    m.vertexNode = vec4(angolo.xy, 0.5, 1);
    const PASSI = 18;
    m.fragmentNode = Fn(() => {
      const occhio = cameraProjectionMatrixInverse.mul(vec4(screenUV.x.mul(2).sub(1), screenUV.y.mul(-2).add(1), 0.5, 1)).toVar();
      // direzione che avanza di un metro lungo lo sguardo: così la distanza si confronta con la profondità
      const dir = cameraWorldMatrix.mul(vec4(occhio.xyz.div(occhio.z.negate()), 0)).xyz.toVar();
      const metri = dir.length().toVar();
      const inverso = vec3(1).div(dir.add(vec3(1e-5))).toVar();
      const a = this.basso.sub(cameraPosition).mul(inverso).toVar();
      const b = this.alta.sub(cameraPosition).mul(inverso).toVar();
      const [mi, ma] = [a.min(b).toVar(), a.max(b).toVar()];
      const da = mi.x.max(mi.y).max(mi.z).max(0.2).toVar();
      const fino = ma.x.min(ma.y).min(ma.z).min(this.fondo(screenUV as unknown as Coppia)).toVar();
      const somma = vec3(0).toVar();
      const passa = float(1).toVar();
      If(fino.greaterThan(da), () => {
        const salto = screenCoordinate.xy.dot(vec2(0.06711056, 0.00583715)).fract().mul(52.9829189).fract().toVar();
        const lungo = fino.sub(da).toVar();
        const vista = dir.div(metri).toVar();
        const sole = luce.diretta.mul(this.fase(vista as unknown as Terna)).mul(this.rende.x).mul(0.3).toVar();
        const prima = da.toVar();
        Loop({ start: 0, end: PASSI, type: 'int', condition: '<' }, ({ i }) => {
          // passi corti vicino all'occhio, lunghi in fondo
          const f = float(i as never).add(1).div(PASSI).toVar();
          const t = da.add(lungo.mul(f.mul(f.mul(0.6).add(0.4)))).toVar();
          const dt = t.sub(prima).toVar();
          const p = cameraPosition.add(dir.mul(prima.add(dt.mul(salto.mul(0.4).add(0.3))))).toVar();
          prima.assign(t);
          const v = vec4(0.5).toVar();
          If(this.lontana.greaterThan(0), () => {
            v.assign(this.voluta(p as unknown as Terna));
          });
          const q = this.leggi(p.add(v.yzw.sub(0.5).mul(this.lontana.mul(CONFIG.polvere.daLontano.sposta))) as unknown as Terna).toVar();
          If(q.x.greaterThan(0.00004), () => {
            // lontano i passi sono lunghi: i grumi più piccoli del passo farebbero grana
            const g = mix(vec2(1), this.grumo(p as unknown as Terna), smoothstep(9, 2.5, dt.mul(metri))).toVar();
            If(this.lontana.greaterThan(0), () => {
              g.mulAssign(mix(vec2(1), this.gonfia(v as unknown as Quaterna, q.x as unknown as Numero), this.lontana));
            });
            const resta = q.x.mul(g.x).mul(dt).mul(metri).negate().exp().toVar();
            const qui = sole.mul(q.y).mul(g.y).add(luce.cielo.mul(q.z).mul(this.rende.y));
            somma.addAssign(qui.mul(passa).mul(resta.oneMinus()));
            passa.mulAssign(resta);
          });
        });
        // il fascio del faro
        If(this.faroC.r.greaterThan(0), () => {
          somma.addAssign(this.fascio(vista as unknown as Terna, da.mul(metri) as unknown as Numero, fino.mul(metri) as unknown as Numero, passa as unknown as Numero));
        });
        // arcobaleno negli spruzzi: a 42 gradi dal punto opposto al sole, più uno debole e rovesciato a 51
        If(this.umida.greaterThan(0.05), () => {
          const gradi = vista.dot(luce.verso).negate().clamp(-1, 1).acos().mul(180 / Math.PI).toVar();
          const banda = (centro: number, largo: number) => gradi.sub(centro).div(largo).pow(2).negate().exp();
          const arco = vec3(banda(42.3, 0.75), banda(41.3, 0.75), banda(40.3, 0.8)).add(vec3(banda(50.3, 1.1), banda(51.7, 1.1), banda(53, 1.2)).mul(0.28));
          somma.addAssign(arco.mul(luce.diretta).mul(passa.oneMinus()).mul(this.umida).mul(luce.notte.oneMinus()).mul(0.14));
        });
      });
      return vec4(somma.mul(this.tinta), passa.oneMinus());
    })() as never;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    o.renderOrder = 0;
    return o;
  }

  /** Nuvolette: rettangoli rivolti all'occhio con dentro uno sbuffo vero, visto con la luce che arriva dalla parte giusta. */
  private faiSprite([luci, forme]: readonly [THREE.Texture, THREE.Texture]): THREE.Mesh {
    const m = new THREE.NodeMaterial();
    m.name = 'nuvolette';
    Nuvola.miscela(m);
    const [posto, modo, colore, spinta] = [attribute<'vec4'>('posto', 'vec4'), attribute<'vec4'>('modo', 'vec4'), attribute<'vec4'>('colore', 'vec4'), attribute<'vec4'>('spinta', 'vec4')];
    const angolo = attribute<'vec3'>('position', 'vec3').xy;
    // modo: giro, tessera, velo, età da 0 a 1; colore.a = massa che resta; spinta: velocità, seme
    const raggio = posto.w;
    const vista = cameraViewMatrix.mul(vec4(posto.xyz, 1)).xyz;
    // si stira nella direzione in cui corre: i veli molto, le nuvole appena
    const corre = cameraViewMatrix.mul(vec4(spinta.xyz, 0)).xy;
    const quanto = corre.length();
    const assi = Fn(() => {
      const v = corre.div(quanto.max(0.01));
      const libero = vec2(modo.x.cos(), modo.x.sin());
      const d = mix(libero, v, modo.z.mul(smoothstep(0.5, 3, quanto)));
      return d.div(d.length().max(0.01));
    })();
    const destra = assi as unknown as Coppia;
    const lungo = mix(float(1), quanto.mul(0.24).add(1.2).min(5.5), modo.z);
    const stretto = mix(float(1), float(0.42), modo.z);
    const locale = destra.mul(angolo.x.mul(lungo)).add(vec2(destra.y.negate(), destra.x).mul(angolo.y.mul(stretto)));
    const punto = vista.add(vec3(locale.mul(raggio), 0));
    m.vertexNode = cameraProjectionMatrix.mul(vec4(punto, 1)) as never;

    const vQ = varying(angolo, 'vSbuffoQ') as unknown as Coppia;
    const vZ = varying(vista.z.negate(), 'vSbuffoZ') as unknown as Numero;
    const vR = varying(raggio, 'vSbuffoR') as unknown as Numero;
    const vModo = varying(modo, 'vSbuffoModo') as unknown as Quaterna;
    const vColore = varying(colore, 'vSbuffoColore') as unknown as Quaterna;
    const vSeme = varying(spinta.w, 'vSbuffoSeme') as unknown as Numero;
    // luce del sole nel riferimento dello sbuffo, che è girato
    const soleVista = cameraViewMatrix.mul(vec4(luce.verso, 0)).xyz;
    const vSole = varying(vec3(soleVista.xy.dot(destra), soleVista.xy.dot(vec2(destra.y.negate(), destra.x)), soleVista.z), 'vSbuffoSole') as unknown as Terna;
    // quanto è già dentro la nuvola: ogni angolo legge la griglia per conto suo, così il passaggio è morbido
    const nelMondo = cameraWorldMatrix.mul(vec4(punto, 1)).xyz;
    const vLuce = varying(Fn(() => {
      const q = this.leggi(nelMondo as unknown as Terna);
      return vec3(q.y, q.z, 0);
    })(), 'vSbuffoLuce') as unknown as Terna;
    const vMondo = varying(nelMondo, 'vSbuffoMondo') as unknown as Terna;
    // la foschia che c'è tra l'occhio e la nuvoletta la copre
    const vPassa = varying(Fn(() => {
      const via = posto.xyz.sub(cameraPosition).toVar();
      const d = via.length().toVar();
      const t = float(0).toVar();
      for (const f of [0.12, 0.38, 0.62, 0.86]) t.addAssign(this.leggi(cameraPosition.add(via.mul(f)) as unknown as Terna).x);
      return t.mul(d.sub(raggio.mul(0.5)).max(0)).mul(0.25).negate().exp();
    })(), 'vSbuffoPassa') as unknown as Numero;
    const vFase = varying(this.fase(posto.xyz.sub(cameraPosition).normalize() as unknown as Terna), 'vSbuffoFase') as unknown as Numero;

    m.fragmentNode = Fn(() => {
      // si rimescola piano: le stesse sedici forme non si riconoscono
      const t = this.tempo.mul(0.55).add(vSeme.mul(40));
      const q = vQ.add(vec2(vQ.y.mul(4.1).add(t).sin(), vQ.x.mul(3.7).sub(t.mul(0.83)).sin()).mul(0.055)).toVar();
      // il contorno guarda anche il punto non spostato: altrimenti a metà lato resterebbe un po' di colore, e si vedrebbe una riga dritta
      const dentro = smoothstep(1, 0.8, q.length().max(vQ.length()));
      // il numero arriva ai punti con piccoli errori: senza arrotondarlo un 4 diventa 3,9999998 e mezzo sbuffo legge fuori dall'immagine
      const numero = vModo.y.add(0.5).floor().toVar();
      const tessera = vec2(numero.mod(4), numero.div(4).floor());
      const uv = tessera.add(vec2(q.x.mul(0.5).add(0.5), q.y.mul(-0.5).add(0.5)).clamp(0.004, 0.996)).div(4).toVar();
      // i veli sono fumo steso: dello sbuffo si usa solo il mezzo, e i bordi svaniscono da soli
      uv.assign(mix(uv, tessera.add(q.mul(vec2(0.26, 0.2)).add(0.5)).div(4), vModo.z));
      const steso = q.mul(q).oneMinus().max(0).toVar();
      const forma = texture(forme, uv).toVar();
      const lati = texture(luci, uv).toVar();
      // invecchiando si strappa: resta sempre meno dei bordi
      const strappo = smoothstep(0.35, 1, vModo.w).mul(0.5);
      const a = forma.b.sub(0.03).sub(strappo).div(strappo.oneMinus()).clamp().toVar();
      const copre = a.mul(mix(float(1), steso.x.mul(steso.y).mul(steso.y).mul(0.55), vModo.z)).mul(vColore.w).negate().exp().oneMinus().toVar();
      // non taglia terreno e fusoliera, e sparisce prima di toccare l'occhio
      const z = this.fondo(screenUV as unknown as Coppia);
      const morbido = z.sub(vZ).add(vR.mul(0.45)).div(vR.mul(0.9)).clamp();
      const vicino = smoothstep(...SVANISCE, vZ.div(vR));
      const alfa = copre.mul(dentro).mul(morbido.mul(morbido).mul(float(3).sub(morbido.mul(2)))).mul(vicino).mul(vPassa).toVar();
      const s = vSole.mul(vSole).toVar();
      const diLato = mix(lati.g, lati.r, vSole.x.greaterThan(0).toFloat()).mul(s.x).add(mix(forma.r, lati.b, vSole.y.greaterThan(0).toFloat()).mul(s.y));
      const dietro = a.mul(-1.6).exp().mul(0.85).add(0.1);
      const sole = diLato.add(mix(dietro, forma.g, vSole.z.greaterThan(0).toFloat()).mul(s.z));
      const cielo = lati.b.mul(0.55).add(forma.g.mul(0.3)).add(0.2);
      const c = luce.diretta.mul(sole).mul(vLuce.x).mul(vFase).mul(this.rende.x).mul(0.42).add(luce.cielo.mul(cielo).mul(vLuce.y).mul(this.rende.y)).toVar();
      If(this.faroC.r.greaterThan(0), () => {
        c.addAssign(this.faro(vMondo).mul(forma.g).mul(CONFIG.polvere.luceFaro * 0.35));
      });
      return vec4(c.mul(vColore.rgb).mul(alfa), alfa);
    })() as never;

    const g = new THREE.InstancedBufferGeometry();
    // ottagono attorno al cerchio dello sbuffo: gli angoli di un quadrato sono vuoti, ma si pagano lo stesso
    const k = Math.tan(Math.PI / 8);
    g.setAttribute('position', new THREE.Float32BufferAttribute([[-1, -k], [-k, -1], [k, -1], [1, -k], [1, k], [k, 1], [-k, 1], [-1, k]].flatMap(([x, y]) => [x!, y!, 0]), 3));
    g.setIndex([1, 2, 3, 4, 5, 6].flatMap((i) => [0, i, i + 1]));
    for (const [n, a] of Object.entries(this.attributi)) g.setAttribute(n, a);
    g.instanceCount = 1;
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    o.renderOrder = 1;
    return o;
  }

  /** Vero se c'è qualcosa da disegnare. `avanti` = secondi passati dall'ultimo passo della polvere. */
  aggiorna(p: Polvere, camera: THREE.PerspectiveCamera, tempo: number, avanti: number, suolo: THREE.Vector3, forza: number, faro: FaroAcceso | null): boolean {
    zona.value.set(suolo.x, suolo.z, suolo.y, p.totale > 0.02 || p.segnata ? 1 : 0);
    if (p.cambiata) {
      p.cambiata = false;
      const orma = impronta.image.data as unknown as Uint8Array;
      for (let i = 0; i < orma.length; i++) orma[i] = Math.round(p.impronta[i]! * 255);
      impronta.needsUpdate = true;
      if (p.totale > 0.02) this.carica(p);
    }
    this.gruppo.visible = p.totale > 0.02;
    if (!this.gruppo.visible) return false;
    this.tempo.value = tempo % 4096;
    this.lontana.value = gradino(camera.position.distanceTo(suolo), ...CONFIG.polvere.daLontano.metri);
    // a rotore fermo la nuvola quasi si posa, sotto la scia ribolle
    this.corsa.value = (this.corsa.value + Math.min(0.1, Math.max(0, tempo - this.prima)) * (0.08 + 0.026 * forza)) % 512;
    this.prima = tempo;
    this.tinta.value.copy(p.tinta);
    this.umida.value = p.umida;
    const chiara = 1 + 0.3 * p.chiara;
    this.rende.value.set(CONFIG.polvere.luceSole * chiara, CONFIG.polvere.luceCielo * chiara * (1 - (1 - CONFIG.polvere.notte) * luce.notte.value));
    if (faro) {
      this.faroP.value.copy(faro.p);
      this.faroV.value.copy(faro.verso);
      this.faroC.value.copy(faro.colore);
      this.faroB.value = faro.bordo;
    } else this.faroC.value.setRGB(0, 0, 0);
    this.ordina(p, camera, avanti);
    return true;
  }

  private carica(p: Polvere): void {
    const { byte } = this;
    const [mi, ma]: [number[], number[]] = [[nx, ny, nz], [-1, -1, -1]];
    for (let k = 0, i = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let x = 0; x < nx; x++, i++) {
      const f = p.fitta[i]!;
      byte[i * 4] = Math.min(255, Math.round(Math.sqrt(f / PIENA) * 255));
      byte[i * 4 + 1] = Math.round(p.sole[i]! * 255);
      byte[i * 4 + 2] = Math.round(p.cielo[i]! * 255);
      if (f < 6e-5) continue;
      const q = [x, j, k];
      for (let a = 0; a < 3; a++) (mi[a] = Math.min(mi[a]!, q[a]!)), (ma[a] = Math.max(ma[a]!, q[a]!));
    }
    this.griglia.needsUpdate = true;
    this.origine.value.copy(p.origine);
    this.basso.value.set((mi[0]! - 0.5) * largo, (mi[1]! - 0.5) * alto, (mi[2]! - 0.5) * largo).add(p.origine);
    this.alta.value.set((ma[0]! + 1.5) * largo, (ma[1]! + 1.5) * alto, (ma[2]! + 1.5) * largo).add(p.origine);
  }

  /** Riempie gli attributi dalla più lontana alla più vicina. */
  private ordina(p: Polvere, camera: THREE.PerspectiveCamera, avanti: number): void {
    const C = CAMPO;
    const d = p.dati;
    const e = camera.matrixWorldInverse.elements;
    const { grumi } = CONFIG.polvere;
    const [via, pieno] = SVANISCE;
    this.ordine.length = 0;
    for (let i = 0; i < p.quante; i++) {
      const k = i * C.quanti;
      const z = -(e[2]! * d[k]! + e[6]! * d[k + 1]! + e[10]! * d[k + 2]! + e[14]!);
      const r = d[k + C.R]!;
      const eta = d[k + C.ETA]! + avanti;
      // spessore ottico al centro: la massa si spande sulla superficie che copre
      const massa = (d[k + C.MASSA]! * presenza(eta, d[k + C.VITA]!) * grumi) / (4 * r * r + 14);
      if ((1 - Math.exp(-massa)) * gradino(z / (r * LARGO), via, pieno) > INVISIBILE) this.ordine.push({ k, d: z, massa });
    }
    this.ordine.sort((a, b) => b.d - a.d);
    const [posto, modo, colore, spinta] = [this.attributi.posto.array, this.attributi.modo.array, this.attributi.colore.array, this.attributi.spinta.array] as Float32Array[] as [Float32Array, Float32Array, Float32Array, Float32Array];
    this.ordine.forEach(({ k, massa }, i) => {
      const j = i * 4;
      const [vx, vy, vz] = [d[k + C.VX]!, d[k + C.VY]!, d[k + C.VZ]!];
      const r = d[k + C.R]!;
      const velo = d[k + C.VELO]!;
      const eta = d[k + C.ETA]! + avanti;
      posto.set([d[k]! + vx * avanti, d[k + 1]! + vy * avanti, d[k + 2]! + vz * avanti, r * LARGO], j);
      modo.set([d[k + C.GIRO]!, d[k + C.TESSERA]!, velo, eta / d[k + C.VITA]!], j);
      colore.set([d[k + C.TR]!, d[k + C.TG]!, d[k + C.TB]!, massa], j);
      spinta.set([vx, vy, vz, (d[k + C.GIRA]! + 0.45) / 0.9], j);
    });
    const g = this.sprite.geometry as THREE.InstancedBufferGeometry;
    g.instanceCount = Math.max(1, this.ordine.length);
    if (!this.ordine.length) colore.fill(0, 0, 4);
    for (const a of Object.values(this.attributi)) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, g.instanceCount * 4);
      a.needsUpdate = true;
    }
  }
}
