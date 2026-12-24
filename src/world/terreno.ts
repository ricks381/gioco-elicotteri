import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, clamp, dFdx, dFdy, distance, float, Fn, If, int, ivec2, max, mix, normalize, positionLocal, positionWorld, property, smoothstep, texture, textureLoad, transformNormalToView, uniform, varying, vec2, vec3 } from 'three/tsl';
import { CONFIG } from '../config';
import { limita } from '../physics/numeri';
import type { MondoAperto } from './genera';
import { LUOGHI } from './luoghi';
import { MaterialeOpaco } from './opaco';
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

/** Griglia di un riquadro: vertici numerati da 0 a `celle`. */
function griglia(celle: number): THREE.BufferGeometry {
  const n = celle + 1;
  const pos = new Float32Array(n * n * 3);
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) pos.set([c, 0, r], (r * n + c) * 3);
  const indici: number[] = [];
  for (let r = 0; r < celle; r++) {
    for (let c = 0; c < celle; c++) {
      const a = r * n + c;
      // la diagonale è la stessa usata da Rilievo.altezza
      indici.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(indici);
  return g;
}

function immagine(dati: Uint8Array, n: number, formato: THREE.PixelFormat, morbida = true): THREE.DataTexture {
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

/** Livelli di dettaglio: ogni riquadro si divide in quattro quando la telecamera è abbastanza vicina. */
const MASSIMO = 1400;

/**
 * Terreno a riquadri di grandezza diversa: vicino ha gli stessi triangoli della fisica, lontano sempre meno.
 * Tra un livello e l'altro la forma cambia poco a poco, quindi non ci sono né scatti né fessure. Un solo disegno per tutti.
 */
export class Terreno {
  readonly gruppo = new THREE.Group();
  private readonly posti = new THREE.InstancedBufferAttribute(new Float32Array(MASSIMO * 4), 4);
  private readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  private readonly occhio = uniform(new THREE.Vector3());
  private readonly grana = creaGrana();
  private readonly vista = new THREE.Frustum();
  private readonly scatola = new THREE.Box3();
  private quanti = 0;

  constructor(private readonly mondo: MondoAperto, private readonly superfici: Superfici) {
    const { rilievo, suolo } = mondo;
    const n = rilievo.celle + 1;
    const quote = new THREE.DataTexture(rilievo.griglia as Float32Array<ArrayBuffer>, n, n, THREE.RedFormat, THREE.FloatType);
    quote.needsUpdate = true;
    const materiale = new MaterialeOpaco({ name: 'terreno' });
    this.forma(materiale, quote, n);
    this.aspetto(materiale, () => this.pesi(immagine(mondo.pendenze, n, THREE.RGFormat), immagine(suolo.duri, n, THREE.RGBAFormat), immagine(suolo.verdi, suolo.mezzi, THREE.RGBAFormat), immagine(suolo.vie, n, THREE.RGFormat), immagine(suolo.colture, n, THREE.RedFormat, false), n));

    const base = griglia(CONFIG.terreno.foglia);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    g.setAttribute('posto', this.posti);
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, materiale);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.name = 'terreno';
    this.gruppo.add(this.mesh, this.orizzonte());
  }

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
  private pesi(pendenze: THREE.DataTexture, duri: THREE.DataTexture, verdi: THREE.DataTexture, vie: THREE.DataTexture, colture: THREE.DataTexture, n: number): Pesi {
    const { lato, passo } = this.mondo.rilievo;
    const p = positionWorld.xz;
    // i dati stanno al centro dei punti dell'immagine
    const nodo = p.add(lato / 2).div(passo).add(0.5);
    const uv = nodo.div(n);
    const { mezzi } = this.mondo.suolo;
    const uvMezzi = p.add(lato / 2).div(passo * 2).add(0.5).div(mezzi);
    const xz = texture(pendenze, uv).rg.mul(255).sub(128).div(127).toVar();
    const normale = vec3(xz.x, xz.dot(xz).oneMinus().max(0.01).sqrt(), xz.y).toVar();

    const fine = texture(this.grana, p.div(23)).g.toVar();
    const media = texture(this.grana, p.div(131)).r.toVar();
    const d = texture(duri, uv).toVar();
    const v = texture(verdi, uvMezzi).toVar();
    const via = texture(vie, uv).toVar();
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
    m.colorNode = Fn(() => {
      const { strati, tinta, scuro, normale } = prepara();
      const p = positionWorld.toVar();
      const [px, py] = [dFdx(p).toVar(), dFdy(p).toVar()];
      const d = p.distance(cameraPosition).toVar();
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
      const bagnato = smoothstep(1.1, 0.35, p.y).mul(smoothstep(-3, -1, p.y)).mul(0.45);
      ruvidoFinito.assign(r.div(totale).mul(0.4).add(0.6).sub(bagnato.mul(0.5)));
      normaleFinita.assign(normalize(vec3(normale.x.add(n.x.mul(vicino).mul(1.5)), normale.y, normale.z.sub(n.y.mul(vicino).mul(1.5)))));
      return c.mul(CONFIG.terreno.chiarezza).mul(tinta).mul(larga.mul(0.55).add(media.mul(0.25)).add(0.62)).mul(scuro.mul(0.6).oneMinus()).mul(bagnato.oneMinus());
    })();
    m.normalNode = transformNormalToView(normaleFinita);
    m.roughnessNode = ruvidoFinito;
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

  /** Sceglie i riquadri da disegnare: si parte dai più grandi e si divide dove la telecamera è vicina. */
  aggiorna(camera: THREE.PerspectiveCamera): void {
    this.vista.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    this.occhio.value.copy(camera.position);
    this.quanti = 0;
    const { livelli, foglia, dettaglio } = CONFIG.terreno;
    const { lato, passo } = this.mondo.rilievo;
    const grande = foglia * passo * 2 ** (livelli - 1);
    const quanti = lato / grande;
    const visita = (livello: number, r: number, c: number, tutto: boolean): void => {
      const l = foglia * passo * 2 ** livello;
      const righe = lato / l;
      const e = this.mondo.estremi[livello]!;
      const k = (r * righe + c) * 2;
      const b = this.scatola;
      b.min.set(c * l - lato / 2, e[k]!, r * l - lato / 2);
      b.max.set(b.min.x + l, e[k + 1]!, b.min.z + l);
      const d = b.distanceToPoint(camera.position);
      let dentro = tutto;
      if (!dentro) {
        // i riquadri vicini si tengono sempre: li può guardare la vista dal gancio
        if (d > 140 && !this.vista.intersectsBox(b)) return;
        dentro = d > 140 && this.contiene(b);
      }
      if (livello > 0 && d < dettaglio * 2 ** (livello - 1)) {
        for (let i = 0; i < 4; i++) visita(livello - 1, r * 2 + (i >> 1), c * 2 + (i & 1), dentro);
        return;
      }
      if (this.quanti >= MASSIMO) return;
      this.posti.setXYZW(this.quanti++, c * l - lato / 2, r * l - lato / 2, passo * 2 ** livello, livello === livelli - 1 ? 1e9 : dettaglio * 2 ** livello);
    };
    for (let r = 0; r < quanti; r++) for (let c = 0; c < quanti; c++) visita(livelli - 1, r, c, false);
    this.mesh.geometry.instanceCount = this.quanti;
    this.posti.clearUpdateRanges();
    this.posti.addUpdateRange(0, this.quanti * 4);
    this.posti.needsUpdate = true;
  }

  /** La scatola sta tutta dentro lo schermo? Allora non serve controllare i pezzi più piccoli. */
  private contiene(b: THREE.Box3): boolean {
    return this.vista.planes.every((p) => p.normal.x * (p.normal.x > 0 ? b.min.x : b.max.x) + p.normal.y * (p.normal.y > 0 ? b.min.y : b.max.y) + p.normal.z * (p.normal.z > 0 ? b.min.z : b.max.z) + p.constant >= 0);
  }

  get riquadri(): number {
    return this.quanti;
  }
}
