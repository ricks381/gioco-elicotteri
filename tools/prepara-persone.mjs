// Prepara chi lavora col verricello: persona da soccorrere e addetto al portellone.
// Uso: npm run persone            (due minuti e mezzo; con --finitura riparte da ciò che è già cotto)
import { spawnSync } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { finitura } from './finitura.mjs';

const LAVORO = 'node_modules/.cache/modelli/persone';
const PYTHON = process.env.BLENDER_PYTHON ?? '/opt/blender-venv/bin/python';
const USCITA = 'public/modelli/persone.glb';

if (!process.argv.includes('--finitura')) {
  const r = spawnSync(PYTHON, ['tools/blender/persone.py', LAVORO], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('persone.py non è riuscito');
}
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(`${LAVORO}/persone-grezzo.glb`);
// ogni figura diventa un perno con dentro le sue mesh, come negli altri modelli
for (const n of doc.getRoot().listNodes()) {
  const mesh = n.getMesh();
  if (!mesh) continue;
  n.setMesh(null);
  n.addChild(doc.createNode(`${n.getName()}_mesh`).setMesh(mesh));
}
const finale = await finitura(doc, LAVORO, { persone: { colore: 'persone-colore', rilievo: 'persone-normali', orm: 'persone-orm' } }, { leggere: ['orm'] });
for (const m of doc.getRoot().listMaterials()) m.setDoubleSided(false);
doc.getRoot().getAsset().extras = { autore: 'fatto per questo gioco', licenza: 'CC0' };
await doc.transform(dedup(), prune({ keepExtras: true, keepLeaves: true, keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(USCITA, doc);
const riepilogo = JSON.parse(readFileSync('docs/modelli.json', 'utf8'));
riepilogo.persone = finale;
writeFileSync('docs/modelli.json', JSON.stringify(riepilogo, null, 2) + '\n');
console.log((statSync(USCITA).size / 1e6).toFixed(2), 'MB', JSON.stringify(finale));
