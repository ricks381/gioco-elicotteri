// Voli lunghi: mezz'ora di gioco di fila, cambiando elicottero, tempo, ora, missione, con carichi, incidenti, pause e foto.
// La memoria deve restare la stessa: si misura al menu, alla fine di ogni giro, dopo aver fatto pulire al browser ciò che non serve più.
// Uso: npm run build && node tools/lunghi.mjs [giri]   (12 giri = 32 minuti di gioco, circa 4 minuti veri)
import { apri } from './browser.mjs';
import { montaPilota, preparaMani } from './pilota.mjs';

const GIRI = Number(process.argv[2] ?? 12);
/** Da quale giro si comincia: per ripetere solo quello che si è rotto. */
const PRIMO = Number(process.argv[3] ?? 0);
/** Nei primi otto giri ogni volta c'è una missione mai vista, che porta in memoria luoghi e oggetti suoi: restano, ed è giusto. Da lì in poi quanto può crescere in tutto. */
const RODAGGIO = 8;
const LIMITI = { js: 1.5, wasm: 0, grafica: 1, immagini: 0, forme: 0, programmi: 0, elementi: 20, ascoltatori: 5, corpi: 0 };

const b = await apri({ schermo: { width: 590, height: 410 } });
const p = b.pagina;
await p.addInitScript(preparaMani);
await p.addInitScript(() => {
  // la memoria del motore fisico e il numero di programmi della scheda video non si leggono da nessuna parte: si contano da qui
  window.__peso = { memorie: [], programmi: 0 };
  for (const nome of ['instantiate', 'instantiateStreaming']) {
    const f = WebAssembly[nome].bind(WebAssembly);
    WebAssembly[nome] = async (...a) => {
      const r = await f(...a);
      const m = (r.instance ?? r).exports?.memory;
      if (m) window.__peso.memorie.push(m);
      return r;
    };
  }
  for (const n of ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline']) {
    const f = GPUDevice.prototype[n];
    GPUDevice.prototype[n] = function (...a) { window.__peso.programmi++; return f.apply(this, a); };
  }
});
const cdp = await p.context().newCDPSession(p);
await cdp.send('Performance.enable');

async function pesa() {
  for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage');
  const { metrics } = await cdp.send('Performance.getMetrics');
  const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
  const g = await p.evaluate(() => {
    const { memory } = window.__sim.gioco.motore.renderer.info;
    const mondi = window.__mondi ?? [];
    return { wasm: window.__peso.memorie.reduce((s, x) => s + x.buffer.byteLength, 0) / 1048576, programmi: window.__peso.programmi, immagini: memory.textures, forme: memory.geometries, grafica: (memory.total ?? memory.texturesSize) / 1048576, corpi: mondi.reduce((s, w) => s + w.bodies.len() + w.colliders.len() + w.impulseJoints.len(), 0) };
  });
  return { js: m.JSHeapUsedSize / 1048576, elementi: m.Nodes, ascoltatori: m.JSEventListeners, ...g };
}

const tocca = (nome) => p.getByRole('button', { name: nome }).first().tap();
let minuti = 0;
/** Fa passare secondi di gioco, disegnando qualche fotogramma lungo la strada. */
const passa = (secondi, { pilota = false } = {}) => {
  minuti += secondi / 60;
  return p.evaluate(async ([s, gioca]) => {
    for (let t = 0; t < s; t += 15) {
      if (gioca) window.__pilota.gioca(Math.min(15, s - t));
      else window.__sim.vivi(Math.min(15, s - t), { fps: 30, disegna: false });
      window.__sim.gioco.avanza(1000 / 60);
      await new Promise((r) => setTimeout(r, 0));
    }
  }, [secondi, pilota]);
};

const TEMPI = ['nuvoloso', 'pioggia', 'vento', 'nebbia', 'sabbia', 'sereno'];
/** Un giro: una missione cominciata, messa in pausa e lasciata a metà, poi volo libero con un po' di tutto. Finisce al menu. */
async function giro(n) {
  const missioni = await p.evaluate(() => window.__sim.missioni.filter((m) => !m.lezione).map((m) => m.id));
  await p.evaluate((id) => window.__sim.missione(id, false), missioni[n % missioni.length]);
  await p.evaluate(() => { window.__pilota.azzera(); window.__sim.gioco.congelato = false; });
  await passa(60, { pilota: true });
  await tocca('Pausa');
  await passa(5);
  // se non c'è ancora un punto di controllo si riprende e basta
  await tocca((await p.getByRole('button', { name: 'Dal punto di controllo' }).count()) ? 'Dal punto di controllo' : 'Riprendi');
  await p.evaluate(() => { window.__pilota.azzera(); window.__sim.gioco.congelato = false; });
  await passa(15, { pilota: true });
  await tocca('Pausa');
  await tocca('Esci dalla missione');
  // si torna all'elenco delle missioni: lo si chiude, come farebbe chiunque
  // la maniglia va lasciata: terrebbe in vita la pagina chiusa, e sembrerebbe una perdita del gioco
  await (await p.waitForSelector('.pagina.elenco')).dispose();
  await tocca('Indietro');
  const heli = n % 2 ? 'ch47' : 'seahawk';
  await p.evaluate(async ([id, meteo, ora]) => {
    const s = window.__sim;
    s.finisci();
    await s.vola(id, { x: 3360, z: 3120, altezza: 6, prua: 285, mappa: true });
    s.imposta({ meteo, ora });
    s.comandi({ hovering: true });
  }, [heli, TEMPI[n % TEMPI.length], (n * 5) % 24]);
  await passa(15);
  await p.evaluate(([ch47]) => {
    const s = window.__sim;
    s.comandi({ hovering: false, su: 0.3 });
    s.corda({ appendi: ch47 ? 'camion' : 'cassa', cala: 12 });
  }, [heli === 'ch47']);
  await passa(15);
  await p.evaluate(() => { window.__sim.comandi({ su: 0, avanti: 0.6 }); window.__sim.gioco.sessione.telecamere.tipo = 'gancio'; });
  await passa(15);
  await p.evaluate(() => { const s = window.__sim; s.corda({ sgancia: true }); s.gioco.sessione.telecamere.tipo = 'esterna'; });
  await passa(10);
  // un incidente, la ripartenza, e una foto dall'album
  await p.evaluate(() => window.__sim.gioco.sessione.volo.corpo.setLinvel({ x: 0, y: -45, z: 0 }, true));
  await passa(15);
  await p.evaluate(async () => { await window.__sim.foto(0.5); });
  await p.evaluate(() => window.__sim.finisci());
  await passa(2);
}

const righe = [];
const inizio = performance.now();
await b.vai('');
await p.evaluate(montaPilota);
await p.evaluate(async () => {
  const s = window.__sim;
  s.imposta({ risoluzione: 0.5 });
  window.__pilota.mani('dita');
  await s.vola('seahawk');
  await s.gioco.arruolata;
  // se qualcosa si rompe a metà di mezz'ora di gioco, bisogna sapere dov'era
  const g = s.gioco;
  const applica = g.applica.bind(g);
  const bene = (v) => [v.x, v.y, v.z].every(Number.isFinite);
  g.applica = () => {
    const c = g.motore.camera.position;
    const prima = bene(c);
    const racconta = (perche) => {
      const { volo, telecamere: t, operazioni: o } = g.sessione ?? {};
      const numeri = { telecamera: t?.tipo, prima, esterna: t?.esterna, dito: t?.dito, meta: t?.meta, riposto: o?.corda.riposto, apice: o?.corda.carico?.apice, gancio: o?.gancio, dove: volo?.adesso.posizione, prua: volo?.letture.prua, altezza: volo?.letture.altezza, velocita: volo?.letture.velocita, missione: g.incarico?.partita.missione.id, passo: g.incarico?.partita.indice, tempo: g.tempo, disegnato: g.disegnato };
      return new Error(`${perche} ${JSON.stringify(numeri, (k, v) => (typeof v !== 'number' ? v : Number.isFinite(v) ? +v.toFixed(2) : String(v)))}`);
    };
    try { applica(); } catch (e) { throw racconta(String(e)); }
    if (!bene(c)) throw racconta('posizione non valida');
  };
  // i mondi della fisica: quello del volo
  window.__mondi = [s.gioco.sessione.mondo.rapier];
  s.finisci();
});
for (let i = 0; i < GIRI; i++) {
  await giro(i + PRIMO);
  righe.push(await pesa());
  const r = righe.at(-1);
  console.log(`giro ${i + 1}, ${minuti.toFixed(0)} min di gioco, ${((performance.now() - inizio) / 1000).toFixed(0)} s: ${Object.entries(r).map(([k, v]) => `${k} ${Number.isInteger(v) ? v : v.toFixed(1)}`).join(', ')}`);
}
const base = righe[Math.max(0, Math.min(RODAGGIO, GIRI - 1) - 1)];
const fine = righe.at(-1);
for (const [k, limite] of Object.entries(LIMITI)) {
  const cresce = fine[k] - base[k];
  const ok = cresce <= limite;
  if (!ok) process.exitCode = 1;
  console.log(`${ok ? 'ok ' : 'NO '} ${k}: ${base[k].toFixed(1)} → ${fine[k].toFixed(1)}`);
}
if (b.errori.length) { process.exitCode = 1; console.log('NO  errori in console', b.errori.slice(0, 5)); }
await b.chiudi();
