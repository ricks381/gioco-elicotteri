// Ultimo passo per i modelli completati in Blender: texture assegnate ai materiali e compresse in KTX2, versioni leggere per quando sono lontani.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, readFileSync } from 'node:fs';
import { KHRTextureBasisu } from '@gltf-transform/extensions';
import { compactPrimitive, weldPrimitive } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

/** Quanto resta dei triangoli nelle versioni leggere, e di quanto può spostarsi la superficie (in metri). */
const LEGGERI = [
  { nome: 'lod1', resta: 0.4, errore: 0.012 },
  { nome: 'lod2', resta: 0.1, errore: 0.06 },
];

/** Compressore di texture (binari del progetto Basis Universal, licenza Apache 2.0): si scarica una volta nella cartella di lavoro. */
function compressore(lavoro) {
  const dove = `${lavoro}/strumenti`;
  const file = `${dove}/node_modules/basisu/bin/linux/x64/basisu`;
  if (!existsSync(file)) {
    const r = spawnSync('npm', ['install', '--prefix', dove, '--ignore-scripts', '--no-audit', '--no-fund', 'basisu@1.16.3'], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error('basisu non si scarica');
  }
  chmodSync(file, 0o755);
  return file;
}

/** PNG -> KTX2 (UASTC): sull'iPad resta compressa anche in memoria, circa un quarto dello spazio. Riusa quelle già fatte. */
function ktx2(basisu, png, colore, perdita) {
  const opzioni = ['-ktx2', '-uastc', '-uastc_level', '2', '-uastc_rdo_l', String(perdita), '-mipmap', ...(colore ? [] : ['-linear'])];
  const firma = createHash('sha1').update(readFileSync(png)).update(opzioni.join()).digest('hex').slice(0, 12);
  const uscita = png.replace(/\.png$/, `-${firma}.ktx2`);
  if (!existsSync(uscita)) {
    const r = spawnSync(basisu, [...opzioni, '-file', png, '-output_file', uscita], { encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`basisu: ${r.stdout}\n${r.stderr}`);
  }
  return readFileSync(uscita);
}

/** Alleggerisce un pezzo: unisce i triangoli e toglie i particolari più piccoli dell'errore ammesso. */
function alleggerisci(p, resta, errore) {
  const pos = p.getAttribute('POSITION');
  const uv = p.getAttribute('TEXCOORD_0');
  const nor = p.getAttribute('NORMAL');
  const n = pos.getCount();
  const P = new Float32Array(pos.getArray());
  const A = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) A.set([...nor.getElement(i, []), ...uv.getElement(i, [])], i * 5);
  const indici = new Uint32Array(p.getIndices().getArray());
  const scala = MeshoptSimplifier.getScale(P, 3);
  const [nuovi] = MeshoptSimplifier.simplifyWithAttributes(indici, P, 3, A, 5, [0.4, 0.4, 0.4, 0.5, 0.5], null, Math.floor((indici.length * resta) / 3) * 3, Math.min(1, errore / scala), ['Prune', 'Permissive']);
  p.setIndices(p.getIndices().clone().setArray(nuovi));
  if (nuovi.length) compactPrimitive(p);
  return nuovi.length > 0;
}

export async function finitura(doc, lavoro, texture) {
  await MeshoptSimplifier.ready;
  const basisu = compressore(lavoro);
  doc.createExtension(KHRTextureBasisu).setRequired(true);
  const fatte = new Map();
  const immagine = (nome, colore, perdita) => {
    if (!nome) return null;
    if (!fatte.has(nome)) fatte.set(nome, doc.createTexture(nome).setMimeType('image/ktx2').setImage(new Uint8Array(ktx2(basisu, `${lavoro}/${nome}.png`, colore, perdita))));
    return fatte.get(nome);
  };
  for (const m of doc.getRoot().listMaterials()) {
    const t = texture[m.getName()] ?? {};
    m.setBaseColorTexture(immagine(t.colore, true, 1.5)).setNormalTexture(immagine(t.rilievo, false, 1.5)).setRoughnessFactor(1).setMetallicFactor(t.orm ? 1 : 0);
    if (t.maschera) {
      m.setOcclusionTexture(immagine(t.maschera, false, 2));
      m.getOcclusionTextureInfo().setTexCoord(1);
    }
    if (t.orm) m.setMetallicRoughnessTexture(immagine(t.orm, false, 2)).setOcclusionTexture(immagine(t.orm, false, 2));
    m.setDoubleSided(m.getName() !== 'pilota' && m.getName() !== 'accessori');
  }
  const conto = { lod0: 0 };
  const triangoli = (mesh) => mesh.listPrimitives().reduce((s, p) => s + p.getIndices().getCount() / 3, 0);
  for (const nodo of doc.getRoot().listNodes().filter((n) => n.getMesh())) {
    const mesh = nodo.getMesh();
    for (const p of mesh.listPrimitives()) weldPrimitive(p);
    conto.lod0 += triangoli(mesh);
    for (const { nome, resta, errore } of LEGGERI) {
      const copia = doc.createMesh(`${mesh.getName()}_${nome}`);
      for (const p of mesh.listPrimitives()) {
        const q = p.clone();
        for (const s of q.listSemantics()) q.setAttribute(s, q.getAttribute(s).clone());
        if (alleggerisci(q, resta, errore)) copia.addPrimitive(q);
      }
      conto[nome] = (conto[nome] ?? 0) + triangoli(copia);
      nodo.getParentNode().addChild(doc.createNode(nodo.getName().replace(/_mesh$/, `_${nome}`)).setMesh(copia));
    }
  }
  return { triangoli: conto, texture: Object.fromEntries([...fatte].map(([k, t]) => [k, +(t.getImage().length / 1e6).toFixed(2)])) };
}
