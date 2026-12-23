// Controlla che WebGPU e WebGL2 (riserva) disegnino la stessa immagine: differenza media dei colori.
// Uso: npm run build && node tools/confronto.mjs [cartella]
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import { apri } from './browser.mjs';

const cartella = process.argv[2] ?? 'foto';
mkdirSync(cartella, { recursive: true });
const scatta = async (webgpu) => {
  const b = await apri({ webgpu, schermo: { width: 590, height: 410 } });
  try {
    await b.vai('hud=0');
    await b.pagina.evaluate(() => window.__sim.imposta({ vista: 'entrambi', risoluzione: 1, nuvole: 0 }));
    const f = `${cartella}/confronto_${webgpu ? 'webgpu' : 'webgl'}.jpg`;
    await b.foto(f);
    if (b.errori.length) throw new Error(b.errori.join('\n'));
    return sharp(f).removeAlpha().raw().toBuffer();
  } finally {
    await b.chiudi();
  }
};
const [a, c] = await Promise.all([scatta(true), scatta(false)]);
let d = 0;
for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - c[i]);
d /= a.length;
console.log(`Differenza media WebGPU / WebGL2: ${d.toFixed(2)} su 255`);
if (d > 2.5) process.exit(1);
