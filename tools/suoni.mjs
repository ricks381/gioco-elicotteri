/**
 * Registra ogni suono del gioco fuori dal tempo reale e lo misura, perché nel cloud nessuno può ascoltarlo.
 *   node tools/suoni.mjs cartella [parole…] [--wav] [--immagini]
 * Per ogni scena di `test/suoni/scene.ts`: volume, picco, quanto resta sull'iPad, bande di frequenza, ritmo delle pale, scatti.
 * Le parole filtrano le scene per nome. Con --wav salva i file da ascoltare, con --immagini gli spettrogrammi.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { build } from 'vite';

const args = process.argv.slice(2);
const opzioni = args.filter((a) => a.startsWith('--'));
const [cartella, ...parole] = args.filter((a) => !a.startsWith('--'));
if (!cartella) throw new Error('Manca la cartella: node tools/suoni.mjs cartella');
mkdirSync(cartella, { recursive: true });
const pronti = resolve(cartella, '.pronti');
const uno = async (nome) => {
  await build({ configFile: false, logLevel: 'error', build: { ssr: `test/suoni/${nome}.ts`, outDir: join(pronti, nome), minify: false } });
  return import(pathToFileURL(join(pronti, nome, `${nome}.js`)).href);
};
const [{ SCENE, registra, FS }, A] = [await uno('scene'), await uno('analisi')];
rmSync(pronti, { recursive: true });

function wav({ sinistra, destra }) {
  const n = sinistra.length;
  const b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * 4, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(2, 22);
  b.writeUInt32LE(FS, 24);
  b.writeUInt32LE(FS * 4, 28);
  b.writeUInt16LE(4, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, sinistra[i])) * 32767), 44 + i * 4);
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, destra[i])) * 32767), 46 + i * 4);
  }
  return b;
}

/** Spettrogramma: tempo verso destra, note da 30 Hz a 16 kHz verso l'alto, chiaro = forte. */
async function immagine(x, file, largo = 900, alto = 300) {
  const n = 2048;
  const dati = Buffer.alloc(largo * alto * 3);
  for (let c = 0; c < largo; c++) {
    const da = Math.floor((c / largo) * Math.max(0, x.length - n));
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = (x[da + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
    A.fft(re, im);
    for (let r = 0; r < alto; r++) {
      const hz = 30 * (16_000 / 30) ** (1 - r / alto);
      const k = Math.max(1, Math.round((hz * n) / FS));
      const v = Math.max(0, Math.min(1, (20 * Math.log10(Math.hypot(re[k], im[k]) / (n / 4) + 1e-9) + 90) / 80));
      dati[(r * largo + c) * 3] = 255 * Math.min(1, v * 1.6);
      dati[(r * largo + c) * 3 + 1] = 255 * v ** 2;
      dati[(r * largo + c) * 3 + 2] = 255 * Math.max(0, 0.45 * Math.sin(v * 3.1) + (v > 0.85 ? (v - 0.85) * 4 : 0));
    }
  }
  await sharp(dati, { raw: { width: largo, height: alto, channels: 3 } }).png().toFile(file);
}

const righe = [];
for (const [nome, scena] of Object.entries(SCENE)) {
  if (parole.length && !parole.some((p) => nome.includes(p))) continue;
  const r = registra(scena);
  const mono = r.sinistra.map((v, i) => (v + r.destra[i]) / 2);
  const ritmo = A.ritmo(mono, FS);
  const b = A.bande(mono, FS).map((v) => Math.round(v * 100));
  const t = (n) => n.toFixed(1);
  righe.push({
    scena: nome,
    volume: t(A.volume([r.sinistra, r.destra], FS)),
    iPad: t(A.volume([A.daIPad(r.sinistra, FS), A.daIPad(r.destra, FS)], FS)),
    picco: Math.max(A.picco(r.sinistra), A.picco(r.destra)).toFixed(2),
    frena: r.frena.toFixed(2),
    '20-80-400-1500-5k-16k': b.join(' '),
    colpi: t(ritmo.colpi),
    batte: ritmo.batte.toFixed(2),
    batteIPad: A.ritmo(A.daIPad(mono, FS), FS).batte.toFixed(2),
    scatti: A.scatti(mono),
    carico: `${(r.tempo * 100).toFixed(1)}%`,
  });
  if (opzioni.includes('--wav')) writeFileSync(join(cartella, `${nome}.wav`), wav(r));
  if (opzioni.includes('--immagini')) await immagine(mono, join(cartella, `${nome}.png`));
}
console.table(Object.fromEntries(righe.map(({ scena, ...r }) => [scena, r])));
