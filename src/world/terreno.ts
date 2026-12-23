import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, color, float, ivec2, max, mix, normalize, positionLocal, positionWorld, smoothstep, texture, textureLoad, transformNormalToView, varying, vec2, vec3 } from 'three/tsl';
import { CONFIG } from '../config';
import { limita } from '../physics/numeri';
import type { MappaSuolo } from './mappaSuolo';
import { MaterialeOpaco } from './opaco';
import type { Rilievo } from './rilievo';

/** Disturbo ripetibile senza giunture: due scale diverse in due canali. */
function creaGrana(): THREE.DataTexture {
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

/** Griglia quadrata di un riquadro, con un bordo che scende per nascondere le fessure tra dettagli diversi. */
function griglia(celle: number): THREE.BufferGeometry {
  const n = celle + 3;
  const pos = new Float32Array(n * n * 3);
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      const bordo = r === 0 || c === 0 || r === n - 1 || c === n - 1;
      pos.set([limita(c - 1, 0, celle) / celle, bordo ? 1 : 0, limita(r - 1, 0, celle) / celle], (r * n + c) * 3);
    }
  }
  const indici: number[] = [];
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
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

interface Livello {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  posti: THREE.InstancedBufferAttribute;
}

/**
 * Terreno a riquadri: vicino ha tutti i triangoli della fisica, lontano sempre meno.
 * Tutti i riquadri di un livello si disegnano in un colpo solo.
 */
export class Terreno {
  readonly gruppo = new THREE.Group();
  private readonly livelli: Livello[] = [];
  private readonly riquadri: { x: number; z: number; scatola: THREE.Box3 }[] = [];
  private readonly lato: number;

  constructor(private readonly rilievo: Rilievo, mappa: MappaSuolo) {
    const c = CONFIG.terreno;
    this.lato = rilievo.lato / c.riquadri;
    const n = rilievo.celle + 1;
    const quote = new THREE.DataTexture(rilievo.griglia, n, n, THREE.RedFormat, THREE.FloatType);
    quote.needsUpdate = true;

    const pendenze = new Uint8Array(n * n * 4);
    for (let r = 0; r < n; r++) {
      for (let q = 0; q < n; q++) {
        const [a, b, d] = rilievo.normale(q * rilievo.passo - rilievo.lato / 2, r * rilievo.passo - rilievo.lato / 2);
        pendenze.set([a * 127.5 + 127.5, b * 127.5 + 127.5, d * 127.5 + 127.5, 255], (r * n + q) * 4);
      }
    }
    const normali = this.immagine(pendenze, n);
    const dipinto = this.immagine(mappa.dati, mappa.lato);
    // le colture non si sfumano l'una nell'altra: il confine cade dentro la siepe
    const colture = new THREE.DataTexture(mappa.colture as Uint8Array<ArrayBuffer>, mappa.lato, mappa.lato, THREE.RedFormat);
    colture.needsUpdate = true;
    const materiale = this.materiale(quote, normali, dipinto, colture, n);

    const perRiquadro = rilievo.celle / c.riquadri;
    for (const [i] of c.distanze.entries()) {
      const base = griglia(perRiquadro / 2 ** i);
      const g = new THREE.InstancedBufferGeometry();
      g.index = base.index;
      g.setAttribute('position', base.getAttribute('position'));
      const posti = new THREE.InstancedBufferAttribute(new Float32Array(c.riquadri ** 2 * 2), 2);
      posti.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('posto', posti);
      g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, materiale);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.name = `terreno_${i}`;
      this.gruppo.add(mesh);
      this.livelli.push({ mesh, posti });
    }
    for (let r = 0; r < c.riquadri; r++) {
      for (let q = 0; q < c.riquadri; q++) {
        const x = q * this.lato - rilievo.lato / 2;
        const z = r * this.lato - rilievo.lato / 2;
        let [min, max] = [Infinity, -Infinity];
        for (let i = 0; i <= perRiquadro; i++) {
          for (let j = 0; j <= perRiquadro; j++) {
            const h = rilievo.griglia[(r * perRiquadro + i) * n + q * perRiquadro + j]!;
            min = Math.min(min, h);
            max = Math.max(max, h);
          }
        }
        this.riquadri.push({ x, z, scatola: new THREE.Box3(new THREE.Vector3(x, min - 5, z), new THREE.Vector3(x + this.lato, max, z + this.lato)) });
      }
    }
    this.gruppo.add(this.orizzonte(materiale));
  }

  private immagine(dati: Uint8Array, n: number): THREE.DataTexture {
    const t = new THREE.DataTexture(dati as Uint8Array<ArrayBuffer>, n, n);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }

  private materiale(quote: THREE.DataTexture, normali: THREE.DataTexture, dipinto: THREE.DataTexture, colture: THREE.DataTexture, n: number): THREE.MeshStandardNodeMaterial {
    const { lato, passo } = this.rilievo;
    const m = new MaterialeOpaco();
    const posto = attribute<'vec2'>('posto', 'vec2');
    const xz = positionLocal.xz.mul(this.lato).add(posto);
    const nodo = ivec2(xz.add(lato / 2).div(passo).add(0.5).clamp(0, n - 0.5));
    const quota = textureLoad(quote, nodo).r.sub(positionLocal.y.mul(9));
    m.positionNode = vec3(xz.x, quota, xz.y);

    const p = positionWorld.xz;
    const grana = creaGrana();
    const uv = p.add(lato / 2).div(lato);
    // la normale sta al centro dei nodi della griglia
    const uvNormali = p.add(lato / 2).div(passo).add(0.5).div(n);
    const inclinata = normalize(texture(normali, uvNormali).xyz.mul(2).sub(1));
    const d = positionWorld.distance(cameraPosition);
    const vicino = smoothstep(40, 420, d).oneMinus();

    const larga = texture(grana, p.div(613)).r;
    const media = texture(grana, p.div(97)).r;
    const fine = texture(grana, p.div(17)).g;
    const minuta = texture(grana, p.div(4.1).add(vec2(0.37, 0.11))).g;
    const v = texture(dipinto, uv);

    // prato: dal verde al paglierino secondo le macchie larghe
    const verde = mix(color(0x465728), color(0x6f743f), larga.mul(0.75).add(media.mul(0.5)).sub(0.1).clamp());
    const secco = mix(verde, color(0x8f8552), smoothstep(0.5, 0.9, media.mul(0.6).add(larga.mul(0.5))));
    // campi coltivati, uno diverso dall'altro, con i solchi visibili da vicino
    const t = texture(colture, uv).r;
    const grano = mix(color(0x8f7d48), color(0xa8935a), fine);
    const arato = mix(color(0x5d4a38), color(0x74604a), fine);
    const erbaMedica = mix(color(0x3c5529), color(0x4d6532), fine);
    const coltura = mix(mix(erbaMedica, grano, smoothstep(0.42, 0.46, t)), arato, smoothstep(0.78, 0.82, t));
    const verso = vec2(t.mul(41).sin(), t.mul(41).cos());
    const solchi = p.dot(verso).mul(1.9).sin().mul(0.5).add(0.5);
    const campo = coltura.mul(mix(float(1), solchi.mul(0.28).add(0.84), vicino));
    const coltivato = v.b.add(fine.sub(0.5).mul(0.16)).add(media.sub(0.5).mul(0.12));
    // lungo i confini cresce erba più scura
    const siepe = smoothstep(0.02, 0.2, coltivato).mul(smoothstep(0.2, 0.34, coltivato).oneMinus());
    let c = mix(mix(secco, color(0x39491f), siepe.mul(0.7)), campo, smoothstep(0.24, 0.3, coltivato));
    // cespugli sparsi sui pendii incolti, sottobosco, roccia sui versanti ripidi, strade bianche
    const cespugli = smoothstep(0.52, 0.8, texture(grana, p.div(46)).g.mul(0.7).add(larga.mul(0.3))).mul(smoothstep(0.24, 0.3, coltivato).oneMinus()).mul(smoothstep(0.004, 0.03, inclinata.y.oneMinus()));
    c = mix(c, color(0x35431f), cespugli.mul(0.6));
    c = mix(c, color(0x2f3a1c), v.a.mul(0.85));
    const ripido = inclinata.y.oneMinus().add(media.sub(0.5).mul(0.1));
    const roccia = mix(color(0x6b6558), color(0x8f8776), fine);
    const quotaMondo = positionWorld.y;
    c = mix(c, roccia, max(smoothstep(0.17, 0.27, ripido), smoothstep(420, 760, quotaMondo.add(media.mul(220))).mul(0.8)));
    c = mix(c, mix(color(0xa39678), color(0xbfb193), fine), smoothstep(0.35, 0.75, v.r.add(fine.sub(0.5).mul(0.2))));
    // grana: da vicino i ciuffi, da lontano solo le macchie
    const dettaglio = minuta.sub(0.5).mul(vicino).mul(0.75).add(fine.sub(0.5).mul(0.38)).add(1);
    m.colorNode = c.mul(dettaglio).mul(v.g.mul(0.62).oneMinus()).mul(0.8);
    m.roughnessNode = float(0.96);
    const mosso = vec3(minuta.sub(0.5).mul(vicino).mul(0.5), 0, fine.sub(0.5).mul(0.3));
    m.normalNode = transformNormalToView(normalize(inclinata.add(mosso)));
    return m;
  }

  /** Montagne lontane: poca geometria, stesso aspetto. */
  private orizzonte(base: THREE.MeshStandardNodeMaterial): THREE.Mesh {
    const mezzo = this.rilievo.lato / 2;
    const linee: number[] = [];
    for (let i = 0; i < 32; i++) linee.push(-mezzo + (i * this.rilievo.lato) / 32);
    let [x, passo] = [mezzo, 110];
    const fuori: number[] = [];
    while (x < CONFIG.terreno.orizzonte) (fuori.push(x), (x += passo), (passo *= 1.075));
    fuori.push(x);
    const assi = [...fuori.map((v) => -v).reverse(), ...linee.slice(1), ...fuori];
    const n = assi.length;
    const pos = new Float32Array(n * n * 3);
    const nor = new Float32Array(n * n * 3);
    assi.forEach((z, r) => assi.forEach((v, c) => {
      pos.set([v, this.rilievo.altezza(v, z), z], (r * n + c) * 3);
      nor.set(this.rilievo.normale(v, z, 60), (r * n + c) * 3);
    }));
    const indici: number[] = [];
    for (let r = 0; r < n - 1; r++) {
      for (let c = 0; c < n - 1; c++) {
        const dentro = (v: number) => v >= -mezzo && v < mezzo;
        if (dentro(assi[r]!) && dentro(assi[c]!)) continue;
        const a = r * n + c;
        indici.push(a, a + n, a + n + 1, a, a + n + 1, a + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setIndex(indici);
    const m = base.clone() as THREE.MeshStandardNodeMaterial;
    m.positionNode = null;
    m.normalNode = null;
    const p = positionWorld.xz;
    const grana = creaGrana();
    const macchie = texture(grana, p.div(1900)).r.mul(0.5).add(texture(grana, p.div(410)).r.mul(0.5));
    const spigoli = texture(grana, p.div(730)).g;
    const prato = mix(color(0x2c3a1c), color(0x6d6c42), smoothstep(0.35, 0.75, macchie));
    const inSu = varying(attribute<'vec3'>('normal', 'vec3').y);
    const roccia = max(smoothstep(0.14, 0.34, inSu.oneMinus().add(spigoli.sub(0.5).mul(0.3))), smoothstep(520, 900, positionWorld.y.add(macchie.mul(260))).mul(0.85));
    m.colorNode = mix(prato, mix(color(0x55524a), color(0x7e796c), spigoli), roccia).mul(macchie.mul(0.4).add(0.7));
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'orizzonte';
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Sceglie i riquadri da disegnare e con quanto dettaglio. */
  aggiorna(camera: THREE.PerspectiveCamera): void {
    const vista = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const { distanze } = CONFIG.terreno;
    const quanti = distanze.map(() => 0);
    for (const r of this.riquadri) {
      if (!vista.intersectsBox(r.scatola)) continue;
      const d = r.scatola.distanceToPoint(camera.position);
      let i = distanze.findIndex((x) => d < x);
      if (i < 0) i = distanze.length - 1;
      this.livelli[i]!.posti.setXY(quanti[i]!++, r.x, r.z);
    }
    this.livelli.forEach((l, i) => {
      l.mesh.geometry.instanceCount = quanti[i]!;
      l.mesh.visible = quanti[i]! > 0;
      l.posti.needsUpdate = true;
    });
  }
}
