// Prova l'interfaccia con tocchi simulati su uno schermo da iPad e salva gli screenshot.
// Uso: npm run build && node tools/interfaccia.mjs [cartella]
import { mkdirSync } from 'node:fs';
import { apri, IPAD } from './browser.mjs';

const cartella = process.argv[2] ?? 'foto';
mkdirSync(cartella, { recursive: true });
const b = await apri({ webgpu: false });
const p = b.pagina;
const esiti = [];
const verifica = (nome, ok, extra = '') => { esiti.push(ok); console.log(ok ? 'ok ' : 'NO ', nome, extra); };
const foto = (n) => p.screenshot({ path: `${cartella}/ui_${n}.jpg`, quality: 88 });
const tocca = (nome) => p.getByRole('button', { name: nome, exact: true }).tap();
/** Ferma il tempo dopo aver lasciato finire lo spostamento della telecamera, poi disegna. */
const assesta = () => p.evaluate(() => { const s = window.__sim; s.avanza(240); s.disegna(); });
const distanza = () => p.evaluate(() => { const [x, y, z] = window.__sim.stato().camera; return Math.hypot(x - -11, y - 1.9, z); });

try {
  await b.vai('');
  await p.evaluate(() => window.__sim.imposta({ risoluzione: 1 }));
  await assesta();
  await foto('inizio');

  const misure = await p.$$eval('.barra .tasto', (t) => t.map((x) => { const r = x.getBoundingClientRect(); return { nome: x.textContent, l: r.width, a: r.height, dx: r.right, giu: r.bottom, x: r.left }; }));
  verifica('tasti di almeno 56 punti', misure.every((m) => m.l >= 56 && m.a >= 56), JSON.stringify(misure.map((m) => [m.nome, Math.round(m.l), Math.round(m.a)])));
  verifica('tasti dentro lo schermo', misure.every((m) => m.x >= 0 && m.dx <= IPAD.width && m.giu <= IPAD.height));

  await tocca('Seahawk');
  await assesta();
  verifica('tocco su Seahawk', (await p.evaluate(() => window.__sim.stato().vista)) === 'seahawk');
  await foto('seahawk');

  // un dito gira attorno, due dita avvicinano
  const cdp = await p.context().newCDPSession(p);
  const dito = (tipo, punti) => cdp.send('Input.dispatchTouchEvent', { type: tipo, touchPoints: punti.map(([x, y], id) => ({ x, y, id })) });
  const prima = await p.evaluate(() => window.__sim.stato().camera);
  await dito('touchStart', [[600, 380]]);
  for (let i = 1; i <= 8; i++) await dito('touchMove', [[600 + i * 25, 380]]);
  await dito('touchEnd', []);
  await assesta();
  const dopo = await p.evaluate(() => window.__sim.stato().camera);
  verifica('un dito gira attorno all\'elicottero', Math.hypot(dopo[0] - prima[0], dopo[2] - prima[2]) > 5);
  const d0 = await distanza();
  await dito('touchStart', [[540, 400], [640, 400]]);
  for (let i = 1; i <= 8; i++) await dito('touchMove', [[540 - i * 25, 400], [640 + i * 25, 400]]);
  await dito('touchEnd', []);
  await assesta();
  const d1 = await distanza();
  verifica('due dita avvicinano', d1 < d0 * 0.8, `${d0.toFixed(1)} m -> ${d1.toFixed(1)} m`);
  verifica('la pagina non si ingrandisce', (await p.evaluate(() => visualViewport.scale)) === 1);

  await tocca('Parti mobili');
  await tocca('Chinook');
  await assesta();
  await foto('parti_chinook');
  await tocca('Seahawk');
  await assesta();
  await foto('parti_seahawk');
  const pale = await p.$$eval('.parte', (t) => t.length);
  verifica('elenco delle parti presente', pale === 9, `${pale} voci`);
  const angolo = () => p.evaluate(() => { let q; window.__sim.gioco.elicotteri.get('seahawk').radice.traverse((o) => { if (o.name === 'stabilizzatore') q = o.quaternion.x; }); return q; });
  await tocca('Stabilizzatore');
  await p.evaluate(() => { window.__sim.avanza(290); window.__sim.disegna(); });
  verifica('toccando una parte, quella si muove', Math.abs(await angolo()) > 0.02);
  await p.evaluate(() => { window.__sim.avanza(500); window.__sim.disegna(); });
  verifica('poi torna a riposo', Math.abs(await angolo()) < 1e-6);

  for (const nome of ['Portellone destro', 'Piatto oscillante', 'Rotore di coda']) { await tocca(nome); await p.evaluate(() => { window.__sim.avanza(290); window.__sim.disegna(); }); await foto(`parte_${nome.replaceAll(' ', '_')}`); }
  await tocca('Chinook');
  for (const nome of ['Cloche e collettivo', 'Rampa', 'Vetri']) { await tocca(nome); await p.evaluate(() => { window.__sim.avanza(290); window.__sim.disegna(); }); await foto(`parte_${nome.replaceAll(' ', '_')}`); }

  // la prova automatica cambia vista senza passare dai tasti: il menu deve seguirla
  const menu = await p.evaluate(() => {
    window.__sim.gioco.guarda('entrambi', true);
    window.__sim.gioco.mostraParti(false);
    return { premuti: [...document.querySelectorAll('.barra [aria-pressed=true]')].map((x) => x.textContent), scheda: !document.querySelector('.scheda').hidden };
  });
  verifica('il menu segue la vista', menu.premuti.join() === 'Entrambi' && !menu.scheda, JSON.stringify(menu));

  await tocca('Crediti');
  await foto('crediti');
  verifica('crediti con autore e licenza', (await p.locator('.crediti').innerText()).includes('Muhamad Mirza Arrafi') && (await p.locator('.crediti').innerText()).includes('CC BY 4.0'));
  await tocca('Chiudi');

  await p.evaluate(() => window.__sim.pausa(false));
  await tocca('Diagnosi');
  await p.waitForFunction(() => /casse in/.test(document.querySelector('.diagnosi')?.textContent ?? ''), null, { timeout: 30_000 });
  const zona = await p.locator('.dita').boundingBox();
  const punti = Array.from({ length: 5 }, (_, i) => [zona.x + 40 + i * 70, zona.y + 40]);
  await dito('touchStart', punti);
  verifica('sente 5 dita insieme', (await p.locator('.dita').innerText()).includes('massimo 5'), await p.locator('.dita').innerText());
  await dito('touchEnd', []);
  await p.waitForTimeout(1200);
  await foto('diagnosi');
  const alta = await p.$eval('.diagnosi', (x) => [x.scrollHeight, x.clientHeight]);
  verifica('diagnosi tutta in una schermata', alta[0] <= alta[1] + 1, alta.join(' / '));
  await tocca('Chiudi');

  await p.setViewportSize({ width: 820, height: 1180 });
  verifica('in verticale invita a ruotare', await p.locator('.ruota').isVisible());
  await foto('verticale');
  verifica('nessun errore in console', b.errori.length === 0, b.errori.join(' | '));
} finally {
  await b.chiudi();
}
if (esiti.includes(false)) process.exit(1);
