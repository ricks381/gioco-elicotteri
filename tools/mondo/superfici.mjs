// Superfici di terreno ed edifici: scarica foto vere da Poly Haven (CC0), le porta alla tinta voluta e le impila in quattro file compressi.
// Uso: npm run superfici          (due minuti la prima volta, poi riusa ciò che ha già scaricato e compresso)
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { compressore } from '../finitura.mjs';

const LAVORO = 'node_modules/.cache/modelli/superfici';
const LATO = 1024;

/**
 * Ogni strato: foto di partenza, tinta media (null = quella della foto), quanto resta del colore proprio (0 = grigio, 1 = com'è), contrasto e, se serve, quanto un punto può allontanarsi dalla media (toglie macchie bianche o nere che si ripetono).
 * L'ordine è quello usato da `src/world/superfici.ts`.
 */
const PILE = {
  terreno: [
    ['sabbia', 'aerial_beach_01', '#d9c294', 0.5, 1.5, 1.22],
    ['erba', 'leafy_grass', '#6f7d3c', 0.75, 1.15],
    ['secca', 'withered_grass', '#a8975f', 0.4, 1],
    ['roccia', 'marble_cliff_01', '#948c7f', 0.35, 1],
    ['ghiaia', 'ganges_river_pebbles', '#9a9487', 0.6, 1],
    ['fango', 'brown_mud_03', '#6b5b45', 0.7, 1],
    ['neve', 'snow_02', '#eef2f7', 0.3, 0.7],
    ['terra', 'brown_mud_dry', '#97784f', 0.6, 0.9],
    ['asfalto', 'asphalt_02', '#5b5c5c', 0.5, 0.9, 1.25],
    ['sottobosco', 'sparse_grass', '#4d4a28', 0.8, 1],
  ],
  edifici: [
    ['intonaco', 'painted_plaster_wall', '#bcbcbc', 0.5, 1.8],
    ['tegole', 'clay_roof_tiles_02', '#bcbcbc', 0.8, 0.9],
    ['pietra', 'old_stone_wall', '#bcbcbc', 0.7, 1],
    ['legno', 'weathered_planks', '#bcbcbc', 0.6, 1],
    ['lamiera', 'corrugated_iron_02', '#bcbcbc', 0.4, 1],
    ['cemento', 'concrete_wall_008', '#bcbcbc', 0.3, 1.3],
    ['asfalto', 'asphalt_02', '#bcbcbc', 0.4, 1, 1.25],
    ['ciottoli', 'cobblestone_floor_08', '#bcbcbc', 0.6, 1],
  ],
};

const lineare = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const video = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const LIN = Float32Array.from({ length: 256 }, (_, i) => lineare(i / 255));
const esa = (t) => [1, 3, 5].map((i) => lineare(parseInt(t.slice(i, i + 2), 16) / 255));

async function scarica(nome, tipi) {
  for (const tipo of tipi) {
    const file = `${LAVORO}/foto/${nome}_${tipo}.jpg`;
    if (existsSync(file)) return file;
    const r = await fetch(`https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${nome}/${nome}_${tipo}_1k.jpg`, { headers: { 'user-agent': 'asset-tool' } });
    if (!r.ok) continue;
    writeFileSync(file, Buffer.from(await r.arrayBuffer()));
    return file;
  }
  throw new Error(`${nome}: mancano ${tipi}`);
}

const pixel = (file, canali) => sharp(file).resize(LATO, LATO).removeAlpha().toColourspace(canali === 1 ? 'b-w' : 'srgb').raw().toBuffer();

async function prepara([strato, nome, tinta, suo, contrasto, tetto = 9], pila) {
  const [colore, normali, ruvido, alto] = await Promise.all([['diff'], ['nor_gl'], ['rough'], ['disp']].map((t) => scarica(nome, t)));
  const c = await pixel(colore, 3);
  const n = c.length / 3;
  const media = [0, 0, 0];
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) media[k] += LIN[c[i * 3 + k]] / n;
  const voglio = tinta ? esa(tinta) : media;
  const uscita = Buffer.alloc(c.length);
  for (let i = 0; i < n; i++) {
    const rapporto = [0, 1, 2].map((k) => Math.min(tetto, Math.max(tetto < 9 ? 1 / tetto : 0, LIN[c[i * 3 + k]] / media[k])));
    const grigio = 0.3 * rapporto[0] + 0.55 * rapporto[1] + 0.15 * rapporto[2];
    for (let k = 0; k < 3; k++) uscita[i * 3 + k] = Math.min(255, Math.round(255 * video(voglio[k] * Math.max(0.02, (grigio + (rapporto[k] - grigio) * suo) ** contrasto))));
  }
  const [nn, rr, hh] = [await pixel(normali, 3), await pixel(ruvido, 1), await pixel(alto, 1)];
  // le altezze si allargano tra 0 e 1: servono a decidere quale materiale spunta dove due si incontrano
  const ordinate = [...hh.filter((_, i) => i % 97 === 0)].sort((a, b) => a - b);
  const [basso, cima] = [ordinate[Math.floor(ordinate.length * 0.02)], ordinate[Math.floor(ordinate.length * 0.98)]];
  // pendenze e altezza si rimpiccioliscono separate: insieme, dove l'altezza è quasi zero (trasparente) si perderebbero anche le pendenze
  const pendenze = Buffer.alloc(n * 3);
  const altezze = Buffer.alloc(n);
  for (let i = 0; i < n; i++) {
    pendenze[i * 3] = nn[i * 3];
    pendenze[i * 3 + 1] = nn[i * 3 + 1];
    pendenze[i * 3 + 2] = rr[i];
    altezze[i] = Math.max(1, Math.min(255, ((hh[i] - basso) / Math.max(1, cima - basso)) * 255));
  }
  const meta = (dati, channels) => sharp(dati, { raw: { width: LATO, height: LATO, channels } }).resize(LATO / 2, LATO / 2, { kernel: 'cubic' }).toColourspace(channels === 1 ? 'b-w' : 'srgb').raw().toBuffer();
  const [p2, a2] = await Promise.all([meta(pendenze, 3), meta(altezze, 1)]);
  const maschera = Buffer.alloc(n);
  for (let i = 0; i < n / 4; i++) maschera.set([p2[i * 3], p2[i * 3 + 1], p2[i * 3 + 2], Math.max(1, a2[i])], i * 4);
  const file = [`${LAVORO}/${pila}-${strato}-colore.png`, `${LAVORO}/${pila}-${strato}-rilievo.png`];
  await sharp(uscita, { raw: { width: LATO, height: LATO, channels: 3 } }).png().toFile(file[0]);
  // metà lato: il rilievo compresso pesa il quadruplo del colore e in volo la differenza non si vede
  await sharp(maschera, { raw: { width: LATO / 2, height: LATO / 2, channels: 4 } }).png().toFile(file[1]);
  return file;
}

mkdirSync(`${LAVORO}/foto`, { recursive: true });
mkdirSync('public/mondo', { recursive: true });
const basisu = compressore('node_modules/.cache/modelli');
for (const [pila, strati] of Object.entries(PILE)) {
  const file = await Promise.all(strati.map((s) => prepara(s, pila)));
  for (const [i, nome, opzioni] of [
    [0, 'colore', ['-comp_level', '2', '-q', '200']],
    [1, 'rilievo', ['-uastc', '-uastc_level', '2', '-uastc_rdo_l', '3', '-linear']],
  ]) {
    const png = file.map((f) => f[i]);
    const firma = createHash('sha1').update(opzioni.join());
    for (const p of png) firma.update(readFileSync(p));
    const fatto = `${LAVORO}/${pila}-${nome}-${firma.digest('hex').slice(0, 12)}.ktx2`;
    if (!existsSync(fatto)) {
      const r = spawnSync(basisu, ['-ktx2', ...opzioni, '-mipmap', '-tex_type', '2darray', ...png.flatMap((p) => ['-file', p]), '-output_file', fatto], { encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`basisu: ${r.stdout}\n${r.stderr}`);
    }
    const uscita = `public/mondo/${pila}-${nome}.ktx2`;
    copyFileSync(fatto, uscita);
    console.log(uscita, (statSync(uscita).size / 1e6).toFixed(2), 'MB');
  }
}
