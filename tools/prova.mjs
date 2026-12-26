// Controlla che la prova automatica (?prova=1) arrivi in fondo e che un guasto mostri un messaggio leggibile.
// I fotogrammi al secondo misurati qui non valgono nulla: il computer di prova non ha una scheda grafica.
// Uso: npm run build && node tools/prova.mjs [cartella] [breve | webgpu | webgl]   (breve = senza la prova da 60 s; webgpu, webgl = solo quella, con un motore solo)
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
    const da = performance.now();
    await b.pagina.waitForSelector('.risultati', { timeout: 260_000 }).catch(async () => {
      throw new Error(`${nome}: in ${((performance.now() - da) / 1000).toFixed(0)} s è arrivata solo a "${await b.pagina.$eval('.stato-prova', (x) => x.textContent).catch(() => 'niente')}"`);
    });
    // a prova finita il mondo dietro la tabella continuerebbe a muoversi, e senza scheda video la foto non arriverebbe mai
    await b.pagina.evaluate(() => { const g = window.__sim.gioco; g.disegna = () => {}; });
    await b.pagina.setViewportSize({ width: 1180, height: 820 });
    await b.pagina.screenshot({ path: `${cartella}/prova_${nome}.jpg`, type: 'jpeg', quality: 85 });
    const righe = await b.pagina.$$eval('.risultati tbody tr', (r) => r.map((x) => [...x.children].map((c) => c.textContent)));
    if (righe.length !== 6) throw new Error(`${nome}: attese 6 scene, trovate ${righe.length}`);
    if (righe.some((r) => !(Number(r[5].replaceAll('.', '')) > 40_000))) throw new Error(`${nome}: triangoli sbagliati: ${righe.map((r) => r[5])}`);
    const largo = await b.pagina.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.querySelector('.risultati').scrollWidth <= innerWidth);
    if (!largo) throw new Error(`${nome}: la tabella esce dallo schermo`);
    if (b.errori.length) throw new Error(`${nome}: errori in console\n${b.errori.join('\n')}`);
    return `ok  prova automatica ${nome}: ${righe.map((r) => `${r[0]} → ${r[5]} triangoli, ${r[6]} disegni`).join(' | ')}`;
  } finally {
    await b.chiudi();
  }
}

/** Ciò che si scarica prima di vedere il menu: più di 40 MB sono troppi per una rete lenta. */
const PRIMO_CARICAMENTO = 40;
async function peso() {
  const b = await apri({ webgpu: false, schermo: { width: 590, height: 410 } });
  try {
    await b.pagina.addInitScript(() => {
      const t = setInterval(() => window.__sim && (clearInterval(t), (window.__pronto = performance.now())), 10);
    });
    await b.vai('hud=0');
    const mb = await b.pagina.evaluate(() => performance.getEntriesByType('resource').filter((r) => r.startTime < window.__pronto).reduce((s, r) => s + r.encodedBodySize, 0) / 1e6);
    if (!(mb > 10 && mb < PRIMO_CARICAMENTO)) throw new Error(`primo caricamento: ${mb.toFixed(1)} MB, al massimo ${PRIMO_CARICAMENTO}`);
    return `ok  primo caricamento: ${mb.toFixed(1)} MB su ${PRIMO_CARICAMENTO}`;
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
const parte = process.argv[3];
const esiti = parte === 'breve' ? [] : await Promise.allSettled([true, false].filter((g) => !parte || g === (parte === 'webgpu')).map(prova));
if (!parte || parte === 'breve') esiti.push(...(await Promise.allSettled([misure(), guasto(), peso()])));
for (const e of esiti) console.log(e.status === 'fulfilled' ? e.value : `NO  ${e.reason.message}`);
if (esiti.some((e) => e.status === 'rejected')) process.exitCode = 1;
