// Cerca i singoli fotogrammi più pesanti degli altri: sull'iPad la media è a 60, ma un fotogramma con troppo lavoro in più arriva in ritardo e si sente come uno scatto.
// Nel cloud i tempi sono falsi. Il lavoro no: si contano triangoli, disegni e dati mandati alla scheda video in ogni passata, e quanto dura il JavaScript di ogni parte rispetto al suo solito.
// Uso: npm run build && node tools/scatti.mjs [nome di una scena...]   (circa un minuto)
import { apri } from './browser.mjs';

const FOTOGRAMMI = 120;
const SCENE = {
  basso: ['pos=700,1500&alt=14&hdg=300', "s.comandi({ avanti: 0.55 })"],
  corda: ['heli=ch47&carico=camion&corda=15&pos=900,1700&alt=30&hdg=300', "s.comandi({ avanti: 0.35 })"],
  sabbia: ['heli=ch47&pos=3360,3120&alt=5&hdg=285', "s.comandi({ hovering: true })"],
  paese: ['pos=-250,1400&alt=35&hdg=330', "s.comandi({ avanti: 0.5 }); s.gioco.scorre = 6"],
  due: ['pos=1105,1930&alt=9&hdg=20', "s.corda({ cala: 8 }); s.comandi({ hovering: true })"],
};
const scelte = process.argv.slice(2).filter((n) => n in SCENE);

async function scena(nome) {
  const [parametri, prepara] = SCENE[nome];
  const b = await apri({ schermo: { width: 590, height: 410 } });
  try {
    await b.pagina.addInitScript(() => {
      const w = (window.__lavoro = { passate: {}, mega: 0, ora: '' });
      const spia = (chi, n, prima) => { const f = chi.prototype[n]; chi.prototype[n] = function (...a) { prima.apply(this, a); return f.apply(this, a); }; };
      const inizia = GPUCommandEncoder.prototype.beginRenderPass;
      GPUCommandEncoder.prototype.beginRenderPass = function (d) {
        const p = inizia.call(this, d);
        const v = d.depthStencilAttachment?.view ?? d.colorAttachments[0]?.view;
        p.__nome = `${w.ora || d.label || 'passata'}${v?.__lato ? ` ${v.__lato}` : ''}`;
        return p;
      };
      const vista = GPUTexture.prototype.createView;
      GPUTexture.prototype.createView = function (...a) { const v = vista.apply(this, a); v.__lato = `${this.width}x${this.height}`; return v; };
      const conta = function (quanti, copie = 1) { const x = (w.passate[this.__nome] ??= [0, 0]); x[0] += (quanti / 3) * copie; x[1]++; };
      spia(GPURenderPassEncoder, 'drawIndexed', conta);
      spia(GPURenderPassEncoder, 'draw', conta);
      spia(GPUQueue, 'writeBuffer', (_b, _o, dati, _i, n) => (w.mega += (n === undefined ? dati.byteLength : n * (dati.BYTES_PER_ELEMENT ?? 1)) / 1e6));
      spia(GPUQueue, 'writeTexture', (dove, dati) => (w.mega += (dati.byteLength / Math.max(1, dove.texture.depthOrArrayLayers)) / 1e6));
    });
    await b.vai(parametri);
    await b.pagina.waitForFunction(() => window.__sim.stato().volo, null, { timeout: 60_000 });
    const righe = await b.pagina.evaluate(async ([codice, n]) => {
      const s = window.__sim;
      const g = s.gioco;
      await g.arruolata;
      s.imposta({ risoluzione: 0.35 });
      g.risoluzioneAutomatica = false;
      const tempi = {};
      const misura = (chi, metodo, nome) => {
        if (!chi?.[metodo]) return;
        const f = chi[metodo];
        chi[metodo] = function (...a) { const t = performance.now(); try { return f.apply(this, a); } finally { tempi[nome] = (tempi[nome] ?? 0) + performance.now() - t; } };
      };
      for (const k of ['terreno', 'mare', 'effetti', 'campo', 'costruzioni', 'vegetazione', 'erba', 'cielo', 'monti', 'pioggia', 'ombre', 'cortile', 'segnale']) misura(g[k], 'aggiorna', k);
      misura(g.vegetazione, 'solide', 'alberi solidi');
      misura(g.sessione, 'anima', 'anima');
      misura(g.ciclo, 'avanza', 'fisica');
      misura(g.riquadro, 'disegna', 'riquadro');
      misura(g.motore.renderer, 'render', 'disegno');
      misura(g, 'dopoIlDisegno', 'interfaccia');
      misura(g, 'ascolta', 'suoni');
      misura(g, 'avanza', 'TUTTO');
      await new Function('s', `return (async () => { ${codice} })()`)(s);
      const w = window.__lavoro;
      const uno = async () => { g.avanza(1000 / 60); await new Promise((q) => setTimeout(q, 0)); };
      for (let i = 0; i < 40; i++) await uno();
      const righe = [];
      for (let i = 0; i < n; i++) {
        w.passate = {};
        w.mega = 0;
        for (const k in tempi) delete tempi[k];
        await uno();
        righe.push({ passate: structuredClone(w.passate), mega: w.mega, tempi: { ...tempi } });
      }
      return righe;
    }, [prepara, FOTOGRAMMI]);
    const stat = (v) => { const o = [...v].sort((a, c) => a - c); return { solito: o[Math.floor(o.length / 2)], massimo: o.at(-1), alto: o[Math.floor(o.length * 0.95)] }; };
    const tri = righe.map((r) => Object.values(r.passate).reduce((s, [t]) => s + t, 0) / 1000);
    const dis = righe.map((r) => Object.values(r.passate).reduce((s, [, d]) => s + d, 0));
    const t = stat(tri);
    console.log(`\n== ${nome}: triangoli per fotogramma solito ${t.solito.toFixed(0)}k, massimo ${t.massimo.toFixed(0)}k (${(t.massimo / t.solito).toFixed(2)} volte); disegni ${stat(dis).solito}, massimo ${stat(dis).massimo}; dati ${stat(righe.map((r) => r.mega)).solito.toFixed(2)} MB, massimo ${stat(righe.map((r) => r.mega)).massimo.toFixed(2)}`);
    const nomi = [...new Set(righe.flatMap((r) => Object.keys(r.passate)))];
    for (const n of nomi) {
      const v = righe.map((r) => (r.passate[n]?.[0] ?? 0) / 1000);
      const quante = v.filter((x) => x > 0).length;
      if (Math.max(...v) > 5) console.log(`   passata ${n}: ${quante} volte su ${FOTOGRAMMI}, ${(v.reduce((a, c) => a + c, 0) / quante).toFixed(0)}k triangoli`);
    }
    const parti = [...new Set(righe.flatMap((r) => Object.keys(r.tempi)))].map((n) => [n, stat(righe.map((r) => r.tempi[n] ?? 0))]).sort((a, c) => c[1].massimo - c[1].solito - (a[1].massimo - a[1].solito));
    for (const [n, x] of parti.slice(0, 12)) console.log(`   ms ${n}: solito ${x.solito.toFixed(2)}, 5% peggiori ${x.alto.toFixed(2)}, massimo ${x.massimo.toFixed(2)}`);
    // i fotogrammi con più triangoli, e perché
    const top = [...tri.keys()].sort((a, c) => tri[c] - tri[a]).slice(0, 2);
    for (const i of top) console.log(`   fotogramma ${i}: ${tri[i].toFixed(0)}k = ${Object.entries(righe[i].passate).filter(([, [x]]) => x > 3000).map(([n, [x]]) => `${n} ${(x / 1000).toFixed(0)}k`).join(' + ')}`);
    if (b.errori.length) throw new Error(b.errori.join('\n'));
  } finally {
    await b.chiudi();
  }
}

const fila = scelte.length ? scelte : Object.keys(SCENE);
await Promise.all([0, 1].map(async () => { for (let n = fila.shift(); n; n = fila.shift()) await scena(n); }));
