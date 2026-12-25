/**
 * Registra ogni suono del gioco fuori dal tempo reale e lo misura, perché nel cloud nessuno può ascoltarlo.
 *   node tools/suoni.mjs cartella [parole…] [--wav] [--immagini]
 * Per ogni scena di `test/suoni/scene.ts`: volume, picco, quanto resta sull'iPad, bande di frequenza, ritmo delle pale, scatti.
 *   node tools/suoni.mjs cartella --volo [seahawk|ch47]   (prima npm run build)
 * Gioca un volo vero, dall'accensione allo spegnimento, prende ciò che il gioco manda ai suoni e lo registra: volume e scatti secondo per secondo.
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
const [{ SCENE, registra, riproduci, FS }, A] = [await uno('scene'), await uno('analisi')];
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

/** Un volo intero con i passaggi che possono far scattare il suono: cambi di telecamera, porte, corda, pausa. */
async function volo(id) {
  const { apri } = await import('./browser.mjs');
  const b = await apri({ webgpu: false });
  const p = b.pagina;
  try {
    await p.addInitScript(() => {
      window.__mandati = [];
      window.__quadro = 0;
      const vero = MessagePort.prototype.postMessage;
      MessagePort.prototype.postMessage = function (m, ...a) {
        if (m instanceof Float32Array) window.__mandati.push([window.__quadro++, [...m]]);
        else if (m && ['suona', 'volumi', 'strati'].some((k) => k in m)) window.__mandati.push([window.__quadro, m]);
        return vero.call(this, m, ...a);
      };
    });
    await b.vai(`heli=${id}`);
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.5 }));
    await p.getByRole('button', { name: 'Volo libero', exact: true }).tap();
    await p.getByRole('button', { name: /^Vola col/ }).first().tap();
    await p.waitForFunction(() => window.__sim.stato().volo && !document.body.classList.contains('in-partenza') && window.__sim.audio().pronto, null, { timeout: 60_000 });
    await p.evaluate(() => { window.__mandati.length = 0; window.__quadro = 0; });
    const capitoli = [];
    const fai = async (nome, secondi, prima) => {
      capitoli.push([nome, await p.evaluate(() => window.__quadro / 60)]);
      await p.evaluate(async ([codice, s]) => { await new Function('s', `return (async () => { ${codice} })()`)(window.__sim); window.__sim.vivi(s, { fps: 60, disegna: false }); }, [prima ?? '', secondi]);
    };
    const c = (su, gira, avanti, destra) => `s.comandi({ su: ${su}, gira: ${gira}, avanti: ${avanti}, destra: ${destra} });`;
    await fai('accensione', 8);
    await fai('decollo', 6, c(1, 0, 0, 0));
    await fai('corsa', 10, c(0.2, 0, 1, 0));
    await fai('virata', 6, c(0, 0, 0.7, 1));
    await fai('abitacolo', 4, `s.inquadra('abitacolo');${c(0, 0, 0.5, 0)}`);
    await fai('portellone aperto', 6, `s.gioco.sessione.elicottero.impianti.portellone.meta = 1;`);
    await fai('cinematica', 5, `s.inquadra('cinematica');`);
    await fai('hovering', 5, `s.inquadra('esterna');${c(0, 0, 0, 0)}`);
    // la cassa si appende da fermi: agganciata in corsa farebbe un volo impossibile
    await fai('gancio e cassa', 6, `await s.vola('${id}', { x: 0, z: 0, altezza: 45 }); s.corda({ appendi: 'cassa', cala: 20 }); s.corda({ muovi: -1 });`);
    await fai('sgancio', 4, `s.corda({ muovi: 0 }); s.corda({ sgancia: true });`);
    await fai('a terra', 5, `await s.gioco.vola('${id}'); s.gioco.sessione.volo.motore.pronto();`);
    await fai('spegnimento', 14, `s.gioco.sessione.volo.motore.spegni();`);
    return { capitoli, mandati: await p.evaluate(() => window.__mandati), errori: b.errori };
  } finally {
    await b.chiudi();
  }
}

if (opzioni.includes('--volo')) {
  const id = parole[0] ?? 'seahawk';
  const { capitoli, mandati, errori } = await volo(id);
  const r = riproduci(mandati);
  const mono = r.sinistra.map((v, i) => (v + r.destra[i]) / 2);
  const fine = mono.length / FS;
  console.table(Object.fromEntries(capitoli.map(([nome, da], i) => {
    const pezzo = (x) => x.subarray(Math.floor(da * FS), Math.floor((capitoli[i + 1]?.[1] ?? fine) * FS));
    const m = pezzo(mono);
    return [nome, { da: da.toFixed(1), volume: A.volume([pezzo(r.sinistra), pezzo(r.destra)], FS).toFixed(1), iPad: A.volume([A.daIPad(pezzo(r.sinistra), FS), A.daIPad(pezzo(r.destra), FS)], FS).toFixed(1), picco: A.picco(m).toFixed(2), colpi: A.ritmo(m, FS).colpi.toFixed(1), scatti: A.scatti(m), suoni: mandati.filter(([q, x]) => x.suona && q / 60 >= da && q / 60 < (capitoli[i + 1]?.[1] ?? fine)).map(([, x]) => x.suona).join(' ') }];
  })));
  console.log(`limitatore ${r.frena.toFixed(2)}, errori: ${errori.join(' | ') || 'nessuno'}`);
  if (opzioni.includes('--wav')) writeFileSync(join(cartella, `volo-${id}.wav`), wav(r));
  await immagine(mono, join(cartella, `volo-${id}.png`), 1400, 360);
  process.exit();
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
