// Apre la versione compilata del gioco in un browser grande come un iPad, a tempo fermo.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';

const { chromium } = createRequire(import.meta.url)('playwright');
export const IPAD = { width: 1180, height: 820 };

export async function apri({ webgpu = true, schermo = IPAD, densita = 1 } = {}) {
  // DIST = un'altra cartella compilata: per confrontare due versioni, o provarne una mentre l'altra è in uso
  const server = await preview({ ...(process.env.DIST && { build: { outDir: process.env.DIST } }), root: fileURLToPath(new URL('..', import.meta.url)), preview: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
  const base = server.resolvedUrls.local[0];
  // WebGPU c'è solo nel Chromium completo, e disegna solo fuori schermo (parametro fuorischermo=1)
  const browser = await chromium.launch(
    webgpu
      ? { channel: 'chromium', args: ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan', '--use-vulkan=swiftshader', '--use-angle=vulkan', '--disable-vulkan-surface'] }
      : { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  );
  const contesto = await browser.newContext({ viewport: schermo, deviceScaleFactor: densita, hasTouch: true, isMobile: true, locale: 'it-IT' });
  const pagina = await contesto.newPage();
  const errori = [];
  pagina.on('console', (m) => m.type() === 'error' && errori.push(m.text()));
  pagina.on('pageerror', (e) => errori.push(String(e)));
  pagina.on('requestfailed', (r) => errori.push(`richiesta fallita: ${r.url()} ${r.failure()?.errorText}`));
  return {
    pagina,
    errori,
    /** Apre il gioco con i parametri dati e aspetta che sia pronto. */
    async vai(parametri = '', { ferma = true } = {}) {
      const modo = webgpu ? 'fuorischermo=1' : 'webgl=1';
      await pagina.goto(`${base}?${modo}${parametri && `&${parametri}`}`, { waitUntil: 'commit' });
      await pagina.waitForFunction(() => window.__sim || document.querySelector('.guasto'), null, { timeout: 120_000 });
      const guasto = await pagina.evaluate(() => document.querySelector('.guasto pre')?.textContent);
      if (guasto) throw new Error(`Il gioco non è partito:\n${guasto}`);
      if (ferma) await pagina.evaluate(() => { window.__sim.pausa(true); window.__sim.imposta({ gira: false }); });
      // gli oggetti da sollevare arrivano poco dopo l'avvio. Prima la pausa: senza scheda video i fotogrammi dell'attesa farebbero la fila per minuti
      await pagina.evaluate(() => window.__sim.gioco.oggetti().then(() => window.__sim.gioco.daVicino?.()));
    },
    /** Disegna e salva un fotogramma senza interfaccia. */
    async foto(percorso) {
      const dati = await pagina.evaluate(() => window.__sim.foto());
      writeFileSync(percorso, Buffer.from(dati.split(',')[1], 'base64'));
    },
    async chiudi() {
      await browser.close();
      await server.close();
    },
  };
}
