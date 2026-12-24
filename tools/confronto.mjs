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
    const nome = webgpu ? 'webgpu' : 'webgl';
    const immagini = [];
    for (const scena of ['fermi', 'volo', 'corda', 'sabbia', 'pioggia']) {
      await b.pagina.evaluate(async (scena) => {
        const s = window.__sim;
        s.imposta({ vista: 'entrambi', risoluzione: 1 });
        if (scena === 'fermi') return;
        if (scena === 'sabbia' || scena === 'pioggia') {
          // nuvola, veli, granelli e segni a terra; poi gocce, bagnato e luci di notte
          const sabbia = scena === 'sabbia';
          s.imposta({ ora: sabbia ? 17.5 : 20.5, meteo: sabbia ? 'sereno' : 'pioggia' });
          await s.vola('seahawk', sabbia ? { x: 3360, z: 3120, altezza: 5, prua: 60, mappa: true } : { x: 20, z: -60, altezza: 6, prua: 20 });
          s.comandi({ hovering: true });
          // la scena della corda lascia la telecamera libera e lontana
          s.gioco.sessione.telecamere.scegli('inseguimento');
          for (let i = 0; i < 8; i++) s.vivi(0.5, { fps: 30, disegna: false });
          // di fianco, da vicino
          const t = s.gioco.sessione.telecamere;
          t.tipo = 'foto';
          const q = s.gioco.sessione.volo.adesso.posizione;
          t.libera.posizione.set(q.x - 14, q.y + 1.5, q.z + 22);
          Object.assign(t.libera, { giro: Math.atan2(-14, 22), alto: -0.05, fov: 50 });
          s.prepara();
          if (sabbia && s.gioco.effetti.polvere.totale < 1) throw new Error('nella scena della sabbia non c\'è polvere');
          return;
        }
        if (scena === 'corda') {
          // corda lenta, cinghie, contorno giallo e gancio, da vicino
          await s.vola('seahawk', { x: 33, z: 15.5, altezza: 9, prua: 20 });
          await s.gioco.arruolata;
          s.comandi({ hovering: true });
          s.corda({ cala: 11 });
          s.avanza(400);
          const t = s.gioco.sessione.telecamere;
          t.tipo = 'foto';
          Object.assign(t.libera, { giro: -2.54, alto: -0.26, fov: 50 });
          // un poco a lato dell'elicottero, all'altezza di una persona
          const q = s.gioco.sessione.volo.adesso.posizione;
          const [x, z] = [q.x - 3, q.z - 4.9];
          t.libera.posizione.set(x, s.gioco.rilievo.altezza(x, z) + 2.4, z);
          s.prepara();
          return;
        }
        await s.vola('seahawk', { x: 200, z: 250, altezza: 30, prua: 240 });
        s.comandi({ avanti: 0.8 });
        for (let i = 0; i < 90; i++) (s.avanza(6), s.prepara());
      }, scena);
      const f = `${cartella}/confronto_${scena}_${nome}.jpg`;
      await b.foto(f);
      immagini.push(await sharp(f).removeAlpha().raw().toBuffer());
    }
    if (b.errori.length) throw new Error(b.errori.join('\n'));
    return immagini;
  } finally {
    await b.chiudi();
  }
};
const [a, c] = await Promise.all([scatta(true), scatta(false)]);
for (const [n, scena] of ['elicotteri fermi', 'in volo', 'corda e carichi', 'nuvola di sabbia', 'pioggia di sera'].entries()) {
  let d = 0;
  for (let i = 0; i < a[n].length; i++) d += Math.abs(a[n][i] - c[n][i]);
  d /= a[n].length;
  console.log(`Differenza media WebGPU / WebGL2, ${scena}: ${d.toFixed(2)} su 255`);
  if (d > 2.5) process.exitCode = 1;
}
