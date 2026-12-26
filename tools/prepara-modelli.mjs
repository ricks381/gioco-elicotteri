// Ricava le copie di gioco in public/modelli/ dagli originali in modelli/ (che non vengono mai modificati).
// Uso: npm run modelli
// Fa: scala reale, muso verso -Z, separazione delle parti mobili per isole, perni, texture compresse, geometria Meshopt.
// Il Seahawk passa anche da Blender (tools/blender/seahawk.py), che aggiunge ciò che manca nell'originale.
// Solo uno dei due: npm run modelli -- seahawk
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { copyToDocument, dedup, meshopt, prune, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';
import { dividi } from './dettagli.mjs';
import { finitura } from './finitura.mjs';
import { MODELLI } from './parti.mjs';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

/** File di passaggio tra uno strumento e l'altro (non finiscono nel repository) e Python con il modulo bpy. */
const LAVORO = 'node_modules/.cache/modelli';
const PYTHON = process.env.BLENDER_PYTHON ?? '/opt/blender-venv/bin/python';

const inGioco = (a, i) => [-a[i], a[i + 2], a[i + 1]]; // (x, y, z) del file -> (destra, alto, dietro)
const meno = (a, b) => a.map((v, i) => v - b[i]);

/** Legge tutti i triangoli e li raggruppa in isole: pezzi collegati tra loro. */
function leggiIsole(doc) {
  const materiali = doc.getRoot().listMaterials();
  const V = { pos: [], nor: [], uv: [], mat: [] };
  const tri = [];
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const p of mesh.listPrimitives()) {
      const base = V.mat.length;
      const [pos, nor, uv] = ['POSITION', 'NORMAL', 'TEXCOORD_0'].map((s) => p.getAttribute(s).getArray());
      const m = materiali.indexOf(p.getMaterial());
      for (let i = 0; i < pos.length / 3; i++) {
        V.pos.push(inGioco(pos, i * 3));
        V.nor.push(inGioco(nor, i * 3));
        V.uv.push([uv[i * 2], uv[i * 2 + 1]]);
        V.mat.push(m);
      }
      const idx = p.getIndices().getArray();
      for (let i = 0; i < idx.length; i += 3) tri.push([base + idx[i], base + idx[i + 1], base + idx[i + 2]]);
    }
  }
  const lo = [0, 1, 2].map((k) => V.pos.reduce((m, p) => Math.min(m, p[k]), Infinity));
  const hi = [0, 1, 2].map((k) => V.pos.reduce((m, p) => Math.max(m, p[k]), -Infinity));
  const passo = Math.max(...meno(hi, lo)) * 1e-4;
  const saldati = new Map();
  const capo = V.pos.map((_, i) => i);
  const trova = (i) => { while (capo[i] !== i) i = capo[i] = capo[capo[i]]; return i; };
  V.pos.forEach((p, i) => {
    const k = p.map((v) => Math.round(v / passo)).join();
    if (saldati.has(k)) capo[trova(i)] = trova(saldati.get(k)); else saldati.set(k, i);
  });
  for (const [a, b, c] of tri) { capo[trova(a)] = trova(b); capo[trova(b)] = trova(c); }
  const isole = new Map();
  for (const t of tri) {
    const k = trova(t[0]);
    if (!isole.has(k)) isole.set(k, { t: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], mat: new Set() });
    const r = isole.get(k);
    r.t.push(t);
    r.mat.add(V.mat[t[0]]);
    for (const v of t) for (let j = 0; j < 3; j++) { r.lo[j] = Math.min(r.lo[j], V.pos[v][j]); r.hi[j] = Math.max(r.hi[j], V.pos[v][j]); }
  }
  const elenco = [...isole.values()].map((r) => ({ ...r, tri: r.t.length, mat: [...r.mat] }));
  return { V, elenco, lo, hi };
}

/** Porta dall'altro lato (destra-sinistra) i pezzi che nell'originale sono montati dalla parte sbagliata. */
function specchia(V, elenco, regole) {
  for (const r of elenco) {
    const regola = regole.find((x) => x.prova(r));
    if (!regola?.specchia) continue;
    r.regola = regola;
    for (const v of new Set(r.t.flat())) {
      V.pos[v][0] *= -1;
      V.nor[v][0] *= -1;
    }
    r.t = r.t.map(([a, b, c]) => [a, c, b]);
    [r.lo[0], r.hi[0]] = [-r.hi[0], -r.lo[0]];
  }
}

/** Assegna ogni isola a una parte e restituisce le parti con i loro triangoli. */
function dividi(elenco, regole) {
  const parti = new Map([['corpo', { triangoli: [], isole: 0 }]]);
  const daNumerare = new Map();
  for (const r of elenco) {
    const regola = r.regola ?? regole.find((x) => x.prova(r));
    if (regola?.numera) { daNumerare.set(regola, [...(daNumerare.get(regola) ?? []), r]); continue; }
    const nome = regola?.nome ?? 'corpo';
    if (!parti.has(nome)) parti.set(nome, { regola, triangoli: [], isole: 0 });
    const p = parti.get(nome);
    p.triangoli.push(...r.t);
    p.isole++;
  }
  for (const [regola, isole] of daNumerare) {
    if (isole.length !== regola.numera) throw new Error(`${regola.nome}: attese ${regola.numera} pale, trovate ${isole.length}`);
    const c = regole.find((x) => x.nome === regola.padre).perno;
    const coda = regola.asse[0] === 1; // il rotore di coda gira attorno a X, gli altri attorno a Y
    const angolo = (r) => {
      const m = r.lo.map((v, i) => (v + r.hi[i]) / 2 - c[i]);
      return ((coda ? Math.atan2(m[2], m[1]) : Math.atan2(m[0], -m[2])) + 2 * Math.PI) % (2 * Math.PI);
    };
    isole.sort((a, b) => angolo(a) - angolo(b)).forEach((r, i) => {
      // perno alla radice della pala: il punto più vicino al mozzo
      const dir = coda ? [0, Math.cos(angolo(r)), Math.sin(angolo(r))] : [Math.sin(angolo(r)), 0, -Math.cos(angolo(r))];
      parti.set(`${regola.nome}_${i + 1}`, { regola: { ...regola, perno: c, direzione: dir, gradi: Math.round((angolo(r) * 180) / Math.PI) }, triangoli: r.t, isole: 1 });
    });
  }
  for (const x of regole) if (!x.numera && !parti.has(x.nome)) throw new Error(`Parte non trovata: ${x.nome}`);
  return parti;
}

const scelti = process.argv.slice(2);
const riepilogo = existsSync('docs/modelli.json') ? JSON.parse(readFileSync('docs/modelli.json', 'utf8')) : {};
for (const [nome, cfg] of Object.entries(MODELLI)) {
  if (scelti.length && !scelti.includes(nome)) continue;
  const origine = await io.read(cfg.originale);
  const { V, elenco, lo, hi } = leggiIsole(origine);
  specchia(V, elenco, cfg.parti);
  const parti = dividi(elenco, cfg.parti);

  const doc = new Document();
  const mappa = copyToDocument(doc, origine, origine.getRoot().listMaterials());
  const materiali = origine.getRoot().listMaterials().map((m) => mappa.get(m));
  const buffer = doc.createBuffer();
  const radice = doc.createNode(nome);
  doc.createScene(nome).addChild(radice);
  const nodi = new Map();
  const metri = (v) => v.map((x) => x * cfg.scala);

  const crea = (chiave) => {
    if (nodi.has(chiave)) return nodi.get(chiave);
    const { regola, triangoli, isole } = parti.get(chiave);
    const perno = regola?.perno ?? cfg.origine;
    const padre = regola?.padre ? crea(regola.padre) : { nodo: radice, perno: cfg.origine };
    const nodo = doc.createNode(chiave).setTranslation(metri(meno(perno, padre.perno)));
    if (regola?.canto) nodo.setRotation([0, 0, Math.sin((regola.canto * Math.PI) / 360), Math.cos((regola.canto * Math.PI) / 360)]);
    if (regola?.asse) nodo.setExtras({ mobile: true, asse: regola.asse, ...(regola.scorre && { scorre: regola.scorre * cfg.scala }), ...(regola.direzione && { direzione: regola.direzione }) });
    padre.nodo.addChild(nodo);
    const mesh = doc.createMesh(chiave);
    const perMateriale = new Map();
    for (const t of triangoli) {
      const m = V.mat[t[0]];
      if (!perMateriale.has(m)) perMateriale.set(m, []);
      perMateriale.get(m).push(t);
    }
    for (const [m, ts] of perMateriale) {
      const nuovo = new Map();
      const pos = [], nor = [], uv = [], idx = [];
      for (const v of ts.flat()) {
        if (!nuovo.has(v)) {
          nuovo.set(v, nuovo.size);
          pos.push(...metri(meno(V.pos[v], perno)));
          nor.push(...V.nor[v]);
          uv.push(...V.uv[v]);
        }
        idx.push(nuovo.get(v));
      }
      const acc = (tipo, dati) => doc.createAccessor().setType(tipo).setArray(dati).setBuffer(buffer);
      mesh.addPrimitive(doc.createPrimitive()
        .setIndices(acc('SCALAR', nuovo.size > 65535 ? new Uint32Array(idx) : new Uint16Array(idx)))
        .setAttribute('POSITION', acc('VEC3', new Float32Array(pos)))
        .setAttribute('NORMAL', acc('VEC3', new Float32Array(nor)))
        .setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(uv)))
        .setMaterial(materiali[m]));
    }
    // la mesh sta in un nodo figlio: la compressione cambia quel nodo e lascia intatto il perno
    nodo.addChild(doc.createNode(`${chiave}_mesh`).setMesh(mesh));
    const dato = { nodo, perno, triangoli: triangoli.length, isole, materiali: [...perMateriale.keys()] };
    nodi.set(chiave, dato);
    return dato;
  };
  [...parti.keys()].forEach(crea);

  const firma = { ...origine.getRoot().getAsset().extras, modifiche: 'scala, orientamento, parti mobili separate, texture e geometria compresse' };
  mkdirSync('public/modelli', { recursive: true });
  let finito = doc;
  let finale = null;
  if (cfg.completa) {
    mkdirSync(LAVORO, { recursive: true });
    const grezzo = `${LAVORO}/${nome}-parti.glb`;
    await io.write(grezzo, doc);
    if (process.env.SOLO_PARTI) continue;
    const esito = spawnSync(PYTHON, [cfg.completa, grezzo, LAVORO], { stdio: 'inherit' });
    if (esito.status !== 0) throw new Error(`${cfg.completa} non è riuscito`);
    finito = await io.read(`${LAVORO}/${nome}-completo.glb`);
    finale = await finitura(finito, LAVORO, cfg.texture, cfg);
  }
  finito.getRoot().getAsset().extras = firma;
  // i materiali non si uniscono: vernice, vano e cabina del Chinook usano lo stesso disegno ma nel gioco hanno luce e colore diversi
  await finito.transform(dedup({ propertyTypes: ['Accessor', 'Mesh', 'Texture', 'Skin'] }), prune({ keepExtras: true, keepLeaves: true, keepAttributes: true }), ...(finale ? [] : [textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 94, effort: 90 })]), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  await io.write(cfg.uscita, finito);
  // le immagini che servono solo da vicino si scaricano dopo, durante il menu
  dividi(cfg.uscita);

  const dim = meno(hi, lo).map((v) => +(v * cfg.scala).toFixed(2));
  riepilogo[nome] = {
    originale: cfg.originale,
    scala: cfg.scala,
    isole: elenco.length,
    triangoli: elenco.reduce((s, r) => s + r.tri, 0),
    ...(finale && { finale }),
    dimensioni: { larghezza: dim[0], altezza: dim[1], lunghezza: dim[2] },
    suolo: +((lo[1] - cfg.origine[1]) * cfg.scala).toFixed(3),
    parti: Object.fromEntries([...nodi].map(([k, d]) => [k, { triangoli: d.triangoli, isole: d.isole, perno: metri(meno(d.perno, cfg.origine)).map((v) => +v.toFixed(3)), ...(parti.get(k).regola?.gradi !== undefined && { gradi: parti.get(k).regola.gradi }) }])),
  };
  console.log(nome, (statSync(cfg.uscita).size / 1e6).toFixed(2), 'MB', JSON.stringify(riepilogo[nome], null, 0));
}
writeFileSync('docs/modelli.json', JSON.stringify(riepilogo, null, 2) + '\n');
