// Controlla che in volo il gioco non ricostruisca nulla a ogni fotogramma: programmi della scheda video, texture, memoria.
// Nel cloud questi lavori costano poco e gli fps sono falsi; sull'iPad ogni programma rifatto costa parecchi millisecondi. Per questo si contano, non si cronometrano.
// Uso: npm run build && node tools/fluido.mjs
import { apri } from './browser.mjs';

/** Quanto è ammesso, in media, per fotogramma. */
const LIMITI = { programmi: 0, texture: 0, megabyte: 2 };
const FOTOGRAMMI = 12;

async function volo(parametri, scene, { rifai = false, tempi = false } = {}) {
  const b = await apri({ schermo: { width: 590, height: 410 } });
  try {
    await b.pagina.addInitScript(() => {
      const c = (window.__conta = { programmi: 0, texture: 0, megabyte: 0 });
      const spia = (chi, nome, quanto) => {
        const f = chi.prototype[nome];
        chi.prototype[nome] = function (...a) { quanto(...a); return f.apply(this, a); };
      };
      for (const n of ['createRenderPipeline', 'createRenderPipelineAsync', 'createComputePipeline', 'createShaderModule']) spia(GPUDevice, n, () => c.programmi++);
      spia(GPUDevice, 'createTexture', () => c.texture++);
      spia(GPUQueue, 'writeBuffer', (_b, _o, dati, _i, n) => (c.megabyte += (n === undefined ? dati.byteLength : n * (dati.BYTES_PER_ELEMENT ?? 1)) / 1e6));
    });
    await b.vai(parametri);
    await b.pagina.waitForFunction(() => window.__sim.stato().volo, null, { timeout: 60_000 });
    for (const [nome, prepara] of scene) {
      const r = await b.pagina.evaluate(async ([codice, n]) => {
        const s = window.__sim;
        await s.gioco.arruolata;
        s.imposta({ risoluzione: 0.5 });
        await new Function('s', `return (async () => { ${codice} })()`)(s);
        const uno = async () => { s.gioco.avanza(1000 / 60); await new Promise((q) => setTimeout(q, 0)); };
        // la prima volta che qualcosa compare è giusto prepararlo: si conta quando la scena è ferma da un po'
        for (let i = 0; i < 50; i++) await uno();
        for (const k in window.__conta) window.__conta[k] = 0;
        for (let i = 0; i < n; i++) await uno();
        const c = s.gioco.sessione.operazioni.corda;
        return { conta: Object.fromEntries(Object.entries(window.__conta).map(([k, v]) => [k, v / n])), corda: c.lunghezza, riquadro: !!s.gioco.riquadro.zona, carico: c.carico?.nome ?? '', obiettivo: s.gioco.motore.scena.getObjectByName('segnale').visible, disegni: s.stato().disegni };
      }, [prepara, FOTOGRAMMI]);
      const ok = Object.entries(LIMITI).every(([k, v]) => r.conta[k] <= v);
      if (!ok) process.exitCode = 1;
      const { programmi, texture, megabyte } = r.conta;
      console.log(`${ok ? 'ok ' : 'NO '} ${nome}: per fotogramma ${programmi.toFixed(1)} programmi, ${texture.toFixed(1)} texture, ${megabyte.toFixed(2)} MB (corda ${r.corda.toFixed(1)} m, riquadro ${r.riquadro ? 'acceso' : 'spento'}${r.carico && `, ${r.carico}`}${r.obiettivo ? ', segnale dell’obiettivo' : ''})`);
    }
    if (rifai) {
      const r = await b.pagina.evaluate(async () => {
        const g = window.__sim.gioco;
        const peso = () => g.motore.renderer.info.memory.texturesSize / 1048576;
        const uno = async () => { g.avanza(1000 / 60); await new Promise((q) => setTimeout(q, 0)); };
        const rifatti = async (cambia) => {
          await uno();
          window.__conta.programmi = 0;
          const prima = peso();
          cambia();
          for (let i = 0; i < 2; i++) await uno();
          return { programmi: window.__conta.programmi, cresce: peso() - prima };
        };
        return {
          ora: await rifatti(() => g.ora(16)),
          // senza foschia ogni programma va davvero rifatto: non deve restare in memoria una seconda copia delle immagini
          tutto: await rifatti(() => (g.motore.scena.fogNode = null)),
        };
      });
      for (const [ok, testo] of [
        [r.ora.programmi === 0, `cambiando l'ora non si rifà nessun programma (${r.ora.programmi})`],
        [r.tutto.programmi > 0 && r.tutto.cresce < 1, `rifacendo ${r.tutto.programmi} programmi le immagini non si moltiplicano (${r.tutto.cresce.toFixed(0)} MB in più)`],
      ]) {
        if (!ok) process.exitCode = 1;
        console.log(`${ok ? 'ok ' : 'NO '} ${testo}`);
      }
    }
    if (tempi) {
      const r = await b.pagina.evaluate(async () => {
        const s = window.__sim;
        const c = window.__conta;
        let piove = false;
        const giro = async () => {
          const conti = {};
          for (const meteo of ['nuvoloso', 'pioggia', 'vento', 'nebbia', 'sabbia', 'sereno']) {
            Object.assign(c, { programmi: 0, texture: 0 });
            s.imposta({ meteo });
            for (let i = 0; i < 3; i++) { s.gioco.avanza(1000 / 60); await new Promise((q) => setTimeout(q, 0)); }
            conti[meteo] = [c.programmi, c.texture];
            if (meteo === 'pioggia') piove = s.gioco.motore.scena.getObjectByName('pioggia').visible;
          }
          return conti;
        };
        return { primo: await giro(), dopo: await giro(), piove, polvere: s.gioco.effetti.polvere.totale };
      });
      const scrivi = (g) => Object.entries(g).map(([k, [p, t]]) => `${k} ${p}/${t}`).join(', ');
      const ok = r.polvere > 1 && r.piove && Object.values(r.dopo).flat().every((n) => n === 0);
      if (!ok) process.exitCode = 1;
      console.log(`${ok ? 'ok ' : 'NO '} cambiando il tempo non si rifà nulla (programmi/immagini: ${scrivi(r.dopo)}; la prima volta: ${scrivi(r.primo)}; polvere ${r.polvere.toFixed(0)}, pioggia ${r.piove ? 'visibile' : 'ASSENTE'})`);
    }
    if (b.errori.length) throw new Error(b.errori.join('\n'));
  } finally {
    await b.chiudi();
  }
}

await Promise.all([
  volo('pos=1163,1915&alt=10&hdg=20', [
    ['Seahawk, corda a bordo', ''],
    ['Seahawk, corda calata', 's.corda({ cala: 8 })'],
    ['Seahawk, corda calata, riquadro spento', 's.gioco.impostazioni.riquadro = false'],
    ['Seahawk, vista dal gancio', "s.gioco.sessione.telecamere.tipo = 'gancio'"],
    ['Seahawk in alto sul bordo della mappa, col riquadro', "s.gioco.sessione.telecamere.tipo = 'esterna'; s.gioco.impostazioni.riquadro = true; s.gioco.sessione.volo.corpo.setTranslation({ x: 5040, y: s.gioco.rilievo.altezza(5040, -4480) + 110, z: -4480 }, true); s.gioco.avanza(50); s.corda({ cala: 8 })"],
    ['Missione, col segnale e le persone in mare', "await s.missione('uomo-in-mare'); s.gioco.congelato = false; s.gioco.sessione.volo.corpo.setTranslation({ x: -690, y: 25, z: 2262 }, true)"],
    ['Missione al porto, con la gente sul piazzale', "await s.missione('porto'); s.gioco.congelato = false; s.gioco.sessione.volo.corpo.setTranslation({ x: -520, y: 34, z: 730 }, true)"],
    ['Missione col Seahawk da riportare a casa', "await s.missione('fratello'); s.gioco.congelato = false; s.gioco.sessione.operazioni.appendi('seahawk', 10)"],
  ]),
  volo('heli=ch47&carico=camion&corda=15', [['Chinook con il camion', '']], { rifai: true }),
  volo('heli=ch47&pos=3360,3120&alt=5&hdg=285', [['Chinook nella nuvola di sabbia', 's.comandi({ hovering: true })']], { tempi: true }),
]);
