import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, clamp, dFdx, dFdy, distance, float, Fn, If, int, ivec2, max, mix, normalize, positionLocal, positionWorld, property, smoothstep, texture, textureLoad, transformNormalToView, uniform, varying, vec2, vec3 } from 'three/tsl';
import { CONFIG } from '../config';
import { contatto } from '../fx/contatto';
import { leggiImpronta } from '../fx/nuvola';
import { dalCentro, onda, raso, scia } from '../fx/scia';
import { FONDI } from '../fx/superfici';
import { limita } from '../physics/numeri';
import type { MondoAperto } from './genera';
import { luceFaro } from './faro';
import { luce } from './luce';
import { LUOGHI } from './luoghi';
import { MaterialeOpaco } from './opaco';
import { Riquadri } from './riquadri';
import { MATERIALI } from './suolo';
import type { Superfici } from './superfici';

type Numero = THREE.Node<'float'>;
type Coppia = THREE.Node<'vec2'>;
type Terna = THREE.Node<'vec3'>;

/** Disturbo ripetibile senza giunture: due scale diverse in due canali. */
export function creaGrana(): THREE.DataTexture {
  const n = 256;
  const dati = new Uint8Array(n * n * 4);
  const strato = (celle: number, seme: number) => {
    const v = new Float32Array(celle * celle);
    let s = seme;
    for (let i = 0; i < v.length; i++) v[i] = (s = (s * 16807) % 2147483647) / 2147483647;
    return (x: number, y: number) => {
      const [u, w] = [(x / n) * celle, (y / n) * celle];
      const [i, j] = [Math.floor(u), Math.floor(w)];
      const l = (t: number) => t * t * (3 - 2 * t);
      const g = (a: number, b: number) => v[((j + b) % celle) * celle + ((i + a) % celle)]!;
      const [fu, fw] = [l(u - i), l(w - j)];
      return (g(0, 0) * (1 - fu) + g(1, 0) * fu) * (1 - fw) + (g(0, 1) * (1 - fu) + g(1, 1) * fu) * fw;
    };
  };
  const canali = [[[8, 11], [16, 12], [32, 13], [64, 14]], [[32, 21], [64, 22], [128, 23], [256, 24]]].map((c) => c.map(([a, b]) => strato(a!, b!)));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const k = (y * n + x) * 4;
      canali.forEach((c, i) => {
        let t = 0;
        let peso = 0.5;
        for (const f of c) (t += f(x, y) * peso), (peso *= 0.55);
        dati[k + i] = limita((t / 1.02 - 0.5) * 1.9 + 0.5, 0, 1) * 255;
      });
      dati[k + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(dati, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Due mappe da due numeri per punto in una sola da quattro: una scheda video legge al massimo 16 immagini per materiale, e il terreno le usa tutte. */
function affianca(a: Uint8Array, b: Uint8Array): Uint8Array {
  const esce = new Uint8Array(a.length * 2);
  for (let i = 0; i < a.length; i += 2) esce.set([a[i]!, a[i + 1]!, b[i]!, b[i + 1]!], i * 2);
  return esce;
}

export function immagine(dati: Uint8Array, n: number, formato: THREE.PixelFormat, morbida = true): THREE.DataTexture {
  const t = new THREE.DataTexture(dati as Uint8Array<ArrayBuffer>, n, n, formato);
  // righe di lunghezza dispari: senza questo i dati si leggerebbero sfalsati
  t.unpackAlignment = 1;
  if (morbida) {
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
  }
  t.needsUpdate = true;
  return t;
}

/** Quanto c'è di ogni materiale in un punto, più ciò che ne cambia la tinta. */
interface Pesi {
  strati: Partial<Record<(typeof MATERIALI)[number], Numero>>;
  /** Tinta delle colture e quanto applicarla. */
  tinta: Terna;
  campo: Numero;
  /** Ombra degli alberi. */
  scuro: Numero;
  /** Normale del terreno nel mondo. */
  normale: Terna;
}

/** Metri coperti da una ripetizione di ogni superficie. */
const SCALE: Record<(typeof MATERIALI)[number], number> = { sabbia: 5, erba: 2.6, secca: 3.1, roccia: 9, ghiaia: 2.4, fango: 4, neve: 5, terra: 3.4, asfalto: 4, sottobosco: 3 };

/**
 * Terreno a riquadri di grandezza diversa: vicino ha gli stessi triangoli della fisica, lontano sempre meno.
 * Tra un livello e l'altro la forma cambia poco a poco, quindi non ci sono né scatti né fessure. Un solo disegno per tutti.
 */
export class Terreno {
  readonly gruppo = new THREE.Group();
  private readonly scelti: Riquadri;
  private readonly occhio = uniform(new THREE.Vector3());
  private readonly grana = creaGrana();
  /** Le altezze del terreno, come le legge la scheda video. */
  private readonly quote: THREE.DataTexture;

  constructor(private readonly mondo: MondoAperto, private readonly superfici: Superfici) {
    const { rilievo, suolo } = mondo;
    const n = rilievo.celle + 1;
    const quote = new THREE.DataTexture(rilievo.griglia as Float32Array<ArrayBuffer>, n, n, THREE.RedFormat, THREE.FloatType);
    quote.needsUpdate = true;
    this.quote = quote;
    const materiale = new MaterialeOpaco({ name: 'terreno' });
    this.forma(materiale, quote, n);
    // le immagini si creano qui, una volta sola: la funzione qui sotto riparte ogni volta che la scheda video prepara un programma nuovo
    const mappe = [immagine(affianca(mondo.pendenze, suolo.vie), n, THREE.RGBAFormat), immagine(suolo.duri, n, THREE.RGBAFormat), immagine(suolo.verdi, suolo.mezzi, THREE.RGBAFormat), immagine(suolo.colture, n, THREE.RedFormat, false)] as const;
    this.aspetto(materiale, () => this.pesi(...mappe, n));

    const { foglia, livelli, dettaglio } = CONFIG.terreno;
    this.scelti = new Riquadri({
      lato: rilievo.lato, foglia, passo: rilievo.passo, livelli, dettaglio, massimo: 1400, sempre: 140,
      quote: (livello, r, c, b) => {
        const e = mondo.estremi[livello]!;
        const k = (r * (rilievo.celle / foglia / 2 ** livello) + c) * 2;
        b.min.y = e[k]!;
        b.max.y = e[k + 1]!;
        // il fondale sotto l'acqua che non lascia passare lo sguardo non si disegna
        return b.max.y > -CONFIG.mare.opaca - 4;
      },
    });
    const mesh = new THREE.Mesh(this.scelti.geometria, materiale);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.name = 'terreno';
    this.gruppo.add(mesh, this.orizzonte());
  }

  /** Quota del terreno in un punto (x, z), per ciò che vola rasoterra. Da usare nei vertici. */
  readonly quota = (p: Coppia): Numero => {
    const { lato, passo, celle } = this.mondo.rilievo;
    return Fn(() => {
      const c = p.add(lato / 2).div(passo).clamp(0, celle - 0.01).toVar();
      const n = ivec2(c.floor()).toVar();
      const f = c.fract().toVar();
      const q = (a: number, b: number) => textureLoad(this.quote, n.add(ivec2(a, b))).r;
      return mix(mix(q(0, 0), q(1, 0), f.x), mix(q(0, 1), q(1, 1), f.x), f.y);
    })() as unknown as Numero;
  };

  /** Posizione dei vertici: quota letta dalla mappa, che verso il bordo del livello diventa quella del livello più grosso. */
  private forma(m: THREE.MeshStandardNodeMaterial, quote: THREE.DataTexture, n: number): void {
    const { lato, passo } = this.mondo.rilievo;
    m.positionNode = Fn(() => {
      const posto = attribute<'vec4'>('posto', 'vec4');
      const v = positionLocal.xz;
      const xz = v.mul(posto.z).add(posto.xy).toVar();
      const limite = (p: THREE.Node<'ivec2'>) => clamp(p as never, int(0) as never, int(n - 1) as never) as unknown as THREE.Node<'ivec2'>;
      const nodo = ivec2(xz.add(lato / 2).div(passo).add(0.5)).toVar();
      const quota = textureLoad(quote, limite(nodo)).r.toVar();
      const quanto = distance(vec3(xz.x, quota, xz.y), this.occhio).sub(posto.w.mul(0.75)).div(posto.w.mul(0.24)).clamp().toVar();
      // solo i vertici che nel livello più grosso non ci sono: vanno a metà tra i loro due vicini
      const salto = ivec2(v.mod(2).mul(posto.z.div(passo)).add(0.5)).toVar();
      const media = textureLoad(quote, limite(nodo.sub(salto))).r.add(textureLoad(quote, limite(nodo.add(salto))).r).mul(0.5);
      return vec3(xz.x, mix(quota, media, quanto), xz.y);
    })();
  }

  /** Legge le mappe del terreno e decide i materiali. */
  private pesi(pendenzeVie: THREE.DataTexture, duri: THREE.DataTexture, verdi: THREE.DataTexture, colture: THREE.DataTexture, n: number): Pesi {
    const { lato, passo } = this.mondo.rilievo;
    const p = positionWorld.xz;
    // i dati stanno al centro dei punti dell'immagine
    const nodo = p.add(lato / 2).div(passo).add(0.5);
    const uv = nodo.div(n);
    const { mezzi } = this.mondo.suolo;
    const uvMezzi = p.add(lato / 2).div(passo * 2).add(0.5).div(mezzi);
    const prima = texture(pendenzeVie, uv).toVar();
    const xz = prima.rg.mul(255).sub(128).div(127).toVar();
    const normale = vec3(xz.x, xz.dot(xz).oneMinus().max(0.01).sqrt(), xz.y).toVar();

    const fine = texture(this.grana, p.div(23)).g.toVar();
    const media = texture(this.grana, p.div(131)).r.toVar();
    const d = texture(duri, uv).toVar();
    const v = texture(verdi, uvMezzi).toVar();
    const via = prima.ba.toVar();
    // i bordi tra due materiali diventano irregolari
    const sbava = fine.sub(0.5).mul(0.9).add(media.sub(0.5).mul(0.5)).toVar();
    const rompi = (x: Numero): Numero => x.add(sbava.mul(x).mul(x.oneMinus()).mul(2.2)).clamp().toVar() as Numero;
    const [sabbia, roccia, ghiaia, fango] = [d.r, d.g, d.b, d.a].map((x) => rompi(x as Numero)) as [Numero, Numero, Numero, Numero];
    const [neve, terra, bosco] = [v.r, v.g, v.b].map((x) => rompi(x as Numero)) as [Numero, Numero, Numero];

    // campi coltivati: grano, arato, erba medica, uno diverso dall'altro, con i solchi
    const codice = texture(colture, uv).r.mul(255).add(0.5).floor().toVar();
    const t = codice.div(16).floor().div(15).toVar();
    const sterrata = codice.mod(2).toVar();
    const confine = via.g.add(sbava.mul(0.12));
    const campo = smoothstep(0.26, 0.32, confine).toVar() as Numero;
    const siepe = smoothstep(0.03, 0.2, confine).mul(campo.oneMinus()).toVar();
    const grano = smoothstep(0.3, 0.32, t).mul(smoothstep(0.64, 0.66, t).oneMinus()).mul(campo).toVar();
    const arato = smoothstep(0.64, 0.66, t).mul(campo).toVar();
    const medica = campo.sub(grano).sub(arato).max(0);
    const verso = vec2(t.mul(41).sin(), t.mul(41).cos());
    const solchi = p.dot(verso).mul(1.9).sin().mul(0.5).add(0.5).mul(smoothstep(300, 60, positionWorld.distance(cameraPosition))).toVar();
    const tinta = vec3(1.12, 1.02, 0.78).mul(grano).add(vec3(0.62, 0.55, 0.52).mul(arato)).add(vec3(0.72, 0.95, 0.62).mul(medica)).mul(solchi.mul(0.35).oneMinus().add(0.1));

    // strade: da lontano si vedono solo grazie a questa mappa, da vicino quelle asfaltate hanno la loro superficie
    const metri = via.r.mul(31.875);
    const bianca = smoothstep(3.3, 1.9, metri.add(sbava.mul(1.4))).mul(sterrata).toVar();
    const banchina = smoothstep(6.4, 4.4, metri.add(sbava.mul(2.2))).mul(sterrata.oneMinus()).toVar();
    const lontana = smoothstep(500, 900, positionWorld.distance(cameraPosition));
    const nera = smoothstep(6, 2.5, metri).mul(sterrata.oneMinus()).mul(lontana).toVar();

    const libero = max(bianca, max(banchina, nera)).oneMinus().toVar();
    const coperto = sabbia.add(roccia).add(ghiaia).add(fango).add(neve).add(terra).clamp().toVar();
    const prato = coperto.oneMinus();
    // dove la terra è magra l'erba ingiallisce
    const magro = smoothstep(0.42, 0.78, media.mul(0.7).add(fine.mul(0.3))).mul(0.75).toVar();
    const sotto = bosco.mul(prato).toVar();
    const verde = prato.sub(sotto).max(0).toVar();
    return {
      strati: {
        sabbia: sabbia.mul(libero) as Numero,
        roccia: roccia.mul(libero) as Numero,
        ghiaia: ghiaia.mul(libero).add(banchina.mul(0.45)) as Numero,
        fango: fango.mul(libero) as Numero,
        neve: neve.mul(libero) as Numero,
        terra: terra.add(verde.mul(arato)).mul(libero).add(bianca).add(banchina.mul(0.55)) as Numero,
        asfalto: nera as Numero,
        sottobosco: sotto.mul(libero) as Numero,
        secca: verde.mul(max(grano, magro.mul(campo.oneMinus()))).mul(libero) as Numero,
        erba: verde.mul(arato.oneMinus()).mul(max(grano, magro.mul(campo.oneMinus())).oneMinus()).mul(libero) as Numero,
      },
      tinta: mix(vec3(1), tinta, campo.mul(prato).mul(libero)).mul(mix(vec3(1), vec3(0.6, 0.72, 0.5), siepe.mul(0.8).mul(prato))) as Terna,
      campo,
      scuro: v.a.mul(libero) as Numero,
      normale,
    };
  }

  /** Colore, rilievo e ruvidità: da due a quattro superfici vere mescolate, le altre non si leggono nemmeno. */
  private aspetto(m: THREE.MeshStandardNodeMaterial, prepara: () => Pesi): void {
    const { colore, rilievo } = this.superfici;
    // calcolate insieme al colore, lette subito dopo dalla luce
    const normaleFinita = property('vec3', 'normaleTerreno');
    const ruvidoFinito = property('float', 'ruvidoTerreno');
    const tintaFinita = property('vec3', 'tintaTerreno');
    m.colorNode = Fn(() => {
      const { strati, tinta, scuro, normale } = prepara();
      const p = positionWorld.toVar();
      const d = p.distance(cameraPosition).toVar();
      const [px, py] = [dFdx(p).toVar(), dFdy(p).toVar()];
      const c = vec3(0).toVar();
      const n = vec2(0).toVar();
      const r = float(0).toVar();
      const totale = float(0.0001).toVar();
      const larga = texture(this.grana, p.xz.div(790)).r;
      const media = texture(this.grana, p.xz.div(61)).g;
      const vicino = smoothstep(420, 160, d).toVar();

      const legge = (i: number, uv: Coppia, dx: Coppia, dy: Coppia, scala: number) => {
        const a = texture(colore, uv.div(scala)).depth(int(i)).grad(dx.div(scala), dy.div(scala)).rgb;
        // la stessa superficie molto più larga: toglie la ripetizione che si vede dall'alto
        const lunga = scala * 6.7;
        const b = texture(colore, uv.div(lunga).add(vec2(0.31, 0.17))).depth(int(i)).grad(dx.div(lunga), dy.div(lunga)).rgb;
        const s = texture(rilievo, uv.div(scala)).depth(int(i)).grad(dx.div(scala), dy.div(scala));
        return { colore: mix(b, a.mul(0.6).add(b.mul(0.4)), vicino) as Terna, segno: s };
      };
      MATERIALI.forEach((nome, i) => {
        const peso = strati[nome];
        if (!peso) return;
        const w = peso.toVar();
        If(w.greaterThan(0.03), () => {
          const scala = SCALE[nome];
          const tinge = vec3(0).toVar();
          const segno = vec3(0).toVar();
          const alto = float(0).toVar();
          if (nome === 'roccia') {
            // sulle pareti la superficie si stende di lato, altrimenti si stira
            const an = normale.abs().pow(vec3(3)).toVar();
            const parti = an.div(an.x.add(an.y).add(an.z)).toVar();
            const lati: [Numero, Coppia, Coppia, Coppia][] = [
              [parti.x as Numero, p.zy.mul(vec2(1, -1)) as Coppia, px.zy.mul(vec2(1, -1)) as Coppia, py.zy.mul(vec2(1, -1)) as Coppia],
              [parti.y as Numero, p.xz as Coppia, px.xz as Coppia, py.xz as Coppia],
              [parti.z as Numero, p.xy.mul(vec2(1, -1)) as Coppia, px.xy.mul(vec2(1, -1)) as Coppia, py.xy.mul(vec2(1, -1)) as Coppia],
            ];
            for (const [quanto, uv, dx, dy] of lati) {
              If(quanto.greaterThan(0.04), () => {
                const l = legge(i, uv, dx, dy, scala);
                tinge.addAssign(l.colore.mul(quanto));
                segno.addAssign(vec3(l.segno.rg.sub(0.5), l.segno.b).mul(quanto));
                alto.addAssign(l.segno.a.mul(quanto));
              });
            }
            // strati quasi orizzontali, piegati: grigi, chiari e ocra; e canaloni scuri che scendono lungo la parete
            const piega = media.sub(0.5).mul(24).add(larga.sub(0.5).mul(150)).toVar();
            const lungo = p.x.add(p.z).toVar();
            const [lx, ly] = [px.x.add(px.z), py.x.add(py.z)];
            const vena = (a: number, b: number) => texture(this.grana, vec2(lungo.div(a), p.y.add(piega).div(b))).grad(vec2(lx.div(a), px.y.div(b)), vec2(ly.div(a), py.y.div(b)));
            const strato = vena(1500, 210).r.toVar();
            const banco = vena(260, 34).g.toVar();
            const solco = smoothstep(0.52, 0.3, texture(this.grana, vec2(lungo.div(95), p.y.div(620))).grad(vec2(lx.div(95), px.y.div(620)), vec2(ly.div(95), py.y.div(620))).g).mul(smoothstep(0.93, 0.7, normale.y)).toVar();
            tinge.mulAssign(mix(vec3(0.5, 0.53, 0.6), vec3(0.96, 0.98, 1.02), smoothstep(0.36, 0.64, strato)));
            tinge.mulAssign(mix(vec3(0.7, 0.7, 0.72), vec3(1.1, 1.08, 1.04), smoothstep(0.38, 0.6, banco)));
            tinge.mulAssign(mix(vec3(1), vec3(0.6, 0.61, 0.64), solco));
          } else {
            const l = legge(i, p.xz as Coppia, px.xz as Coppia, py.xz as Coppia, scala);
            tinge.assign(l.colore);
            segno.assign(vec3(l.segno.rg.sub(0.5), l.segno.b));
            alto.assign(l.segno.a);
          }
          // dove due superfici si incontrano spunta quella più alta
          const forza = w.mul(mix(float(1), alto.mul(1.6).add(0.2), vicino)).toVar();
          c.addAssign(tinge.mul(forza));
          n.addAssign(segno.xy.mul(forza));
          r.addAssign(segno.z.mul(forza));
          totale.addAssign(forza);
        });
      });
      c.divAssign(totale);
      n.divAssign(totale);
      // la spiaggia bagnata è più scura
      const bagnato = max(smoothstep(1.1, 0.35, p.y).mul(smoothstep(-3, -1, p.y)).mul(0.45), luce.bagnato.mul(CONFIG.pioggia.scurisce).mul((strati.neve ?? float(0)).oneMinus())).toVar();
      ruvidoFinito.assign(r.div(totale).mul(0.4).add(0.6).sub(bagnato.mul(0.5)));
      normaleFinita.assign(normalize(vec3(normale.x.add(n.x.mul(vicino).mul(1.5)), normale.y, normale.z.sub(n.y.mul(vicino).mul(1.5)))));
      tintaFinita.assign(c.mul(CONFIG.terreno.chiarezza).mul(tinta).mul(larga.mul(0.55).add(media.mul(0.25)).add(0.62)).mul(scuro.mul(0.6).oneMinus()).mul(bagnato.oneMinus()));
      // solo il terreno vicino: quello all'orizzonte non si soffia
      if (strati.neve && strati.terra) this.soffiato(strati, p as unknown as Terna, d as unknown as Numero, tintaFinita as never);
      return tintaFinita;
    })();
    m.emissiveNode = tintaFinita.mul(luceFaro(positionWorld));
    m.normalNode = transformNormalToView(normaleFinita);
    m.aoNode = contatto();
    m.roughnessNode = ruvidoFinito;
  }

  /** Sabbia, neve e terra sotto il rotore: veli che corrono via rasoterra, e per un po' il segno del soffio. */
  private soffiato(strati: Pesi['strati'], p: Terna, d: Numero, tinta: Terna & { assign(v: unknown): void; mulAssign(v: unknown): void }): void {
    If(d.lessThan(260), () => {
      const sciolta = strati.sabbia!.add(strati.neve!).add(strati.terra!.mul(0.5)).clamp().toVar();
      const segno = leggiImpronta(p.xz as Coppia).y.mul(sciolta).toVar();
      If(segno.greaterThan(0.01), () => {
        // pulita a chiazze: dove il vento ha tolto lo strato di sopra la sabbia è più scura e compatta
        const chiazze = texture(this.grana, p.xz.div(9)).g.mul(0.65).add(texture(this.grana, p.xz.div(2.6)).r.mul(0.35)).toVar();
        tinta.mulAssign(mix(float(1), mix(float(0.8), float(1.07), smoothstep(0.32, 0.66, chiazze)), segno.mul(0.85)));
      });
      const v = raso(p.xz as Coppia).length().toVar();
      // il prato si piega a onde che corrono verso fuori: si schiarisce dove l'erba mostra il rovescio
      const prato = strati.erba!.add(strati.secca!).clamp().toVar();
      If(v.greaterThan(2).and(prato.greaterThan(0.05)), () => {
        const storta = texture(this.grana, p.xz.div(11)).r.mul(3).toVar();
        const cresta = onda(p.xz.add(storta) as unknown as Coppia, 4.6, 8).mul(0.6).add(onda(p.xz.sub(storta) as unknown as Coppia, 1.9, 11).mul(0.4)).toVar();
        tinta.mulAssign(cresta.mul(0.2).add(0.1).mul(smoothstep(2, 14, v)).mul(prato).add(1));
      });
      If(v.greaterThan(5).and(sciolta.greaterThan(0.05)), () => {
        // strisce allungate nel verso del vento, che scorrono via a due velocità
        const q = dalCentro(p.xz as Coppia).toVar();
        const lungo = q.length().toVar();
        const giro = q.y.atan(q.x).div(Math.PI * 2).toVar();
        const striscia = (n: number, passo: number, corre: number) => texture(this.grana, vec2(giro.mul(n), lungo.div(passo).sub(scia.tempo.mul(corre / passo)))).level(float(1)).g;
        const veli = smoothstep(0.36, 0.74, striscia(5, 34, 13).mul(0.5).add(striscia(11, 17, 19).mul(0.3)).add(striscia(23, 9, 24).mul(0.2))).mul(smoothstep(5, 17, v)).mul(sciolta).toVar();
        const chiara = mix(vec3(...FONDI.sabbia.tinta), vec3(...FONDI.neve.tinta), strati.neve!.clamp()).mul(0.8);
        tinta.assign(mix(tinta, chiara, veli.mul(0.42)));
      });
    });
  }

  /** Fin dove arriva l'occhio: poca geometria, stesse superfici, materiali scelti da pendenza e quota. */
  private orizzonte(): THREE.Mesh {
    const lontano = this.mondo.rilievo.intorno!;
    const mezzo = LUOGHI.lato / 2;
    const linee: number[] = [];
    // dentro la mappa un solo giro di riquadri, più basso, per non lasciare fessure sul confine
    for (let x = -mezzo; x <= mezzo; x += lontano.passo) linee.push(x);
    const fuori: number[] = [];
    let passo = lontano.passo;
    let x = mezzo + passo;
    while (x < lontano.lato / 2) (fuori.push(x), (passo = Math.min(640, passo * 1.06)), (x += passo));
    fuori.push(lontano.lato / 2);
    const assi = [...fuori.map((v) => -v).reverse(), ...linee, ...fuori];
    const n = assi.length;
    const pos = new Float32Array(n * n * 3);
    const nor = new Float32Array(n * n * 3);
    const interno = (v: number) => Math.abs(v) < mezzo - 1;
    assi.forEach((z, r) => assi.forEach((v, c) => {
      pos.set([v, lontano.altezza(v, z) - (interno(v) && interno(z) ? 14 : 0), z], (r * n + c) * 3);
      nor.set(lontano.normale(v, z, 80), (r * n + c) * 3);
    }));
    const indici: number[] = [];
    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n - 1; c++) {
        const [a, b, e, f] = [assi[c]!, assi[c + 1]!, assi[r]!, assi[r + 1]!];
        const dentro = Math.max(Math.abs(a), Math.abs(b)) < mezzo - 1 && Math.max(Math.abs(e), Math.abs(f)) < mezzo - 1;
        const k = r * n + c;
        // sotto il mare aperto non si vede nulla
        const fondo = [k, k + 1, k + n, k + n + 1].every((i) => pos[i * 3 + 1]! < -25);
        if (dentro || fondo) continue;
        indici.push(k, k + n, k + n + 1, k, k + n + 1, k + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(indici);
    const m = new MaterialeOpaco({ name: 'orizzonte' });
    this.aspetto(m, () => {
      const p = positionWorld;
      const normale = normalize(varying(attribute<'vec3'>('normal', 'vec3'))).toVar();
      const [macchie, spigoli] = [texture(this.grana, p.xz.div(1900)).r.toVar(), texture(this.grana, p.xz.div(430)).g.toVar()];
      const ripido = normale.y.oneMinus();
      const alta = p.y.add(macchie.sub(0.5).mul(260)).toVar();
      const roccia = max(smoothstep(0.12, 0.3, ripido.add(spigoli.sub(0.5).mul(0.2))), smoothstep(620, 860, alta).mul(0.8)).mul(smoothstep(0.02, 0.06, ripido)).toVar();
      const sabbia = smoothstep(3.4, 1.6, p.y).toVar();
      const bosco = smoothstep(0.4, 0.62, macchie.mul(0.6).add(spigoli.mul(0.4))).mul(smoothstep(700, 560, alta)).mul(smoothstep(6, 30, p.y)).mul(0.8).toVar();
      const resta = roccia.oneMinus().mul(sabbia.oneMinus()).toVar();
      return {
        strati: {
          roccia: roccia as Numero,
          sabbia: sabbia.mul(roccia.oneMinus()) as Numero,
          sottobosco: resta.mul(bosco) as Numero,
          secca: resta.mul(bosco.oneMinus()).mul(0.35) as Numero,
          erba: resta.mul(bosco.oneMinus()).mul(0.65) as Numero,
        },
        tinta: vec3(1) as Terna,
        campo: float(0) as Numero,
        scuro: bosco.mul(0.75) as Numero,
        normale,
      };
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'orizzonte';
    mesh.frustumCulled = false;
    return mesh;
  }

  aggiorna(camera: THREE.PerspectiveCamera, giu: THREE.PerspectiveCamera | null): void {
    this.occhio.value.copy(camera.position);
    this.scelti.aggiorna(camera, giu);
  }

  get riquadri(): number {
    return this.scelti.quanti;
  }
}
