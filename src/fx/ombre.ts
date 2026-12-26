import * as THREE from 'three/webgpu';
import { add, float, Fn, If, interleavedGradientNoise, lightShadowMatrix, max, mix, positionWorld, screenCoordinate, smoothstep, texture, uniform, uniformArray, uv, vec4, vogelDiskSample } from 'three/tsl';
import { CONFIG } from '../config';
import { limita } from '../physics/numeri';
import type { Coppia, Numero, Quaterna, Terna } from './tipi';
import { presenze } from '../world/presenze';
import type { Turni } from './turni';

/** Strati della scena: ogni mappa delle ombre disegna solo i suoi. La telecamera li vede tutti. */
export const STRATI = { mondo: 0, elicottero: 1, carteAlberi: 2, alberi: 3 } as const;
const maschera = (...s: number[]) => s.reduce((m, i) => m | (1 << i), 0);

/** Mette un oggetto e tutto ciò che contiene in uno strato. */
export function strato(o: THREE.Object3D, s: number): void {
  o.traverse((c) => c.layers.set(s));
}

export function vedeTutto(camera: THREE.Camera): void {
  for (const s of Object.values(STRATI)) camera.layers.enable(s);
}

/** Qualcosa la cui ombra va nella mappa dedicata: una palla che lo contiene. */
export interface Corpo {
  centro: THREE.Vector3;
  raggio: number;
}

/** Rotore a regime: non fa l'ombra delle singole pale, ma di un disco che lascia passare un po' di luce. */
export interface DiscoOmbra {
  centro: THREE.Vector3;
  normale: THREE.Vector3;
  raggio: number;
  pale: number;
  corda: number;
  /** 0 = si vedono le pale vere, 1 = solo il disco. */
  quanto: number;
  /** Angolo della prima pala, in radianti. */
  fase: number;
  /** Rotore orizzontale: le sue pale si intuiscono anche nell'ombra. */
  piano: boolean;
}

interface Lettura {
  depthTexture: THREE.DepthTexture;
  shadowCoord: Terna;
}

/** Una mappa delle ombre che decide da sola quando rifarsi e che cosa disegnare. Il resto lo fa Three.js. */
class Mappa extends THREE.ShadowNode {
  /** Three.js vuole una luce per ogni mappa: questa non illumina, serve solo a dire da dove guarda. */
  readonly luce: THREE.DirectionalLight;
  /** Dopo ogni disegno della mappa. */
  dopo: ((renderer: THREE.WebGPURenderer) => void) | null = null;
  /** Lato dell'area coperta, in metri. */
  lato = 0;
  readonly centro = new THREE.Vector3(1e9, 0, 0);

  constructor(nome: string, puntini: number, private readonly strati: number, private readonly leggi: (campione: (dove: Coppia) => Numero, q: Terna) => Numero) {
    const luce = new THREE.DirectionalLight();
    luce.name = nome;
    luce.castShadow = true;
    luce.shadow.mapSize.setScalar(puntini);
    luce.shadow.autoUpdate = false;
    super(luce, luce.shadow);
    this.luce = luce;
  }

  /** Inquadra un quadrato di `lato` metri visto dal sole; `davanti` e `dietro` = metri coperti verso il sole e oltre il centro. */
  inquadra(centro: THREE.Vector3, sole: THREE.Vector3, lato: number, davanti: number, dietro: number, bias: number, sporge: number): void {
    const { shadow, luce } = this;
    const passo = lato / shadow.mapSize.x;
    const x = new THREE.Vector3(0, 1, 0).cross(sole).normalize();
    const y = new THREE.Vector3().crossVectors(sole, x);
    // si sposta a scatti di un puntino, così i bordi delle ombre non tremano
    const p = new THREE.Vector3()
      .addScaledVector(x, Math.round(centro.dot(x) / passo) * passo)
      .addScaledVector(y, Math.round(centro.dot(y) / passo) * passo)
      .addScaledVector(sole, Math.round(centro.dot(sole)));
    luce.target.position.copy(p);
    luce.position.copy(p).addScaledVector(sole, davanti);
    luce.updateMatrixWorld();
    luce.target.updateMatrixWorld();
    const c = shadow.camera as THREE.OrthographicCamera;
    c.left = c.bottom = -lato / 2;
    c.right = c.top = lato / 2;
    c.near = 0;
    c.far = davanti + dietro;
    c.updateProjectionMatrix();
    shadow.bias = -bias / c.far;
    shadow.normalBias = sporge;
    shadow.needsUpdate = true;
    this.lato = lato;
    this.centro.copy(centro);
  }

  /** Le schede video per cui la mappa è già stata disegnata una volta con tutto dentro. */
  private readonly pronte = new WeakSet<THREE.WebGPURenderer>();

  renderShadow(frame: { renderer: THREE.WebGPURenderer }): void {
    this.shadow.camera.layers.mask = this.strati;
    const disegna = () => (THREE.ShadowNode.prototype as unknown as { renderShadow(f: unknown): void }).renderShadow.call(this, frame);
    // la prima volta si disegna tutto: così i programmi della scheda video sono già pronti quando un'auto entrerà nella mappa
    if (!this.pronte.has(frame.renderer)) {
      this.pronte.add(frame.renderer);
      return disegna();
    }
    this.shadow.updateMatrices(this.luce);
    presenze.per(this.shadow.camera, disegna);
  }

  override updateShadow(frame: THREE.NodeFrame): void {
    super.updateShadow(frame);
    this.dopo?.(frame.renderer as THREE.WebGPURenderer);
  }

  /** Chiamata da Three.js al posto del suo filtro. */
  setupShadowFilter(builder: { renderer: THREE.WebGPURenderer }, { depthTexture, shadowCoord }: Lettura): THREE.Node {
    void builder;
    return Fn(() => {
      const q = shadowCoord.toVar();
      // più lontano della mappa non può esserci nulla che faccia ombra: conta solo se c'è qualcosa davanti
      const z = q.z.clamp(0, 1).toVar();
      return this.leggi((dove) => (texture(depthTexture, dove) as unknown as { compare(z: unknown): Numero }).compare(z), q as unknown as Terna);
    })();
  }
}

const coppia = () => [new THREE.Vector4(), new THREE.Vector4()];
const giro = () => interleavedGradientNoise(screenCoordinate.xy).mul(2 * Math.PI);
/** Media di `n` letture sparse in un cerchio, girato a caso per ogni puntino dello schermo. */
function sparsi(n: number, q: Terna, raggio: Numero | number, legge: (dove: Coppia) => Numero): Numero {
  const fi = giro().toVar();
  const somma = Array.from({ length: n }, (_, i) => legge(q.xy.add((vogelDiskSample(i, n, fi) as Coppia).mul(raggio)) as Coppia));
  return (add as (...v: Numero[]) => Numero)(...somma).div(n) as Numero;
}

/**
 * Ombre del sole (e della luna).
 * - `eli`: una mappa solo per elicottero, corda e carico, sempre stretta attorno a loro: nitida da vicino, e il bordo si allarga con la distanza da terra;
 * - `vicina` e `larga`: due mappe del mondo, una attorno alla telecamera e una fino a mezzo chilometro, che si rifà solo quando serve;
 * - rotori a regime: calcolati, senza mappa.
 */
export class Ombre {
  private readonly eli: Mappa;
  private readonly vicina: Mappa;
  private readonly larga: Mappa;
  /** Sagoma dell'elicottero vista dal sole, con versioni sempre più piccole: è l'ombra sfumata di quando vola alto. */
  private readonly sagoma: THREE.RenderTarget;
  private quadro: THREE.QuadMesh | null = null;

  private readonly verso = uniform(new THREE.Vector3(0, 1, 0));
  /** Fino a due corpi (centro e raggio) e due dischi: Three.js li rilegge a ogni disegno. */
  private readonly valori = { corpi: coppia(), a: coppia(), b: coppia(), c: coppia() };
  private readonly corpi = uniformArray(this.valori.corpi, 'vec4');
  private readonly latoEli = uniform(1);
  private readonly discoA = uniformArray(this.valori.a, 'vec4');
  private readonly discoB = uniformArray(this.valori.b, 'vec4');
  private readonly discoC = uniformArray(this.valori.c, 'vec4');
  private attesa = 0;
  private readonly soleLarga = new THREE.Vector3();

  /** `altre` = quanta luce del sole lasciano passare montagne, nuvole e polvere in un punto. */
  constructor(sole: THREE.DirectionalLight, altre: readonly ((p: Terna) => Numero)[] = []) {
    const o = CONFIG.ombre;
    this.sagoma = new THREE.RenderTarget(o.elicottero / 2, o.elicottero / 2, { depthBuffer: false, format: THREE.RedFormat, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.sagoma.texture.name = 'sagoma';

    this.eli = new Mappa('ombra elicottero', o.elicottero, maschera(STRATI.elicottero), (campione, q) => {
      const luce = float(1).toVar();
      const p = positionWorld;
      // metri tra il punto e ciò che gli fa ombra: il più vicino dei due corpi, guardando dal sole
      const [a, b] = [0, 1].map((i) => {
        const c = this.corpi.element(i) as unknown as Quaterna;
        const v = c.xyz.sub(p).toVar();
        const lungo = v.dot(this.verso).toVar();
        return { lungo, fianco: v.sub(this.verso.mul(lungo)).length().div(c.w.max(0.01)) };
      }) as unknown as [{ lungo: Numero; fianco: Numero }, { lungo: Numero; fianco: Numero }];
      const metri = mix(a.lungo, b.lungo, smoothstep(-0.3, 0.3, a.fianco.sub(b.fianco))).max(0);
      // il sole è largo mezzo grado: il bordo sfuma di quasi un centimetro per ogni metro
      const raggio = metri.mul(CONFIG.ombre.sfuma / 2).div(this.latoEli).toVar();
      const puntini = raggio.mul(o.elicottero).toVar();
      const alta = smoothstep(4, 7, puntini).toVar();
      If(alta.lessThan(1), () => {
        luce.assign(sparsi(8, q, raggio.max(1.15 / o.elicottero), campione));
      });
      If(alta.greaterThan(0), () => {
        const livello = puntini.mul(0.5).max(1).log2().sub(0.6).max(0);
        const coperto = sparsi(5, q, raggio.mul(0.72), (dove) => texture(this.sagoma.texture, dove).level(livello).r as Numero);
        luce.assign(mix(luce, coperto.oneMinus(), alta));
      });
      return luce;
    });
    this.eli.dopo = (renderer) => this.faiSagoma(renderer);

    this.vicina = new Mappa('ombre vicine', o.vicina, maschera(STRATI.mondo, STRATI.alberi), (campione, q) => sparsi(5, q, o.bordo / o.vicina, campione));
    this.larga = new Mappa('ombre lontane', o.larga, maschera(STRATI.mondo, STRATI.carteAlberi), (campione, q) => sparsi(4, q, o.bordo / o.larga, campione));

    sole.castShadow = true;
    sole.shadow.autoUpdate = false;
    sole.shadow.shadowNode = this.nodo(altre) as never;
  }

  /** Quanto il punto è lontano dal centro di una mappa: 0 al centro, 1 sul bordo. */
  private bordo(m: Mappa): Numero {
    const c = (lightShadowMatrix(m.luce) as unknown as THREE.Node<'mat4'>).mul(vec4(positionWorld, 1)).xy.sub(0.5).abs();
    return max(c.x, c.y).mul(2) as Numero;
  }

  private nodo(altre: readonly ((p: Terna) => Numero)[]): THREE.Node {
    return Fn(() => {
      const luce = float(1).toVar();
      const intorno = this.bordo(this.vicina).toVar();
      const w = smoothstep(0.84, 0.98, intorno).toVar();
      If(w.lessThan(1), () => {
        luce.assign(this.vicina as unknown as Numero);
      });
      If(w.greaterThan(0), () => {
        const lontano = this.bordo(this.larga).toVar();
        const b = float(1).toVar();
        If(lontano.lessThan(0.99), () => {
          b.assign(mix(this.larga as unknown as Numero, float(1), smoothstep(0.86, 0.98, lontano)));
        });
        luce.assign(mix(luce, b, w));
      });
      If(this.bordo(this.eli).lessThan(0.995), () => {
        luce.mulAssign(this.eli as unknown as Numero);
      });
      luce.mulAssign(this.dischi());
      for (const f of altre) luce.mulAssign(f(positionWorld as unknown as Terna));
      return luce;
    })();
  }

  /** Luce che passa tra le pale in rotazione. */
  private dischi(): Numero {
    return Fn(() => {
      const luce = float(1).toVar();
      for (const i of [0, 1]) {
        const [a, b, c] = [this.discoA, this.discoB, this.discoC].map((v) => v.element(i) as unknown as Quaterna) as [Quaterna, Quaterna, Quaterna];
        If(b.w.greaterThan(0), () => {
          const t = a.xyz.sub(positionWorld).dot(b.xyz).div(this.verso.dot(b.xyz).max(0.05)).toVar();
          const q = positionWorld.add(this.verso.mul(t)).sub(a.xyz).toVar();
          const r = q.length().div(a.w).toVar();
          const sfuma = t.mul(CONFIG.ombre.sfuma / 2).div(a.w).add(0.015).toVar();
          If(t.greaterThan(0.25).and(r.lessThan(sfuma.add(1))), () => {
            // più pala vicino al mozzo, meno in punta
            const copre = b.w.div(r.max(0.16)).min(0.6);
            // le pale si intuiscono appena, e solo da vicino: con la distanza il sole le confonde
            const petali = c.x.mul(q.x.atan(q.z).sub(c.y)).cos().mul(0.5).add(0.5).pow(3).mul(2.08).add(0.35);
            const gira = mix(float(1), petali, c.z.mul(smoothstep(40, 6, t)));
            luce.mulAssign(copre.mul(gira).mul(smoothstep(sfuma.oneMinus(), sfuma.add(1), r).oneMinus()).oneMinus());
          });
        });
      }
      return luce;
    })() as unknown as Numero;
  }

  private lontana = false;

  private faiSagoma(renderer: THREE.WebGPURenderer): void {
    if (!this.lontana) return;
    if (!this.quadro) {
      const m = new THREE.NodeMaterial();
      m.name = 'sagoma';
      const profondita = (this.eli as unknown as { shadowMap: THREE.RenderTarget }).shadowMap.depthTexture!;
      const rovescia = renderer.reversedDepthBuffer;
      // dove non c'è nulla la profondità è quella del fondo
      const libero = (texture(profondita, uv()) as unknown as { compare(z: unknown): Numero }).compare(float(rovescia ? 1e-6 : 1 - 1e-6));
      m.fragmentNode = vec4(libero.oneMinus(), 0, 0, 1);
      m.depthTest = m.depthWrite = false;
      this.quadro = new THREE.QuadMesh(m);
    }
    const prima = renderer.getRenderTarget();
    renderer.setRenderTarget(this.sagoma);
    this.quadro.render(renderer);
    renderer.setRenderTarget(prima);
  }

  /**
   * Una volta per fotogramma, prima di disegnare.
   * `corpi` = chi sta nella mappa dedicata (il primo è l'elicottero); `suolo` = quota del terreno sotto la telecamera.
   * L'ombra dell'elicottero si rifà sempre; quelle del mondo quando tocca a loro.
   */
  aggiorna(camera: THREE.PerspectiveCamera, sole: THREE.Vector3, corpi: readonly Corpo[], dischi: readonly DiscoOmbra[], alto: number, suolo: number, dt: number, turni: Turni): void {
    const o = CONFIG.ombre;
    const { valori } = this;
    this.verso.value.copy(sole);
    // --- elicottero, corda e carico: il quadrato più piccolo che li contiene tutti
    const x = new THREE.Vector3(0, 1, 0).cross(sole).normalize();
    const y = new THREE.Vector3().crossVectors(sole, x);
    const estremi = (asse: THREE.Vector3) => {
      const v = corpi.flatMap((c) => [c.centro.dot(asse) - c.raggio, c.centro.dot(asse) + c.raggio]);
      return [Math.min(...v), Math.max(...v)] as [number, number];
    };
    const [ex, ey, ez] = [estremi(x), estremi(y), estremi(sole)];
    const meta = ([a, b]: [number, number]) => (a + b) / 2;
    const centro = new THREE.Vector3().addScaledVector(x, meta(ex)).addScaledVector(y, meta(ey)).addScaledVector(sole, meta(ez));
    const sfuma = (o.sfuma / 2) * Math.min(400, alto / Math.max(0.12, sole.y));
    const serve = Math.max(ex[1] - ex[0], ey[1] - ey[0]) + 2 * sfuma + 0.6;
    // a scatti: se cambiasse di continuo i bordi tremerebbero
    const scatto = 1.12;
    const lato = scatto ** Math.ceil(Math.log(serve) / Math.log(scatto));
    const mezzo = (ez[1] - ez[0]) / 2 + 2;
    this.eli.inquadra(centro, sole, lato, mezzo, mezzo, 0.03, limita(lato / o.elicottero, 0.008, 0.08) * 1.4);
    this.latoEli.value = lato;
    // vicino a terra la sagoma sfumata non si legge: si risparmia di farla
    this.lontana = (sfuma / lato) * o.elicottero > 3.5;
    for (const i of [0, 1]) {
      const c = corpi[i] ?? corpi[0]!;
      valori.corpi[i]!.set(c.centro.x, c.centro.y, c.centro.z, c.raggio);
      const d = dischi[i];
      valori.a[i]!.set(d?.centro.x ?? 0, d?.centro.y ?? 0, d?.centro.z ?? 0, d?.raggio ?? 1);
      // la normale guarda sempre verso il sole: il disco è uguale dalle due parti
      const n = d ? d.normale.clone().multiplyScalar(d.normale.dot(sole) < 0 ? -1 : 1) : new THREE.Vector3(0, 1, 0);
      valori.b[i]!.set(n.x, n.y, n.z, d ? (d.quanto * d.corda * d.pale * o.disco) / (2 * Math.PI * d.raggio) : 0);
      valori.c[i]!.set(d?.pale ?? 1, d?.fase ?? 0, d?.piano ? o.sfarfallio : 0, 0);
    }

    const avanti = camera.getWorldDirection(new THREE.Vector3()).setY(0);
    const qui = (metri: number) => camera.position.clone().addScaledVector(avanti, metri).setY(suolo);
    const basso = Math.max(0.12, sole.y);
    this.attesa += dt;
    // --- mondo lontano: solo quando ci si è spostati, o il sole è andato avanti
    const lontano = qui(o.areaLarga * 0.28);
    const via = lontano.distanceTo(this.larga.centro);
    const vecchia = (this.attesa > 0.4 && (via > o.areaLarga * 0.1 || sole.distanceTo(this.soleLarga) > 0.004)) || this.attesa > o.ogniLarga;
    if (via > o.areaLarga * 0.45 || (vecchia && turni.raro())) {
      const lungo = Math.min(2500, (o.areaLarga * 0.75) / basso + 150);
      this.larga.inquadra(lontano, sole, o.areaLarga, lungo, lungo, 0.6, 0.35);
      this.soleLarga.copy(sole);
      this.attesa = 0;
    }
    // --- mondo vicino: attorno a dove si guarda, un fotogramma sì e uno no
    const vicino = qui(o.areaVicina * 0.3);
    const salto = vicino.distanceTo(this.vicina.centro) > o.areaVicina * 0.15;
    if (salto || turni.vicine) {
      const lungo = Math.min(1100, (o.areaVicina * 0.75) / basso + 60);
      this.vicina.inquadra(vicino, sole, o.areaVicina, lungo, lungo, 0.09, 0.045);
    }
  }

  /** Obbliga a rifare tutte le mappe al prossimo disegno. */
  daRifare(): void {
    this.vicina.centro.x = this.larga.centro.x = 1e9;
  }
}
