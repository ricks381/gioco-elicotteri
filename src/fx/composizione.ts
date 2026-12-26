import * as THREE from 'three/webgpu';
import { float, Fn, If, ivec2, renderOutput, screenUV, sin, smoothstep, texture, uniform, vec2, vec4 } from 'three/tsl';
import { CONFIG } from '../config';
import type { Motore } from '../core/motore';
import type { Coppia, Numero, Quaterna } from './tipi';

/** Distanza dalla telecamera, lungo lo sguardo, di ciò che è stato disegnato in un punto dell'immagine. */
export type Fondo = (dove: Coppia) => Numero;

/**
 * Mette insieme l'immagine finale: il mondo, poi polvere e spruzzi a metà risoluzione, infine i colori per lo schermo.
 * La strada è sempre la stessa, anche senza polvere: cambiarla in volo farebbe rifare tutti i programmi.
 */
export class Composizione {
  /** Il mondo. Stesse caratteristiche dell'immagine del riquadro: vedi `Riquadro`. */
  readonly mondo: THREE.RenderTarget;
  /** Ciò che sta sospeso nell'aria, disegnato a parte e più piccolo. */
  readonly aria = new THREE.Scene();
  /** Falso quando nell'aria non c'è niente: non si disegna e non costa. */
  sospesa = false;
  /** Aria calda dietro gli scarichi: inizio e fine del getto sullo schermo; poi raggi, distanza, grandezza di un metro. */
  readonly calore = {
    quanto: uniform(0),
    tempo: uniform(0),
    aspetto: uniform(1),
    getti: [uniform(new THREE.Vector4()), uniform(new THREE.Vector4())],
    raggi: [uniform(new THREE.Vector4()), uniform(new THREE.Vector4())],
  };
  private readonly velo: THREE.RenderTarget;
  private readonly pieno = uniform(new THREE.Vector2(1, 1));
  private readonly mezzo = uniform(new THREE.Vector2(1, 1));
  private readonly vicino = uniform(CONFIG.disegno.vicino);
  private readonly lontano = uniform(CONFIG.disegno.lontano);
  private readonly attiva = uniform(0);
  private readonly finale: THREE.RenderPipeline;
  private readonly rovesciata: boolean;

  constructor(private readonly motore: Motore) {
    const { renderer } = motore;
    this.rovesciata = (renderer as unknown as { reversedDepthBuffer: boolean }).reversedDepthBuffer;
    const profondita = new THREE.DepthTexture(1, 1, THREE.FloatType);
    this.mondo = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, colorSpace: THREE.LinearSRGBColorSpace, depthTexture: profondita });
    this.velo = new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false, colorSpace: THREE.LinearSRGBColorSpace });
    this.finale = new THREE.RenderPipeline(renderer);
    this.finale.outputColorTransform = false;
    this.finale.outputNode = renderOutput(this.disegno(), renderer.toneMapping, renderer.outputColorSpace);
  }

  /** `dove` = frazioni dello schermo, dall'angolo in alto a sinistra. */
  readonly fondo: Fondo = (dove) => {
    const p = ivec2(dove.mul(this.pieno).clamp(vec2(0), this.pieno.sub(1)));
    const d = texture(this.mondo.depthTexture!).load(p as never).r;
    const { vicino: n, lontano: f } = this;
    const z = this.rovesciata ? n.mul(f).div(d.mul(f.sub(n)).add(n)) : n.mul(f).div(f.sub(d.mul(f.sub(n))));
    return z as unknown as Numero;
  };

  private disegno(): Quaterna {
    return Fn(() => {
      const dove = screenUV.toVar();
      If(this.calore.quanto.greaterThan(0), () => {
        dove.addAssign(this.tremola());
      });
      const c = texture(this.mondo.texture, dove).level(float(0)).rgb.toVar();
      If(this.attiva.greaterThan(0), () => {
        const v = this.ingrandisci();
        c.assign(c.mul(v.a.oneMinus().max(0)).add(v.rgb));
      });
      return vec4(c, 1);
    })() as unknown as Quaterna;
  }

  /** Di quanto l'aria calda sposta ciò che si vede dietro. */
  private tremola(): Coppia {
    const { quanto, tempo, aspetto, getti, raggi } = this.calore;
    const sposta = vec2(0).toVar();
    getti.forEach((g, i) => {
      const r = raggi[i]!;
      const p = vec2(screenUV.x.mul(aspetto), screenUV.y).sub(g.xy).toVar();
      const asse = g.zw.sub(g.xy).toVar();
      const lungo = asse.length().max(1e-4).toVar();
      const verso = asse.div(lungo).toVar();
      const avanti = p.dot(verso).toVar();
      const t = avanti.div(lungo).toVar();
      const largo = r.x.add(r.y.sub(r.x).mul(t.clamp(0, 1))).max(1e-5);
      const fianco = p.x.mul(verso.y).sub(p.y.mul(verso.x)).toVar();
      const forma = smoothstep(1, 0.25, fianco.abs().div(largo)).mul(smoothstep(-0.02, 0.05, t)).mul(smoothstep(1, 0.25, t)).toVar();
      If(forma.greaterThan(0.004).and(r.w.greaterThan(0)), () => {
        // solo ciò che sta dietro al getto
        If(this.fondo(screenUV as unknown as Coppia).greaterThan(r.z), () => {
          const [u, w] = [avanti.div(r.w).toVar(), fianco.div(r.w).toVar()];
          const corre = u.sub(tempo.mul(9)).toVar();
          const onda = vec2(
            sin(corre.mul(11).add(w.mul(17)).add(i * 2)).add(sin(corre.mul(23).sub(w.mul(31)))).add(sin(corre.mul(5.3).add(w.mul(43))).mul(0.7)),
            sin(corre.mul(13).sub(w.mul(19)).add(i * 3)).add(sin(corre.mul(29).add(w.mul(27)))).add(sin(corre.mul(6.1).sub(w.mul(39))).mul(0.7)),
          );
          sposta.addAssign(onda.mul(forma).mul(r.w).mul(quanto).mul(CONFIG.scarichi.trema * 0.4));
        });
      });
    });
    return vec2(sposta.x.div(aspetto), sposta.y) as unknown as Coppia;
  }

  /** Riporta il velo a grandezza piena: vicino ai bordi prende solo i punti che stanno alla stessa distanza, così la polvere non sbava sull'elicottero. */
  private ingrandisci(): Quaterna {
    const p = screenUV.mul(this.mezzo).sub(0.5).toVar();
    const i = p.floor().toVar();
    const f = p.sub(i).toVar();
    const z = this.fondo(screenUV as unknown as Coppia).toVar();
    const somma = vec4(0).toVar();
    const peso = float(0).toVar();
    for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      const uv = i.add(vec2(a + 0.5, b + 0.5)).div(this.mezzo).toVar();
      const zi = this.fondo(uv as unknown as Coppia);
      const w = (a ? f.x : f.x.oneMinus()).mul(b ? f.y : f.y.oneMinus()).add(0.002).div(zi.sub(z).abs().div(zi.min(z)).mul(18).add(0.02)).toVar();
      somma.addAssign(texture(this.velo.texture, uv).level(float(0)).mul(w));
      peso.addAssign(w);
    }
    return somma.div(peso) as unknown as Quaterna;
  }

  /** Prepara in anticipo i programmi di ciò che apparirà solo in volo. */
  async prepara(camera: THREE.PerspectiveCamera): Promise<void> {
    const { renderer } = this.motore;
    this.misura();
    renderer.setRenderTarget(this.velo);
    await renderer.compileAsync(this.aria, camera);
    renderer.setRenderTarget(null);
  }

  private misura(): void {
    const { width, height } = this.motore.renderer.domElement;
    if (this.mondo.width === width && this.mondo.height === height) return;
    const [l, a] = [Math.max(1, width >> 1), Math.max(1, height >> 1)];
    this.mondo.setSize(width, height);
    this.velo.setSize(l, a);
    this.pieno.value.set(width, height);
    this.mezzo.value.set(l, a);
  }

  /** Dopo un'interruzione della scheda video: stessa ricetta, motore nuovo. */
  rinasci(): void {
    this.finale.renderer = this.motore.renderer;
    this.finale.needsUpdate = true;
  }

  /** Fa disegnare qualcosa nell'immagine del mondo. */
  sulMondo<T>(fai: () => T): T {
    const { renderer } = this.motore;
    this.misura();
    const prima = renderer.getRenderTarget();
    renderer.setRenderTarget(this.mondo);
    const esce = fai();
    renderer.setRenderTarget(prima);
    return esce;
  }

  /** Dopo il mondo: aria e immagine finale. */
  finisci(camera: THREE.PerspectiveCamera): void {
    const { renderer } = this.motore;
    this.attiva.value = this.sospesa ? 1 : 0;
    if (this.sospesa) {
      const chiaro = renderer.getClearAlpha();
      renderer.setClearAlpha(0);
      renderer.setRenderTarget(this.velo);
      renderer.render(this.aria, camera);
      renderer.setRenderTarget(null);
      renderer.setClearAlpha(chiaro);
    }
    this.finale.render();
  }
}
