import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, float, mix, modelWorldMatrix, normalMap, positionGeometry, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { CONFIG } from '../config';
import { leggiGlb } from '../core/glb';
import { ID_CARICHI, type IdCarico } from './dati';
import { mezzoPuntino } from './funi';
import { MURATI } from './murati';

const FILE_CARICHI = 'modelli/carichi.glb';

/** Colore della vernice dei due container: il resto degli oggetti ha i suoi colori nel disegno. */
const TINTE: Partial<Record<IdCarico, string>> = { container: '#2f5d86', containerPieno: '#8f3b2a' };

/** Un modello già in metri, con l'origine a terra: quanto serve per disegnarlo da solo o insieme ad altri. */
interface Forma {
  geometria: THREE.BufferGeometry;
  /** Se manca, il materiale comune dei carichi. */
  materiale?: THREE.Material;
}

/** Tutti gli oggetti sollevabili, il gancio e la sua sicura: un solo file e un solo materiale, più quelli disegnati come i mezzi della mappa. */
export class Modelli {
  /** Per ogni oggetto, i tre livelli di dettaglio. */
  private readonly forme = new Map<string, Forma[]>();
  readonly materiale: THREE.MeshStandardNodeMaterial;
  private readonly bordo: THREE.MeshBasicNodeMaterial;
  /** Quanto brilla il contorno, da 0 a 1. */
  readonly bagliore = uniform(1);

  private constructor(scena: THREE.Object3D, muratura: THREE.Material) {
    let m: THREE.MeshStandardMaterial | null = null;
    scena.updateMatrixWorld(true);
    scena.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      m ??= o.material as THREE.MeshStandardMaterial;
      const nome = /^(.+?)_mesh/.exec(o.name)?.[1] ?? o.name.replace(/_lod[12].*$/, '');
      const livello = Number(/_lod([12])/.exec(o.name)?.[1] ?? 0);
      const f = this.forme.get(nome) ?? [];
      f[livello] = { geometria: metri(o) };
      this.forme.set(nome, f);
    });
    if (!m) throw new Error('Nel file dei carichi non ci sono modelli');
    // il secondo container è lo stesso, verniciato diversamente
    const vuoto = this.forme.get('container')!;
    this.forme.set('containerPieno', vuoto.map((f) => ({ geometria: gemella(f.geometria) })));
    for (const [nome, livelli] of this.forme) for (const f of livelli) tingi(f.geometria, new THREE.Color(TINTE[nome as IdCarico] ?? '#ffffff'));
    for (const [nome, geometria] of MURATI()) this.forme.set(nome, [{ geometria, materiale: muratura }]);
    for (const id of ID_CARICHI) if (!this.forme.has(id)) throw new Error(`Manca il modello ${id}`);
    this.materiale = materiale(m);
    this.bordo = contorno(this.bagliore);
  }

  static async carica(renderer: THREE.WebGPURenderer, muratura: THREE.Material): Promise<Modelli> {
    return new Modelli(await leggiGlb(FILE_CARICHI, 'gli oggetti da sollevare', renderer, () => {}), muratura);
  }

  private forma(nome: string, livello: number): Forma {
    const f = this.forme.get(nome);
    if (!f) throw new Error(`Modello sconosciuto: ${nome}`);
    return f[livello] ?? f[f.length - 1]!;
  }

  geometria(nome: string, livello = 0): THREE.BufferGeometry {
    return this.forma(nome, livello).geometria;
  }

  materialeDi(nome: string): THREE.Material {
    return this.forma(nome, 0).materiale ?? this.materiale;
  }

  mesh(nome: string, livello = 0): THREE.Mesh {
    const o = new THREE.Mesh(this.geometria(nome, livello), this.materialeDi(nome));
    o.name = nome;
    o.castShadow = o.receiveShadow = true;
    return o;
  }

  /** Il contorno giallo che segnala l'oggetto a portata: lo stesso modello, un filo più grande, visto da dentro. */
  contorno(geometria: THREE.BufferGeometry): THREE.Mesh {
    const o = new THREE.Mesh(liscia(geometria), this.bordo);
    o.renderOrder = 1;
    return o;
  }
}

/** Porta la geometria compressa in metri, nella posizione che ha nel modello. */
export function metri(o: THREE.Mesh, dove = o.matrixWorld): THREE.BufferGeometry {
  const g = o.geometry as THREE.BufferGeometry;
  const n = g.getAttribute('position').count;
  const nuova = new THREE.BufferGeometry();
  const rotazione = new THREE.Matrix3().getNormalMatrix(dove);
  const v = new THREE.Vector3();
  for (const nome of ['position', 'normal']) {
    const da = g.getAttribute(nome);
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(da, i);
      if (nome === 'position') v.applyMatrix4(dove);
      else v.applyMatrix3(rotazione).normalize();
      v.toArray(a, i * 3);
    }
    nuova.setAttribute(nome, new THREE.BufferAttribute(a, 3));
  }
  const da = g.getAttribute('uv');
  const a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) a.set([da.getX(i), da.getY(i)], i * 2);
  nuova.setAttribute('uv', new THREE.BufferAttribute(a, 2));
  nuova.setIndex(g.index ? new THREE.BufferAttribute(Uint32Array.from(g.index.array), 1) : [...Array(n).keys()]);
  return nuova;
}

function gemella(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const c = new THREE.BufferGeometry();
  for (const nome of Object.keys(g.attributes)) c.setAttribute(nome, g.getAttribute(nome));
  c.setIndex(g.index);
  return c;
}

function tingi(g: THREE.BufferGeometry, c: THREE.Color): void {
  const n = g.getAttribute('position').count;
  const a = new Uint8Array(n * 4);
  const [r, v, b] = [c.r, c.g, c.b].map((x) => Math.round(x * 255));
  for (let i = 0; i < n; i++) a.set([r!, v!, b!, 255], i * 4);
  g.setAttribute('tinta', new THREE.BufferAttribute(a, 4, true));
}

/** Normali medie tra le facce che si toccano: gonfiando la forma, gli spigoli non si aprono. */
function liscia(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const somme = new Map<string, THREE.Vector3>();
  const chiave = (i: number) => `${Math.round(p.getX(i) * 200)},${Math.round(p.getY(i) * 200)},${Math.round(p.getZ(i) * 200)}`;
  const chiavi = Array.from({ length: p.count }, (_, i) => chiave(i));
  const v = new THREE.Vector3();
  chiavi.forEach((k, i) => {
    v.fromBufferAttribute(n, i);
    const s = somme.get(k);
    if (s) s.add(v);
    else somme.set(k, v.clone());
  });
  for (const s of somme.values()) s.normalize();
  const a = new Float32Array(p.count * 3);
  chiavi.forEach((k, i) => somme.get(k)!.toArray(a, i * 3));
  const c = gemella(g);
  c.setAttribute('fuori', new THREE.BufferAttribute(a, 3));
  return c;
}

/** Colore, rilievo e maschere sono tre disegni condivisi da tutti. */
function materiale(m: THREE.MeshStandardMaterial): THREE.MeshStandardNodeMaterial {
  // nel file i tre disegni occupano i posti normali del formato: colore, normali e ruvidità, ombre
  const [colore, rilievo, maschera] = [m.map!, m.normalMap!, m.aoMap!];
  for (const t of [colore, rilievo, maschera]) t.anisotropy = 8;
  const n = new THREE.MeshStandardNodeMaterial({ name: 'carichi' });
  const c = texture(colore, uv());
  const k = texture(maschera, uv());
  const r = texture(rilievo, uv());
  const tinta = attribute<'vec4'>('tinta', 'vec4').rgb;
  n.colorNode = vec4(mix(c.rgb, c.rgb.mul(tinta), k.b), 1);
  n.aoNode = k.r;
  n.metalnessNode = k.g;
  n.roughnessNode = r.b.clamp(0.08, 1);
  const xy = r.rg.mul(2).sub(1);
  const z = float(1).sub(xy.dot(xy)).max(0).sqrt();
  n.normalNode = normalMap(vec3(xy, z).mul(0.5).add(0.5), vec2(CONFIG.carichi.rilievo, CONFIG.carichi.rilievo));
  return n;
}

function contorno(bagliore: THREE.UniformNode<'float', number>): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ name: 'contorno', side: THREE.BackSide, transparent: true, depthWrite: false, fog: false, toneMapped: false });
  const lontano = modelWorldMatrix.mul(vec4(positionGeometry, 1)).xyz.sub(cameraPosition).length();
  m.positionNode = positionGeometry.add(attribute<'vec3'>('fuori', 'vec3').mul(lontano.mul(mezzoPuntino).mul(CONFIG.carichi.contorno * 2)));
  m.colorNode = vec4(uniform(new THREE.Color('#ffb52e')).mul(5), bagliore);
  return m;
}

/** Tanti oggetti fermi dello stesso materiale in un solo disegno: ognuno ha il suo posto fisso, e si può nascondere o spostare senza rifare gli altri. */
export class Insieme {
  readonly mesh: THREE.Mesh;
  private readonly posti: { v: number; nv: number; g: THREE.BufferGeometry; visibile: boolean; sfera: THREE.Sphere }[] = [];
  private readonly geometria = new THREE.BufferGeometry();
  private daRifare = false;

  constructor(modelli: Modelli, nomi: readonly string[], livello: number) {
    let [nv, ni] = [0, 0];
    for (const n of nomi) {
      const g = modelli.geometria(n, livello);
      if (!g.boundingSphere) g.computeBoundingSphere();
      const p = { v: nv, nv: g.getAttribute('position').count, g, visibile: false, sfera: new THREE.Sphere() };
      this.posti.push(p);
      nv += p.nv;
      ni += g.index!.count;
    }
    const [uvs, tinta, daTerra] = [new Float32Array(nv * 2), new Uint8Array(nv * 4), new Float32Array(nv)];
    const murati = !!this.posti[0]!.g.getAttribute('daTerra');
    for (const p of this.posti) {
      uvs.set(p.g.getAttribute('uv').array, p.v * 2);
      tinta.set(p.g.getAttribute('tinta').array, p.v * 4);
      if (murati) daTerra.set(p.g.getAttribute('daTerra').array, p.v);
    }
    this.geometria.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    this.geometria.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3));
    this.geometria.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.geometria.setAttribute('tinta', new THREE.BufferAttribute(tinta, 4, true));
    if (murati) this.geometria.setAttribute('daTerra', new THREE.BufferAttribute(daTerra, 1));
    this.geometria.setIndex(new THREE.BufferAttribute(new Uint32Array(ni), 1));
    this.geometria.setDrawRange(0, 0);
    this.geometria.boundingSphere = new THREE.Sphere();
    this.mesh = new THREE.Mesh(this.geometria, modelli.materialeDi(nomi[0]!));
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.name = `carichi_${livello}`;
    this.mesh.visible = false;
  }

  poni(quale: number, m: THREE.Matrix4): void {
    const p = this.posti[quale]!;
    const pos = this.geometria.getAttribute('position') as THREE.BufferAttribute;
    const nor = this.geometria.getAttribute('normal') as THREE.BufferAttribute;
    const [dp, dn] = [p.g.getAttribute('position').array, p.g.getAttribute('normal').array];
    const e = m.elements;
    for (let i = 0; i < p.nv; i++) {
      const k = i * 3;
      const q = (p.v + i) * 3;
      const [x, y, z] = [dp[k]!, dp[k + 1]!, dp[k + 2]!];
      const [a, b, c] = [dn[k]!, dn[k + 1]!, dn[k + 2]!];
      for (let r = 0; r < 3; r++) {
        pos.array[q + r] = e[r]! * x + e[4 + r]! * y + e[8 + r]! * z + e[12 + r]!;
        nor.array[q + r] = e[r]! * a + e[4 + r]! * b + e[8 + r]! * c;
      }
    }
    for (const a of [pos, nor]) {
      a.addUpdateRange(p.v * 3, p.nv * 3);
      a.needsUpdate = true;
    }
    p.sfera.copy(p.g.boundingSphere!).applyMatrix4(m);
    this.daRifare ||= p.visibile;
  }

  mostra(quale: number, visibile: boolean): void {
    const p = this.posti[quale]!;
    if (p.visibile === visibile) return;
    p.visibile = visibile;
    this.daRifare = true;
  }

  /** Da chiamare dopo i `mostra` di un fotogramma: si disegnano solo gli oggetti accesi, e solo se sono dentro lo sguardo. */
  finisci(): void {
    if (!this.daRifare) return;
    this.daRifare = false;
    const a = this.geometria.index!;
    const sfera = this.geometria.boundingSphere!.makeEmpty();
    let n = 0;
    for (const p of this.posti) {
      if (!p.visibile) continue;
      const da = p.g.index!.array;
      for (let i = 0; i < da.length; i++) a.array[n++] = da[i]! + p.v;
      sfera.union(p.sfera);
    }
    this.geometria.setDrawRange(0, n);
    this.mesh.visible = n > 0;
    a.clearUpdateRanges();
    if (!n) return;
    a.addUpdateRange(0, n);
    a.needsUpdate = true;
  }
}
