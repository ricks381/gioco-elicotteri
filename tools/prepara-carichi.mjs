// Prepara gli oggetti da sollevare: li costruisce Blender, poi texture compresse e versioni leggere.
// Uso: npm run carichi            (due minuti; con --finitura riparte da ciò che Blender ha già cotto)
import { spawnSync } from 'node:child_process';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, meshopt, prune } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { finitura } from './finitura.mjs';

const LAVORO = 'node_modules/.cache/modelli/carichi';
const PYTHON = process.env.BLENDER_PYTHON ?? '/opt/blender-venv/bin/python';
const USCITA = 'public/modelli/carichi.glb';

if (!process.argv.includes('--finitura')) {
  const r = spawnSync(PYTHON, ['tools/blender/carichi.py', LAVORO], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('carichi.py non è riuscito');
}
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(`${LAVORO}/carichi-grezzo.glb`);
const finale = await finitura(doc, LAVORO, { carichi: { colore: 'carichi-colore', rilievo: 'carichi-rilievo', orm: 'carichi-maschera' } }, { leggere: ['colore', 'orm'], grana: 1.4 });
for (const m of doc.getRoot().listMaterials()) m.setDoubleSided(false);
doc.getRoot().getAsset().extras = { autore: 'fatto per questo gioco, con pezzi di Poly Haven', licenza: 'CC0' };
await doc.transform(dedup(), prune({ keepExtras: true, keepLeaves: true, keepAttributes: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
await io.write(USCITA, doc);
const riepilogo = JSON.parse(readFileSync('docs/modelli.json', 'utf8'));
riepilogo.carichi = finale;
writeFileSync('docs/modelli.json', JSON.stringify(riepilogo, null, 2) + '\n');
console.log((statSync(USCITA).size / 1e6).toFixed(2), 'MB', JSON.stringify(finale));
