// Controlla che la prova automatica (?prova=1) arrivi in fondo e che un guasto mostri un messaggio leggibile.
// I fotogrammi al secondo misurati qui non valgono nulla: il computer di prova non ha una scheda grafica.
// Uso: npm run build && node tools/prova.mjs [cartella]
import { mkdirSync } from 'node:fs';
import { apri } from './browser.mjs';

const cartella = process.argv[2] ?? 'foto';
mkdirSync(cartella, { recursive: true });

async function prova(webgpu) {
  const nome = webgpu ? 'webgpu' : 'webgl';
  // schermo piccolo: qui disegna il processore, e la prova intera deve stare in un paio di minuti
  const b = await apri({ webgpu, schermo: { width: 295, height: 205 } });
  try {
    await b.vai('prova=1', { ferma: false });
    await b.pagina.waitForSelector('.risultati', { timeout: 170_000 });
    // a prova finita il mondo dietro la tabella continuerebbe a muoversi, e senza scheda video la foto non arriverebbe mai
    await b.pagina.evaluate(() => { const g = window.__sim.gioco; g.disegna = () => {}; });
    await b.pagina.setViewportSize({ width: 1180, height: 820 });
    await b.pagina.screenshot({ path: `${cartella}/prova_${nome}.jpg`, type: 'jpeg', quality: 85 });
    const righe = await b.pagina.$$eval('.risultati tbody tr', (r) => r.map((x) => [...x.children].map((c) => c.textContent)));
    if (righe.length !== 6) throw new Error(`${nome}: attese 6 scene, trovate ${righe.length}`);
    const vuote = righe.filter((r) => r[1] === 'serve WebGPU').length;
    if (righe.some((r) => r[1] !== 'serve WebGPU' && !(Number(r[5].replaceAll('.', '')) > 40_000))) throw new Error(`${nome}: triangoli sbagliati: ${righe.map((r) => r[5])}`);
    if (vuote !== (webgpu ? 0 : 1)) throw new Error(`${nome}: ${vuote} scene saltate`);
    const largo = await b.pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.risultati').scrollWidth <= innerWidth);
    if (!largo) throw new Error(`${nome}: la tabella esce dallo schermo`);
    if (b.errori.length) throw new Error(`${nome}: errori in console\n${b.errori.join('\n')}`);
    return `ok  prova automatica ${nome}: ${righe.map((r) => `${r[0]} → ${r[5]} triangoli, ${r[6]} disegni`).join(' | ')}`;
  } finally {
    await b.chiudi();
  }
}

/** Triangoli, disegni e tempo della grafica devono essere numeri veri: servono per i risultati dell'iPad. */
async function misure() {
  const b = await apri({ schermo: { width: 590, height: 410 } });
  try {
    await b.vai('hud=0');
    const m = await b.pagina.evaluate(async () => {
      const g = window.__sim.gioco;
      g.azzeraMisure();
      const uno = [];
      for (let i = 0; i < 4; i++) {
        g.disegna();
        await g.motore.renderer.backend.device.queue.onSubmittedWorkDone();
        await new Promise((r) => setTimeout(r, 50));
        uno.push(g.misure().msGpu);
      }
      return { ...g.misure(), uno };
    });
    // ogni triangolo si disegna due volte, una per l'ombra: almeno i due modelli interi
    if (m.triangoli < 63968 + 15386 || m.disegni < 20) throw new Error(`misure: ${m.triangoli} triangoli, ${m.disegni} disegni`);
    if (!(m.msGpu > 0) || new Set(m.uno).size < 3) throw new Error(`misure: tempo della grafica fermo: ${m.uno}`);
    return `ok  misure vive: ${m.triangoli} triangoli, ${m.disegni} disegni, grafica ${m.uno.map((x) => x?.toFixed(0)).join('/')} ms`;
  } finally {
    await b.chiudi();
  }
}

/** Il file di un elicottero non arriva: deve comparire una spiegazione, non lo schermo nero. */
async function guasto() {
  const b = await apri({ webgpu: false });
  try {
    await b.pagina.route('**/ch47.glb*', (r) => r.abort());
    const messaggio = await b.vai('hud=1').then(() => null, (e) => e.message);
    await b.pagina.screenshot({ path: `${cartella}/guasto.jpg`, type: 'jpeg', quality: 85 });
    if (!messaggio?.includes('Non riesco a scaricare il modello Chinook')) throw new Error(`guasto: messaggio poco chiaro: ${messaggio}`);
    return `ok  guasto spiegato: ${messaggio.split('\n').slice(1, 3).join(' ')}`;
  } finally {
    await b.chiudi();
  }
}

// prima le due lunghe, poi le altre: tutte insieme si rubano il processore
const esiti = process.argv[3] === 'breve' ? [] : await Promise.allSettled([prova(true), prova(false)]);
esiti.push(...(await Promise.allSettled([misure(), guasto()])));
for (const e of esiti) console.log(e.status === 'fulfilled' ? e.value : `NO  ${e.reason.message}`);
if (esiti.some((e) => e.status === 'rejected')) process.exitCode = 1;
