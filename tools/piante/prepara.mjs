// Alberi, cespugli ed erba: Blender li costruisce (vedi `piante.py`), qui le due immagini diventano KTX2.
// Uso: npm run piante
import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { compressore } from '../finitura.mjs';

const LAVORO = 'node_modules/.cache/modelli/piante';
const python = process.env.BLENDER_PYTHON ?? '/opt/blender-venv/bin/python';
const lancia = (programma, opzioni, stampa) => {
  const r = spawnSync(programma, opzioni, { stdio: stampa ? 'inherit' : 'pipe', encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${programma}: ${r.stdout ?? ''}\n${r.stderr ?? ''}`);
};
if (!process.argv.includes('--solo-immagini')) lancia(python, ['tools/piante/piante.py', LAVORO], true);
const basisu = compressore('node_modules/.cache/modelli');
for (const [nome, uscita] of [['rami', 'piante-rami'], ['lontane', 'piante-lontane']]) {
  const file = `public/mondo/${uscita}.ktx2`;
  lancia(basisu, ['-ktx2', '-comp_level', '2', '-q', '255', '-mipmap', '-mip_clamp', '-file', `${LAVORO}/${nome}.png`, '-output_file', file], false);
  console.log(file, (statSync(file).size / 1e6).toFixed(2), 'MB');
}
