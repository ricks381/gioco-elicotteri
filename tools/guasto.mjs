// Interrompe davvero la scheda video durante il gioco e controlla che riparta da sola: stessa immagine, stesso volo, stessa missione.
// Uso: npm run build && node tools/guasto.mjs [cartella] [webgpu | webgl]
import { mkdirSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { apri } from './browser.mjs';

const cartella = process.argv[2] ?? 'foto';
mkdirSync(cartella, { recursive: true });

/** Spegne la scheda video come fa iPadOS: da qui in poi quella di prima non risponde più. */
const rompi = (pagina) => pagina.evaluate(async () => {
  const { renderer, webgpu } = window.__sim.gioco.motore;
  if (webgpu) {
    renderer.backend.device.destroy();
    // `destroy` non fa partire l'avviso: Three.js lo considera voluto
    renderer.onDeviceLost({ api: 'WebGPU', message: 'interrotta apposta', reason: 'unknown' });
  } else {
    const ext = renderer.backend.gl.getExtension('WEBGL_lose_context');
    ext.loseContext();
    setTimeout(() => ext.restoreContext(), 400);
  }
  await new Promise((r) => setTimeout(r, 50));
});

const ripreso = (pagina) => pagina.waitForFunction(() => document.querySelector('.guasto') || (!window.__sim.gioco.motore.perso && !document.querySelector('.ripresa')), null, { timeout: 120_000 });

const scatta = async (b, nome) => {
  const dati = Buffer.from((await b.pagina.evaluate(() => window.__sim.foto(0.95))).split(',')[1], 'base64');
  writeFileSync(`${cartella}/${nome}.jpg`, dati);
  return sharp(dati).removeAlpha().raw().toBuffer();
};
const diversi = (a, b) => a.reduce((s, x, i) => s + Math.abs(x - b[i]), 0) / a.length;

/** Dove si è, con che cosa appeso e a che punto della missione: deve restare identico. */
const stato = (pagina) => pagina.evaluate(() => {
  const { gioco } = window.__sim;
  const v = gioco.sessione?.volo;
  const p = gioco.incarico?.partita;
  return JSON.stringify({ passi: gioco.ciclo.passi, posizione: v?.adesso.posizione.toArray(), carburante: v?.carburante, carico: gioco.sessione?.operazioni.nomeAppeso, passo: p?.indice, tempo: p?.misure.tempo, ora: gioco.oraGiorno, meteo: gioco.meteo.quale });
});

async function giro(webgpu) {
  const motore = webgpu ? 'webgpu' : 'webgl';
  const b = await apri({ webgpu, schermo: { width: 590, height: 410 } });
  const esiti = [];
  const dico = (ok, testo) => esiti.push(`${ok ? 'ok ' : 'NO '} ${motore}: ${testo}`);
  const scene = [
    ['vetrina', '', ''],
    ['missione col carico', '', "await s.missione('porto'); s.gioco.congelato = false; s.gioco.sessione.operazioni.appendi(s.gioco.incarico.missione.passi.find((p) => p.cosa)?.cosa ?? 'container', 15); s.vivi(3, { disegna: false })"],
    ['nella nuvola di sabbia', '', "s.finisci(); await s.vola('ch47', { x: 3360, z: 3120, altezza: 5, prua: 285, mappa: true }); s.comandi({ hovering: true }); s.vivi(5, { disegna: false })"],
  ];
  try {
    await b.vai('hud=1');
    // in WebGL ogni ripresa qui dura il triplo: basta la scena più ricca
    for (const [nome, , prepara] of webgpu ? scene : [scene[1]]) {
      await b.pagina.evaluate(async (codice) => {
        const s = window.__sim;
        s.gioco.risoluzioneAutomatica = false;
        s.gioco.motore.risoluzione(1);
        await new Function('s', `return (async () => { ${codice} })()`)(s);
        // le ombre lontane si rifanno a turno: due giri e sono tutte a posto
        for (let i = 0; i < 3; i++) s.disegna();
      }, prepara);
      const file = `guasto_${motore}_${nome.replaceAll(' ', '_')}`;
      const prima = [await scatta(b, `${file}_prima`), await stato(b.pagina)];
      await rompi(b.pagina);
      const perso = await b.pagina.evaluate(() => window.__sim.gioco.motore.perso && !!document.querySelector('.ripresa'));
      const da = performance.now();
      await ripreso(b.pagina);
      if (await b.pagina.$('.guasto')) throw new Error(`${nome}: ${await b.pagina.$eval('.guasto', (x) => x.textContent)}`);
      const secondi = (performance.now() - da) / 1000;
      const dopoStato = await stato(b.pagina);
      await b.pagina.evaluate(() => { for (let i = 0; i < 3; i++) window.__sim.disegna(); });
      const d = diversi(prima[0], await scatta(b, `${file}_dopo`));
      const pari = prima[1] === dopoStato;
      dico(perso && pari && d < 1.5, `${nome}: ripresa da sola in ${secondi.toFixed(0)} s (nel cloud), volo e missione ${pari ? 'identici' : `CAMBIATI\n${prima[1]}\n${dopoStato}`}, differenza media dell'immagine ${d.toFixed(2)} su 255`);
      // e il tempo va avanti
      const avanti = await b.pagina.evaluate(() => { const s = window.__sim; const p = s.gioco.ciclo.passi; s.vivi(1); return s.gioco.ciclo.passi - p; });
      if (avanti < 100) dico(false, `${nome}: dopo la ripresa il tempo non va avanti (${avanti} passi)`);
    }
    // se succede di continuo si smette di provare e lo si dice
    // nel cloud ogni ripresa dura anche un minuto: con i quattro minuti veri le prime interruzioni sarebbero già dimenticate
    await b.pagina.evaluate(() => (window.__sim.config.guasto.entro = 3600));
    for (let i = 0; webgpu && i < 2; i++) {
      await rompi(b.pagina);
      await ripreso(b.pagina);
    }
    const spiegato = await b.pagina.$eval('.guasto', (x) => x.textContent).catch(() => '');
    if (webgpu) dico(spiegato.includes('Riprova'), `alla quinta interruzione in pochi minuti lo dice: ${spiegato.slice(0, 60)}…`);
    // gli unici errori ammessi sono quelli scritti dall'interruzione stessa
    const altri = b.errori.filter((e) => !/context.?lost|destroyed|device|mapAsync/i.test(e));
    dico(altri.length === 0, `errori estranei: ${altri.length ? altri.slice(0, 4).join(' | ') : 'nessuno'}`);
  } catch (e) {
    dico(false, `${e.message}\n${b.errori.slice(0, 6).join('\n')}`);
  } finally {
    await b.chiudi();
  }
  return esiti;
}

const solo = process.argv[3];
const esiti = (await Promise.all([true, false].filter((g) => !solo || g === (solo === 'webgpu')).map(giro))).flat();
console.log(esiti.join('\n'));
if (esiti.some((e) => e.startsWith('NO'))) process.exitCode = 1;
