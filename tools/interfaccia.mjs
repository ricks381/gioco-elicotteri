// Prova l'interfaccia con tocchi simulati su uno schermo da iPad e salva gli screenshot.
// Uso: npm run build && node tools/interfaccia.mjs [cartella] [menu | missioni | scritte | salvataggio | volo | scelte | impianti | rampa | corda | soccorso | mappa | tempo | suoni | ascolto]
import { mkdirSync } from 'node:fs';
import { apri, IPAD } from './browser.mjs';

const cartella = process.argv[2] ?? 'foto';
mkdirSync(cartella, { recursive: true });
const solo = process.argv.slice(3);
const esiti = [];

/** Browser con gli attrezzi comuni alle due prove. */
async function banco(titolo) {
  const b = await apri({ webgpu: false });
  const p = b.pagina;
  const tocca = (nome) => p.getByRole('button', { name: nome, exact: true }).tap();
  const inizio = performance.now();
  const cdp = await p.context().newCDPSession(p);
  return {
    b, p,
    verifica: (nome, ok, extra = '') => { esiti.push(ok); console.log(ok ? 'ok ' : 'NO ', `${titolo} ${((performance.now() - inizio) / 1000).toFixed(0)} s: ${nome}`, extra); },
    foto: (n) => p.evaluate(() => window.__sim.disegna()).then(() => p.screenshot({ path: `${cartella}/ui_${n}.jpg`, type: 'jpeg', quality: 88 })),
    tocca,
    /** Dal menu al volo libero con l'elicottero scelto. */
    vola: async (nome) => { await tocca('Volo libero'); await tocca(nome); await tocca(`Vola col ${nome}`); },
    /** Misure dei pulsanti che si vedono: quelli troppo piccoli o fuori dallo schermo. */
    storti: (dove) => p.$$eval(dove, (t, [l, a]) => t.filter((x) => x.checkVisibility({ visibilityProperty: true })).map((x) => { const r = x.getBoundingClientRect(); return { nome: x.textContent || x.ariaLabel, r: [r.width, r.height, r.left, r.top, r.right, r.bottom].map(Math.round) }; }).filter(({ r }) => r[0] < 56 || r[1] < 56 || r[2] < 0 || r[3] < 0 || r[4] > l || r[5] > a), [IPAD.width, IPAD.height]),
    /** Ogni punto è [x, y] oppure [x, y, dito]. */
    dito: (tipo, punti) => cdp.send('Input.dispatchTouchEvent', { type: tipo, touchPoints: punti.map(([x, y, id], i) => ({ x, y, id: id ?? i })) }),
  };
}

async function provaMenu() {
  const { b, p, verifica, foto, tocca, dito, storti } = await banco('menu');
  /** Ferma il tempo dopo aver lasciato finire lo spostamento della telecamera, poi disegna. */
  const assesta = () => p.evaluate(() => { const s = window.__sim; s.avanza(240); s.prepara(); });
  const distanza = () => p.evaluate(() => { const [x, y, z] = window.__sim.stato().camera; return Math.hypot(x - -11, y - 1.9, z); });
  try {
    await b.vai('');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 1 }));
    await assesta();
    await foto('inizio');

    const voci = await p.$$eval('.principali .tasto', (t) => t.map((x) => x.firstChild.textContent));
    verifica('le sei voci del menu', voci.join() === 'Volo libero,Missioni,Addestramento,Impostazioni,Comandi,Altro', voci.join());
    let male = await storti('.interfaccia .tasto');
    verifica('tasti di almeno 56 punti, dentro lo schermo', !male.length, JSON.stringify(male));

    await tocca('Seahawk');
    await assesta();
    verifica('tocco su Seahawk', (await p.evaluate(() => window.__sim.stato().vista)) === 'seahawk');
    await foto('seahawk');

    // un dito gira attorno, due dita avvicinano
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

    await tocca('Altro');
    male = await storti('.altre .tasto');
    verifica('anche quelli di Altro', !male.length, JSON.stringify(male));
    await tocca('Parti mobili');
    await tocca('Chinook');
    await assesta();
    await foto('parti_chinook');
    await tocca('Seahawk');
    await assesta();
    await foto('parti_seahawk');
    const pale = await p.$$eval('.parte', (t) => t.length);
    verifica('elenco delle parti presente', pale === 15, `${pale} voci`);
    const angolo = () => p.evaluate(() => { let q; window.__sim.gioco.elicotteri.get('seahawk').radice.traverse((o) => { if (o.name === 'stabilizzatore') q = o.quaternion.x; }); return q; });
    await tocca('Stabilizzatore');
    await p.evaluate(() => { window.__sim.avanza(290); window.__sim.prepara(); });
    verifica('toccando una parte, quella si muove', Math.abs(await angolo()) > 0.02);
    await p.evaluate(() => { window.__sim.avanza(500); window.__sim.prepara(); });
    verifica('poi torna a riposo', Math.abs(await angolo()) < 1e-6);

    for (const nome of ['Portellone destro', 'Piatto oscillante', 'Rotore di coda']) { await tocca(nome); await p.evaluate(() => { window.__sim.avanza(290); }); await foto(`parte_${nome.replaceAll(' ', '_')}`); }
    await tocca('Chinook');
    for (const nome of ['Cloche, collettivi e pedali', 'Rampa', 'Piatti oscillanti']) { await tocca(nome); await p.evaluate(() => { window.__sim.avanza(290); }); await foto(`parte_${nome.replaceAll(' ', '_')}`); }

    // la prova automatica cambia vista senza passare dai tasti: il menu deve seguirla
    const menu = await p.evaluate(() => {
      window.__sim.gioco.guarda('entrambi', true);
      window.__sim.gioco.mostraParti(false);
      return { premuti: [...document.querySelectorAll('.barra [aria-pressed=true]')].map((x) => x.textContent), scheda: !document.querySelector('.parti').hidden };
    });
    verifica('il menu segue la vista', menu.premuti.join() === 'Entrambi' && !menu.scheda, JSON.stringify(menu));

    await tocca('Crediti');
    await foto('crediti');
    verifica('crediti con autore e licenza', (await p.locator('.crediti').innerText()).includes('Muhamad Mirza Arrafi') && (await p.locator('.crediti').innerText()).includes('CC BY 4.0'));
    await tocca('Chiudi');

    // a tempo fermo: senza scheda video un fotogramma dura secondi, e i tocchi farebbero la fila
    await p.evaluate(() => window.__sim.vivi(0.5));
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
}

/** Elenchi, introduzione, obiettivo in volo, pausa e voto. A giocarle davvero ci pensa tools/missioni.mjs. */
async function provaMissioni() {
  const { b, p, verifica, foto, tocca, dito, storti } = await banco('missioni');
  const vivi = (s) => p.evaluate((x) => window.__sim.vivi(x, { fps: 30, disegna: false }), s);
  const stato = () => p.evaluate(() => { const { incarico: i, sessione: s, congelato } = window.__sim.gioco; return i && { id: i.missione.id, indice: i.partita.indice, tempo: i.partita.misure.tempo, finita: i.partita.finita, congelato, quota: s.volo.adesso.posizione.y }; });
  const premuto = (nome) => p.getByRole('button', { name: nome }).first().tap();
  try {
    await b.vai('');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.6 }));
    await premuto(/^Missioni/);
    let male = await storti('.pagina.elenco button');
    verifica('elenco delle missioni: righe grandi e dentro lo schermo', !male.length && (await p.locator('.missione').count()) === 8, JSON.stringify(male));
    await foto('missioni');
    await tocca('Indietro');
    await premuto(/^Addestramento/);
    male = await storti('.pagina.elenco button');
    verifica('elenco delle lezioni', !male.length && (await p.locator('.missione').count()) === 5, JSON.stringify(male));
    await foto('lezioni');
    await premuto(/Decollo/);
    await p.waitForSelector('.presenta', { timeout: 60_000 });
    await vivi(1);
    verifica('durante l’introduzione il gioco aspetta', (await stato()).tempo === 0 && (await stato()).congelato);
    await foto('introduzione');
    // un tocco dovunque la salta
    await dito('touchStart', [[1000, 700]]);
    await dito('touchEnd', []);
    await p.waitForSelector('.presenta', { state: 'detached', timeout: 5000 });
    await vivi(1);
    const obiettivo = () => p.locator('.compito').innerText();
    verifica('salta con un tocco, e l’obiettivo parla di dita', !(await stato()).congelato && /sali a 8 metri/.test(await obiettivo()) && /leva sinistra/.test(await obiettivo()), await obiettivo());
    // la scritta non copre né gli strumenti né i comandi
    const copre = await p.evaluate(() => {
      const c = document.querySelector('.compito').getBoundingClientRect();
      return [...document.querySelectorAll('.volo .tasto, .volo .leva, .bussola, .velocita, .altezza')].filter((e) => e.checkVisibility()).filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.left < c.right && r.right > c.left && r.top < c.bottom - 1 && r.bottom > c.top + 1; }).map((e) => e.className);
    });
    verifica('l’obiettivo non copre comandi e strumenti', !copre.length, copre.join());
    // su con la leva finché il passo non è fatto
    const leva = await p.locator('.volo .leva').first().boundingBox();
    const [lx, ly] = [leva.x + leva.width / 2, leva.y + leva.height / 2];
    await dito('touchStart', [[lx, ly]]);
    await dito('touchMove', [[lx, ly - 60]]);
    for (let i = 0; i < 12 && (await stato()).indice === 0; i++) await vivi(1);
    await dito('touchEnd', []);
    verifica('salendo il passo è fatto', (await stato()).indice === 1, JSON.stringify(await stato()));
    await vivi(6);
    await tocca('Mappa');
    await p.waitForSelector('.scheda-mappa', { timeout: 10_000 }).catch(() => {});
    await foto('missione_mappa');
    await tocca('Chiudi');
    await tocca('Pausa');
    male = await storti('.pausa .tasto');
    const voci = await p.$$eval('.pausa .tasto', (t) => t.map((x) => x.textContent));
    verifica('pausa: riprova, punto di controllo, esci', !male.length && ['Riprendi', 'Dal punto di controllo', 'Riprova da capo', 'Esci dalla lezione'].every((n) => voci.includes(n)), voci.join());
    await foto('missione_pausa');
    await tocca('Riprova da capo');
    await vivi(0.3);
    verifica('Riprova è immediato, senza introduzione', (await stato()).indice === 0 && !(await p.$('.presenta')) && !(await stato()).congelato, JSON.stringify(await stato()));
    // il voto, con misure decise qui
    await p.evaluate(() => window.__sim.missione('primo-volo'));
    await vivi(0.5);
    const fine = (tempo, colpo) => p.evaluate(([t, c]) => {
      const { partita } = window.__sim.gioco.incarico;
      partita.indice = partita.missione.passi.length - 1;
      Object.assign(partita.misure, { tempo: t, colpo: c, errori: [{ cosa: 'atterra', scarto: 6, grave: 0.5 }] });
    }, [tempo, colpo]);
    await fine(400, 2.4);
    await p.evaluate(() => { const v = window.__sim.gioco.sessione.volo; const q = v.adesso.posizione; v.corpo.setTranslation({ x: 1119, y: q.y, z: 1900 }, true); });
    for (let i = 0; i < 15 && !(await p.$('.carta.esito')); i++) await vivi(1);
    await p.waitForTimeout(1600);
    male = await storti('.carta .tasto');
    const carta = await p.locator('.carta.esito').innerText();
    verifica('voto: tre voci spiegate e un consiglio', !male.length && ['Tempo', 'Precisione', 'Delicatezza'].every((n) => carta.includes(n)) && /serve meno di/.test(carta) && /m\/s/.test(carta), carta.replaceAll('\n', ' / '));
    await foto('voto');
    await tocca('Riprova');
    await vivi(0.3);
    verifica('dal voto si riprova subito', (await stato())?.indice === 0 && !(await p.$('.carta')), JSON.stringify(await stato()));
    await tocca('Pausa');
    await tocca('Esci dalla missione');
    verifica('uscendo si ritrova l’elenco, con le stelle', (await p.locator('.missione .piena').count()) > 0);
    await tocca('Indietro');
    verifica('e nel menu quante sono', /[1-9] di 24/.test(await p.locator('.principali').innerText()), await p.locator('.principali').innerText());
    verifica('nessun errore in console', b.errori.length === 0, b.errori.join(' | '));
  } finally {
    await b.chiudi();
  }
}

/** In volo si legge una cosa alla volta, mai sotto i pollici, e si legge anche sulla sabbia chiara e di notte. */
async function provaScritte() {
  const { b, p, verifica, foto } = await banco('scritte');
  const vivi = (s) => p.evaluate((x) => window.__sim.vivi(x, { fps: 20, disegna: false }), s);
  /** Le scritte che si vedono, e quali di loro finiscono sopra comandi o strumenti. */
  const guarda = () => p.evaluate(() => {
    const viste = [...document.querySelectorAll('.messaggi > .messaggio, .messaggi > .radio, .compito > p')].filter((e) => e.checkVisibility() && e.textContent);
    const comandi = [...document.querySelectorAll('.volo .tasto, .volo .leva, .bussola, .velocita, .altezza > div, .motore > div')].filter((e) => e.checkVisibility()).map((e) => {
      if (!e.matches('.leva')) return e.getBoundingClientRect();
      const m = new DOMMatrix(getComputedStyle(e).transform);
      return new DOMRect(m.m41 - 96, m.m42 - 96, 192, 192);
    });
    const c = document.querySelector('.messaggi').getBoundingClientRect();
    const sotto = [...document.querySelectorAll('.messaggi > *')].filter((e) => e.checkVisibility()).filter((e) => { const r = e.getBoundingClientRect(); return comandi.some((k) => k.width && r.left < k.right && r.right > k.left && r.top < k.bottom && r.bottom > k.top); });
    return { testi: viste.map((e) => `${e.className || 'aiuto'}: ${e.textContent}`), sotto: sotto.map((e) => e.className), alto: Math.round(c.height) };
  });
  try {
    await b.vai('');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.6 }));
    await p.evaluate(() => window.__sim.missione('sabbia'));
    await p.evaluate(() => window.__sim.pausa(true));
    const viste = new Set();
    let [insieme, coperte, alto] = [0, new Set(), 0];
    const segui = async (secondi) => {
      for (let t = 0; t < secondi; t += 0.5) {
        await vivi(0.5);
        const g = await guarda();
        g.testi.forEach((x) => viste.add(x));
        insieme = Math.max(insieme, g.testi.length);
        g.sotto.forEach((x) => coperte.add(x));
        alto = Math.max(alto, g.alto);
      }
      return (await guarda()).testi.join();
    };
    let ora = await segui(1);
    verifica('la radio comincia da sola, e mentre parla l’aiuto si fa da parte', /^radio: Pattuglia/.test(ora), ora);
    await foto('radio');
    ora = await segui(9);
    verifica('poi torna l’aiuto', /^aiuto: /.test(ora), ora);
    await p.evaluate(() => window.__sim.gioco.sessione.avvisa({ testo: 'Atterraggio perfetto', tono: 'bene' }));
    ora = await segui(0.5);
    verifica('un messaggio prende il posto dell’aiuto', ora === 'messaggio: Atterraggio perfetto', ora);
    await p.evaluate(() => window.__sim.gioco.sessione.volo.motore.spegni());
    ora = await segui(2);
    verifica('un pericolo copre tutto', /allarme: Motori spenti/.test(ora), ora);
    await foto('pericolo');
    await segui(14);
    verifica('mai due scritte insieme, in tutta la prova', insieme === 1 && viste.size >= 4, [...viste].join(' / '));
    verifica('mai sopra comandi e strumenti', !coperte.size && alto < 200, `${[...coperte].join()} ${alto} punti`);
    // contrasto tra lettere e fondo, con dietro la sabbia al sole (quasi bianca) e la notte (nera)
    const contrasto = await p.evaluate(() => {
      const luce = (c) => { const [r, g, z] = c.map((x) => (x / 255 <= 0.03928 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * z; };
      const numeri = (s) => s.match(/[\d.]+/g).map(Number);
      const minimo = [];
      const prova = (e, nome) => {
        const s = getComputedStyle(e);
        const [r, g, z, a = 1] = numeri(getComputedStyle(e.closest('.messaggio, .radio, .compito')).backgroundColor);
        for (const dietro of [240, 0]) {
          const f = luce([r, g, z].map((x) => x * a + dietro * (1 - a)));
          const t = luce(numeri(s.color));
          minimo.push([Math.round((10 * (Math.max(f, t) + 0.05)) / (Math.min(f, t) + 0.05)) / 10, nome]);
        }
      };
      const m = document.querySelector('.messaggi > .messaggio:not(.allarme)');
      for (const tono of ['normale', 'bene', 'attenzione', 'grave']) { m.dataset.tono = tono; prova(m, tono); }
      prova(document.querySelector('.radio'), 'radio');
      prova(document.querySelector('.compito p'), 'aiuto');
      return minimo.sort((a, z) => a[0] - z[0]);
    });
    verifica('si leggono sulla sabbia al sole e di notte (contrasto almeno 4,5)', contrasto[0][0] >= 4.5, contrasto.slice(0, 3).join(' '));
    verifica('nessun errore in console', b.errori.length === 0, b.errori.join(' | '));
  } finally {
    await b.chiudi();
  }
}

/** Il salvataggio esce in un file e rientra, e un file sbagliato si rifiuta senza toccare nulla. */
async function provaSalvataggio() {
  const { b, p, verifica, foto, tocca, storti } = await banco('salvataggio');
  const premuto = (nome) => p.getByRole('button', { name: nome }).first().tap();
  const memoria = () => p.evaluate(() => JSON.parse(localStorage.getItem('elicotteri.missioni') ?? '{}'));
  try {
    await p.addInitScript(() => localStorage.getItem('elicotteri.missioni') ?? localStorage.setItem('elicotteri.missioni', JSON.stringify({ 'primo-volo': { stelle: 2, tempo: 250 }, porto: { stelle: 1, tempo: 500 }, decollo: { stelle: 1, tempo: 50 } })));
    await b.vai('');
    await premuto(/^Impostazioni/);
    await tocca('Salvataggio');
    const male = await storti('.pagina.impostazioni .tasto');
    const testo = await p.locator('.salvataggio').innerText();
    verifica('dice che cosa è salvato, con tasti grandi', !male.length && /3 di 24/.test(testo) && /1 di 5/.test(testo) && /mai/.test(testo), JSON.stringify(male) + testo.replaceAll('\n', ' '));
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 10_000 }), tocca('Esporta')]);
    const file = `${cartella}/copia.json`;
    await d.saveAs(file);
    verifica('Esporta scrive un file con la data nel nome', /^elicotteri-\d{4}-\d\d-\d\d\.json$/.test(d.suggestedFilename()), d.suggestedFilename());
    const { readFileSync, writeFileSync } = await import('node:fs');
    const scegli = async (contenuto) => {
      writeFileSync(`${cartella}/prova.json`, contenuto);
      await p.locator('input[type=file]').setInputFiles(`${cartella}/prova.json`);
      await p.waitForTimeout(200);
      return p.locator('.conferma').innerText();
    };
    const buono = readFileSync(file, 'utf8');
    const prima = JSON.stringify(await memoria());
    const no = [await scegli('una foto, non un salvataggio'), await scegli(buono.replace('250', '20')), await scegli(buono.slice(0, 300))];
    verifica('un file estraneo, modificato o tagliato si rifiuta e dice perché', /non è un salvataggio/.test(no[0]) && /modificato/.test(no[1]) && /incompleto/.test(no[2]) && JSON.stringify(await memoria()) === prima, no.join(' / '));
    await foto('salvataggio_rifiutato');
    // su un iPad dove intanto si è fatto meglio in una missione e peggio in un'altra
    await p.evaluate(() => { localStorage.setItem('elicotteri.missioni', JSON.stringify({ 'primo-volo': { stelle: 3, tempo: 200 } })); localStorage.removeItem('elicotteri.impostazioni'); });
    await b.vai('');
    await premuto(/^Impostazioni/);
    await tocca('Salvataggio');
    const chiede = await scegli(buono);
    verifica('prima di usarlo dice che cosa contiene', /3 stelle e 1 lezione\./.test(chiede), chiede.replaceAll('\n', ' '));
    await foto('salvataggio');
    await tocca('Usa questo');
    const dopo = await memoria();
    verifica('restano le stelle e i tempi migliori', dopo['primo-volo'].stelle === 3 && dopo['primo-volo'].tempo === 200 && dopo.porto.stelle === 1 && !!dopo.decollo, JSON.stringify(dopo));
    await tocca('Chiudi');
    verifica('e il menu lo sa subito', /4 di 24/.test(await p.locator('.principali').innerText()), await p.locator('.principali').innerText());
    verifica('nessun errore in console', b.errori.length === 0, b.errori.join(' | '));
  } finally {
    await b.chiudi();
  }
}

async function provaVolo() {
  const { b, p, verifica, foto, tocca, dito, vola } = await banco('volo');
  const vivi = (secondi) => p.evaluate((s) => window.__sim.vivi(s, { disegna: false }), secondi);
  const volo = () => p.evaluate(() => window.__sim.stato().volo);
  try {
    await b.vai('');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.6 }));
    await vola('Chinook');
    await p.waitForFunction(() => window.__sim.stato().volo, null, { timeout: 60_000 });
    await vivi(6);

    const misure = await p.$$eval('.volo .tasto', (t) => t.filter((x) => x.offsetParent).map((x) => { const r = x.getBoundingClientRect(); return { nome: x.textContent || x.ariaLabel, l: r.width, a: r.height, x: r.left, dx: r.right, su: r.top, giu: r.bottom }; }));
    verifica('pulsanti di almeno 56 punti e lontani dai bordi', misure.length === 9 && misure.every((m) => m.l >= 56 && m.a >= 56 && m.x >= 16 && m.dx <= IPAD.width - 16 && m.su >= 16 && m.giu <= IPAD.height - 16), JSON.stringify(misure.map((m) => [m.nome, Math.round(m.l), Math.round(m.a)])));
    // gli strumenti non devono finire sotto i pollici, nemmeno con le leve più grandi
    for (const [grandezza, l, a] of [[1, 1180, 820], [1.4, 1180, 820], [1, 1180, 730], [1, 1366, 1024]]) {
      await p.setViewportSize({ width: l, height: a });
      const sotto = await p.evaluate((g) => {
        window.__sim.gioco.impostazioni.grandezza = g;
        dispatchEvent(new Event('resize'));
        const cerchi = [...document.querySelectorAll('.leva')].map((x) => new DOMMatrix(getComputedStyle(x).transform)).map((m) => ({ x: m.m41, y: m.m42, r: 96 * g }));
        const pulsanti = [...document.querySelectorAll('.volo .hovering, .gruppo-gancio .tasto')].map((x) => [x.getBoundingClientRect(), x.textContent || x.ariaLabel]);
        const male = [];
        for (const e of document.querySelectorAll('.velocita, .altezza > div, .motore > div, .bussola, .angolo')) {
          const r = e.getBoundingClientRect();
          for (const c of cerchi) if (Math.hypot(Math.max(r.left - c.x, 0, c.x - r.right), Math.max(r.top - c.y, 0, c.y - r.bottom)) < c.r) male.push(e.className || e.textContent);
          for (const [h, n] of pulsanti) if (r.left < h.right && r.right > h.left && r.top < h.bottom && r.bottom > h.top) male.push(`${n} su ${e.className}`);
        }
        for (const [h, n] of pulsanti) if (cerchi.some((c) => Math.hypot(Math.max(h.left - c.x, 0, c.x - h.right), Math.max(h.top - c.y, 0, c.y - h.bottom)) < c.r)) male.push(`${n} sulla leva`);
        window.__sim.gioco.impostazioni.grandezza = 1;
        return male;
      }, grandezza);
      verifica(`strumenti fuori dai pollici, ${l}×${a}, leve ${grandezza * 100}%`, sotto.length === 0, sotto.join(', '));
    }
    await p.setViewportSize(IPAD);
    await p.evaluate(() => dispatchEvent(new Event('resize')));
    await vivi(0.05);
    await foto('volo_pronto');

    // leva sinistra: sale; intanto due dita al centro muovono la telecamera e la destra inclina: 4 dita, poi un quinto tocca Hovering
    await dito('touchStart', [[140, 640, 1]]);
    await dito('touchMove', [[140, 575, 1]]);
    await vivi(4);
    const su = await volo();
    verifica('la leva sinistra fa decollare', su.altezza > 5 && !su.posato, `${su.altezza.toFixed(1)} m`);
    const tre = (dx) => [[140, 600, 1], [1030, 575, 2], [540 - dx, 300, 3], [640 + dx, 300, 4]];
    await dito('touchStart', [[140, 575, 1], [1030, 640, 2]]);
    await dito('touchStart', [[140, 575, 1], [1030, 640, 2], [540, 300, 3]]);
    await dito('touchStart', [[140, 575, 1], [1030, 640, 2], [540, 300, 3], [640, 300, 4]]);
    const zoom = () => p.evaluate(() => { const [x, y, z] = window.__sim.stato().camera; const v = window.__sim.stato().volo.posizione; return Math.hypot(x - v[0], y - v[1], z - v[2]); });
    const z0 = await zoom();
    for (let i = 1; i <= 6; i++) await dito('touchMove', tre(i * 25));
    await vivi(0.6);
    const quattro = await volo();
    verifica('quattro dita: due leve e zoom insieme', quattro.comandi.su > 0.05 && quattro.comandi.avanti > 0.8 && (await zoom()) < z0 * 0.8, JSON.stringify(quattro.comandi));
    const h = misure.find((m) => m.nome === 'Hovering');
    await dito('touchStart', [...tre(150), [(h.x + h.dx) / 2, (h.su + h.giu) / 2, 5]]);
    await vivi(0.3);
    const cinque = await volo();
    verifica('il quinto dito accende Hovering senza perdere le leve', cinque.comandi.hovering && cinque.comandi.avanti > 0.8 && cinque.comandi.su > 0.05, JSON.stringify(cinque.comandi));
    await foto('volo_cinque_dita');
    // un dito alla volta si stacca: gli altri restano
    const [, seconda, ...centro] = tre(150);
    await dito('touchEnd', [[(h.x + h.dx) / 2, (h.su + h.giu) / 2, 5], ...centro]);
    await vivi(0.1);
    verifica('staccando le dita al centro le leve restano', (await volo()).comandi.avanti > 0.8);
    await dito('touchEnd', [seconda]);
    await vivi(0.1);
    const una = (await volo()).comandi;
    verifica('la leva lasciata torna al centro, l\'altra resta', una.avanti === 0 && una.destra === 0 && una.su > 0.05, JSON.stringify(una));

    verifica('nessun errore in console', b.errori.length === 0, b.errori.join(' | '));
  } finally {
    await b.chiudi();
  }
}

async function provaScelte() {
  const { b, p, verifica, foto, tocca, dito } = await banco('scelte');
  const vivi = (secondi) => p.evaluate((s) => window.__sim.vivi(s, { disegna: false }), secondi);
  const volo = () => p.evaluate(() => window.__sim.stato().volo);
  try {
    // un indirizzo con posizione e altezza porta direttamente in volo
    await b.vai('heli=ch47&pos=1170,1960&alt=20&hdg=30');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.6 }));
    await vivi(1);
    const via = await volo();
    verifica('si parte in volo dall\'indirizzo', via.elicottero === 'ch47' && Math.abs(via.posizione[0] - 40) < 3 && Math.abs(via.altezza - 20) < 3 && Math.abs(via.prua - Math.PI / 6) < 0.1, JSON.stringify(via.posizione));
    await tocca('Hovering');
    await dito('touchStart', [[140, 640, 1]]);
    await dito('touchMove', [[140, 590, 1]]);
    await vivi(0.2);

    // interruzione: notifica o cambio di app
    await p.evaluate(() => dispatchEvent(new Event('blur')));
    await vivi(0.2);
    const ferma = await volo();
    verifica('un\'interruzione mette in pausa e azzera i comandi', ferma.congelato && ferma.comandi.su === 0 && (await p.locator('.pausa').isVisible()));
    await dito('touchEnd', []);
    await foto('pausa');

    // impostazioni: realistica, leve spostate, tutto salvato
    await tocca('Impostazioni');
    await tocca('Realistico');
    await foto('impostazioni');
    const larga = await p.$eval('.impostazioni', (x) => [x.scrollWidth <= x.clientWidth, x.scrollHeight, x.clientHeight]);
    verifica('impostazioni in una schermata', larga[0] && larga[1] <= larga[2] + 1, larga.join(' '));
    await tocca('Sposta le leve');
    await dito('touchStart', [[1032, 631]]);
    await dito('touchMove', [[980, 600]]);
    await dito('touchMove', [[932, 581]]);
    await dito('touchEnd', []);
    await foto('sposta_leve');
    await tocca('Fatto');
    await tocca('Chiudi');
    const salvate = await p.evaluate(() => JSON.parse(localStorage.getItem('elicotteri.impostazioni')));
    verifica('scelte salvate sull\'iPad', salvate.modalita === 'realistica' && Math.abs(salvate.posti.destra.x * 1180 - 932) < 6, JSON.stringify(salvate.posti));
    await tocca('Riprendi');
    await vivi(0.3);
    const vero = await volo();
    // in realistica la leva sinistra resta dove la lascio
    await tocca('Hovering');
    await vivi(0.1);
    const c0 = (await volo()).comandi.collettivo;
    await dito('touchStart', [[150, 640, 1]]);
    await vivi(0.05);
    const c1 = (await volo()).comandi.collettivo;
    await dito('touchMove', [[150, 619, 1]]);
    await vivi(0.05);
    await dito('touchEnd', []);
    await vivi(0.2);
    const c2 = (await volo()).comandi;
    verifica('in realistica il collettivo non salta e resta dove lo lascio', vero.comandi.hovering && !c2.hovering && Math.abs(c1 - c0) < 0.01 && Math.abs(c2.collettivo - c0 - 0.1) < 0.01, `${c0.toFixed(3)} ${c1.toFixed(3)} ${c2.collettivo.toFixed(3)}`);
    const coperti = await p.evaluate(() => {
      const r = (q) => [...document.querySelectorAll(q)].map((x) => x.getBoundingClientRect()).filter((x) => x.width);
      const numeri = r('.velocita, .altezza span, .altezza b, .corda');
      return r('.gruppo-gancio .tasto, .hovering').filter((a) => numeri.some((b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)).length;
    });
    verifica('spostando le leve i pulsanti non coprono i numeri', coperti === 0, coperti);
    await foto('volo_realistica');

    // foto a gioco fermo, senza interfaccia
    await tocca('Telecamera');
    await foto('telecamere');
    await tocca('Foto');
    const prima = await volo();
    await vivi(1);
    const dopo = await volo();
    verifica('in modalità foto il tempo è fermo e le leve spariscono', dopo.congelato && prima.posizione.join() === dopo.posizione.join() && !(await p.locator('.volo .hovering').isVisible()));
    await foto('foto');
    // lo scatto aspetta un fotogramma vero, disegnato a 2x
    const scatto = p.evaluate(() => new Promise((r) => setTimeout(() => (window.__sim.vivi(0.02), r()), 100)));
    await tocca('Scatta');
    await scatto;
    await p.waitForFunction(() => document.querySelector('.anteprima img')?.naturalWidth > 0, null, { timeout: 20_000 });
    const larghezza = await p.$eval('.anteprima img', (x) => x.naturalWidth);
    verifica('lo scatto è a piena risoluzione', larghezza === IPAD.width * 2, `${larghezza} pixel`);
    await foto('scatto');
    await tocca('Un’altra foto');
    await tocca('Esci');
    verifica('uscendo dalla foto si torna alla telecamera di prima', (await volo()).telecamera === 'esterna' && !(await volo()).congelato);

    // tastiera: le leve spariscono, un tocco le riporta
    await p.keyboard.press('KeyH');
    await p.keyboard.down('KeyW');
    await vivi(0.5);
    verifica('la tastiera comanda e le leve spariscono', (await volo()).comandi.su > 0.9 && !(await p.locator('.leva.destra').isVisible()));
    await p.keyboard.up('KeyW');
    await dito('touchStart', [[600, 400]]);
    await dito('touchEnd', []);
    verifica('un tocco le riporta', await p.locator('.volo .hovering').isVisible());

    await p.setViewportSize({ width: 820, height: 1180 });
    await vivi(0.05);
    const girato = { fermo: (await volo()).congelato, avviso: await p.locator('.ruota').isVisible(), schermo: await p.evaluate(() => [innerWidth, innerHeight]) };
    verifica('girato in verticale va in pausa', girato.fermo && girato.avviso, JSON.stringify(girato));
    await p.setViewportSize(IPAD);
    await tocca('Torna al menu');
    await vivi(0.1);
    verifica('si torna al menu', (await volo()) === null && (await p.getByRole('button', { name: 'Volo libero' }).isVisible()));
    verifica('la pagina non si ingrandisce', (await p.evaluate(() => visualViewport.scale)) === 1);
    verifica('nessun errore in console', b.errori.length === 0, b.errori.join(' | '));
  } finally {
    await b.chiudi();
  }
}

/** Seahawk: luci, faro, portellone, ripiegamento e blocco dei motori, toccando i pulsanti veri. */
async function provaImpianti() {
  const { b, p, verifica, foto, tocca, vola } = await banco('impianti');
  const vivi = (secondi) => p.evaluate((s) => window.__sim.vivi(s, { fps: 30, disegna: false }), secondi);
  const stato = () => p.evaluate(() => {
    const { sessione: s } = window.__sim.gioco;
    const i = s.elicottero.impianti;
    return { motore: s.volo.motore.stato, portellone: i.portellone.t, pieghe: i.pieghe.t, luci: i.luci, faro: i.faro };
  });
  const voci = () => p.$$eval('.tendina .tasto', (t) => t.map((x) => x.textContent));
  try {
    await b.vai('');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.6 }));
    await vola('Seahawk');
    await p.waitForFunction(() => window.__sim.stato().volo, null, { timeout: 60_000 });
    await vivi(9);
    verifica('si parte con il portellone che si chiude', (await stato()).portellone === 0);
    const misure = await p.$$eval('.volo .tasto', (t) => t.filter((x) => x.offsetParent).map((x) => { const r = x.getBoundingClientRect(); return [x.textContent || x.ariaLabel, r.width, r.height]; }));
    verifica('col Seahawk c\'è anche il pulsante delle luci, grande abbastanza', misure.length === 9 && misure.every(([, l, a]) => l >= 56 && a >= 56), JSON.stringify(misure));
    await tocca('Luci');
    await tocca('Luci di posizione');
    await tocca('Faro');
    await vivi(1.2);
    const accese = await stato();
    verifica('luci e faro si accendono', accese.luci && accese.faro);
    await foto('luci');
    await tocca('Luci');

    await tocca('Motore ed elicottero');
    const coiMotori = await voci();
    verifica('coi motori accesi non si può ripiegare', coiMotori.includes('Apri il portellone') && !coiMotori.some((x) => /pale/.test(x)), coiMotori.join(', '));
    await tocca('Apri il portellone');
    await vivi(3);
    verifica('il portellone si apre', (await stato()).portellone === 1);
    if (!(await voci()).length) await tocca('Motore ed elicottero');
    await tocca('Spegni i motori');
    for (let i = 0; i < 12 && (await stato()).motore !== 'spento'; i++) await vivi(5);
    await vivi(0.3);
    if (!(await voci()).length) await tocca('Motore ed elicottero');
    await foto('pannello');
    await tocca('Ripiega pale e coda');
    await vivi(8);
    if (!(await voci()).length) await tocca('Motore ed elicottero');
    const intanto = await voci();
    await p.evaluate(() => window.__sim.gioco.sessione.accendi());
    await vivi(0.3);
    verifica('ripiegando, i motori restano bloccati e il messaggio lo dice', !intanto.includes('Accendi i motori') && (await stato()).motore === 'spento' && /pale e coda/.test(await p.locator('.messaggio[role=status]').textContent()), intanto.join(', '));
    await vivi(13);
    verifica('in 20 secondi pale e coda sono ripiegate', (await stato()).pieghe === 1);
    await foto('ripiegato');
    if (!(await voci()).length) await tocca('Motore ed elicottero');
    await tocca('Apri pale e coda');
    await vivi(21);
    if (!(await voci()).length) await tocca('Motore ed elicottero');
    verifica('riaperte, si possono riaccendere i motori', (await stato()).pieghe === 0 && (await voci()).includes('Accendi i motori'), (await voci()).join(', '));
    await tocca('Accendi i motori');
    await vivi(1);
    verifica('e i motori partono', (await stato()).motore === 'avviamento');
    verifica('nessun errore in console', b.errori.length === 0, b.errori.join(' | '));
  } finally {
    await b.chiudi();
  }
}

/** Chinook: rampa e porta anteriore, toccando i pulsanti veri. */
async function provaRampa() {
  const { b, p, verifica, foto, tocca, vola } = await banco('rampa');
  const vivi = (secondi) => p.evaluate((s) => window.__sim.vivi(s, { fps: 30, disegna: false }), secondi);
  const stato = () => p.evaluate(() => {
    const i = window.__sim.gioco.sessione.elicottero.impianti;
    return { rampa: i.portellone.t, porta: i.porta.t };
  });
  const comanda = async (nome) => {
    if (!(await p.$$('.tendina .tasto')).length) await tocca('Motore ed elicottero');
    await tocca(nome);
  };
  try {
    await b.vai('');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.6 }));
    await vola('Chinook');
    await p.waitForFunction(() => window.__sim.stato().volo, null, { timeout: 60_000 });
    await vivi(9);
    const prima = await stato();
    verifica('col Chinook si parte con rampa e porta chiuse', prima.rampa === 0 && prima.porta === 0, JSON.stringify(prima));
    await comanda('Apri la rampa');
    await vivi(2);
    const intanto = (await stato()).rampa;
    await vivi(6);
    verifica('la rampa si apre piano, fino in fondo', intanto > 0 && intanto < 0.6 && (await stato()).rampa === 1, `dopo 2 s: ${intanto.toFixed(2)}`);
    await comanda('Apri la porta');
    await vivi(4);
    verifica('la porta anteriore si apre', (await stato()).porta === 1);
    await foto('aperte');
    await comanda('Chiudi la rampa');
    await comanda('Chiudi la porta');
    await vivi(8);
    const dopo = await stato();
    verifica('rampa e porta si richiudono', dopo.rampa === 0 && dopo.porta === 0, JSON.stringify(dopo));
    verifica('nessun errore in console', b.errori.length === 0, b.errori.join(' | '));
  } finally {
    await b.chiudi();
  }
}

async function provaCorda() {
  const { b, p, verifica, foto, tocca, dito } = await banco('corda');
  const vivi = (secondi) => p.evaluate((s) => window.__sim.vivi(s, { disegna: false }), secondi);
  const volo = () => p.evaluate(() => window.__sim.stato().volo);
  const testo = (s) => p.$eval(s, (e) => (e.hidden ? '' : e.innerText.replace(/\s+/g, ' ')));
  const centro = (s) => p.$eval(s, (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  /** Tiene premuto un punto per un certo tempo di gioco. */
  const premi = async (s, secondi) => {
    await dito('touchStart', [await centro(s)]);
    await vivi(secondi);
    await dito('touchEnd', []);
    await vivi(0.05);
  };
  try {
    // sopra la cassa di legno, gancio ancora a bordo
    await b.vai('pos=1163,1915&alt=10&hdg=20');
    await p.waitForFunction(() => window.__sim.stato().volo, null, { timeout: 60_000 });
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.6 }));
    await tocca('Hovering');
    await vivi(1.5);
    verifica('a corda riposta il pulsante cala il gancio', (await testo('.gancio')) === 'Cala gancio');
    await tocca('Gancio');
    await vivi(5);
    const calata = (await volo()).corda;
    verifica('con un tocco il gancio scende e si ferma da solo', calata.lunghezza > 4 && calata.altezza > 0.2 && calata.altezza < 2.5, `${calata.lunghezza.toFixed(1)} m, a ${calata.altezza.toFixed(1)} m`);
    verifica('vicino alla cassa il pulsante si accende e compaiono nome e peso', calata.vicino === 'Cassa di legno' && (await testo('.gancio')) === 'Aggancia' && (await testo('.etichetta')) === 'Cassa di legno 500 kg', await testo('.etichetta'));
    await foto('corda_a_portata');
    for (const [l, a] of [[1180, 820], [1180, 730], [1366, 1024]]) {
      await p.setViewportSize({ width: l, height: a });
      const sotto = await p.evaluate(() => {
        dispatchEvent(new Event('resize'));
        const r = (s) => [...document.querySelectorAll(s)].map((e) => [e.getBoundingClientRect(), s]);
        const male = [];
        const uno = [...r('.corda'), ...r('.riquadro')];
        const due = [...r('.velocita'), ...r('.hovering'), ...r('.gruppo-gancio .tasto'), ...r('.bussola'), ...r('.motore'), ...r('.angolo'), ...r('.messaggio')];
        for (const [q, n] of uno) for (const [k, m] of due) if (k.width && q.left < k.right && q.right > k.left && q.top < k.bottom && q.bottom > k.top) male.push(`${n} su ${m}`);
        return male;
      });
      verifica(`corda e riquadro liberi, ${l}×${a}`, sotto.length === 0, sotto.join(', '));
    }
    await p.setViewportSize(IPAD);
    await p.evaluate(() => dispatchEvent(new Event('resize')));

    await tocca('Gancio');
    await vivi(2);
    verifica('un tocco aggancia', (await volo()).corda.carico === 'Cassa di legno');
    // il primo dito tiene la leva che sale, un altro la corda
    await dito('touchStart', [[140, 640, 1]]);
    await dito('touchMove', [[140, 575, 1]]);
    const l0 = (await volo()).corda.lunghezza;
    await dito('touchStart', [[140, 575, 1], [...(await centro('.recupera')), 2]]);
    await vivi(1.2);
    await dito('touchEnd', [[...(await centro('.recupera')), 2]]);
    await vivi(2.5);
    await dito('touchEnd', []);
    await vivi(1);
    const alta = (await volo()).corda;
    verifica('la corda si recupera mentre la leva fa salire', alta.lunghezza < l0 - 1.5 && alta.altezza > 3, `${l0.toFixed(1)} -> ${alta.lunghezza.toFixed(1)} m, cassa a ${alta.altezza.toFixed(1)} m`);
    verifica('strumenti della corda', /oscilla/.test(await testo('.corda')) && /max 2\.?700 kg.*500 kg/.test(await testo('.corda')), await testo('.corda'));
    await foto('corda_appesa');
    await tocca('Ingrandisci la vista dal gancio');
    await vivi(0.1);
    await foto('corda_riquadro');
    verifica('il riquadro si ingrandisce', (await p.$eval('.riquadro', (e) => e.offsetWidth)) > 300);
    await tocca('Spegni la vista dal gancio');
    await vivi(0.1);
    verifica('il riquadro si spegne e la scelta resta', !(await p.isVisible('.riquadro')) && !(await p.evaluate(() => window.__sim.gioco.impostazioni.riquadro)));

    await premi('.gancio', 0.15);
    verifica('in volo un tocco per sbaglio non sgancia', (await volo()).corda.carico === 'Cassa di legno');
    await premi('.gancio', 0.7);
    await vivi(8);
    const dopo = await volo();
    verifica('tenendo premuto la cassa cade e resta dov\'è', dopo.corda.carico === null && dopo.carichi.cassa.fermo && dopo.carichi.cassa.posizione[1] < 1.5, JSON.stringify(dopo.carichi.cassa));
    await tocca('Motore ed elicottero');
    await tocca('Rimetti a posto gli oggetti');
    await vivi(0.2);
    const casa = (await volo()).carichi.cassa.posizione;
    verifica('gli oggetti tornano al loro posto', Math.hypot(casa[0] - 33, casa[2] - 15) < 0.2, JSON.stringify(casa));
    // in alto il suolo sotto l'elicottero esce dallo schermo grande, ma nel riquadro ci deve essere lo stesso
    for (const [n, [luogo, x, z, altezza]] of [['sul mare', -690, 2262, 150], ['sui campi', 1130, 1900, 300], ['sul bordo della mappa', 5040, -4480, 110]].entries()) {
      await p.evaluate(async ([x, z, altezza]) => {
        const s = window.__sim;
        const g = s.gioco;
        g.impostazioni.riquadro = true;
        await s.vola('seahawk', { x, z, altezza, prua: 30, mappa: true });
        s.corda({ cala: 8 });
        s.vivi(3, { disegna: false });
      }, [x, z, altezza]);
      await foto(`corda_alta_${n}`);
      const nero = await p.evaluate(async () => {
        const g = window.__sim.gioco;
        // il riquadro si ridisegna un fotogramma sì e uno no: così è di sicuro quello di adesso
        g.riquadro.pronta = false;
        window.__sim.disegna();
        const t = g.riquadro.immagine;
        const punti = await g.motore.renderer.readRenderTargetPixelsAsync(t, 0, 0, t.width, t.height);
        let vuoti = 0;
        // mezzi numeri: sotto 0x1000 è nero
        for (let k = 0; k < punti.length; k += 4) if (Math.max(punti[k], punti[k + 1], punti[k + 2]) < 0x1000) vuoti++;
        return g.riquadro.zona ? (vuoti * 4) / punti.length : 1;
      });
      verifica(`a ${altezza} m ${luogo} la vista dal gancio non è nera`, nero < 0.02, `${(nero * 100).toFixed(1)}%`);
    }
    verifica('nessun errore in console', b.errori.length === 0, b.errori.join(' | '));
  } finally {
    await b.chiudi();
  }
}

// --- verricello: recupero di una persona, tutto con le dita
async function provaSoccorso() {
  const { b, p, tocca, foto, verifica } = await banco('soccorso');
  const vivi = (secondi) => p.evaluate((s) => window.__sim.vivi(s, { disegna: false }), secondi);
  const volo = () => p.evaluate(() => window.__sim.stato().volo);
  const testo = (s) => p.$eval(s, (e) => (e.hidden ? '' : e.innerText.replace(/\s+/g, ' ')));
  try {
    await b.vai('heli=seahawk&pos=1010.7,1962.3&alt=15&hdg=0');
    await p.waitForFunction(() => window.__sim.stato().volo, null, { timeout: 60_000 });
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.6 }));
    await p.evaluate(() => window.__sim.gioco.arruolata);
    const soccorso = () => p.evaluate(() => {
      const r = window.__sim.gioco.sessione.operazioni.soccorso;
      return { fase: r.fase, pronto: r.pronto, attivo: r.attivo, salva: r.salva, lunga: r.corda.lunghezza };
    });
    const finche = async (f, massimo) => {
      for (let t = 0; t < massimo; t += 1.5) {
        if (f(await soccorso(), await volo())) return true;
        await vivi(1.5);
      }
      return false;
    };
    await tocca('Hovering');
    await tocca('Motore ed elicottero');
    await tocca('Usa il verricello');
    await vivi(0.5);
    await tocca('Gancio');
    verifica('prima che l\'addetto sia pronto il cavo non scende', (await soccorso()).lunga === 0);
    verifica('la squadra si prepara', await finche((r) => r.pronto, 9));
    verifica('indica dove si trova la persona', /Persona da soccorrere/.test(await testo('.etichetta')), await testo('.etichetta'));
    await foto('soccorso_pronto');
    await tocca('Motore ed elicottero');
    verifica('col verricello in uso il portellone non si chiude dal pannello', !(await p.isVisible('text=Chiudi portellone')) && (await p.isVisible('text=Torna al gancio')));
    await tocca('Motore ed elicottero');
    await tocca('Gancio');
    verifica('il cavo scende fino alla persona', await finche((r, v) => v.corda.vicino === 'Persona', 15));
    await vivi(1.5);
    verifica('nome e peso della persona', /Persona\s*80 kg/.test(await testo('.etichetta')), await testo('.etichetta'));
    await foto('soccorso_vicino');
    await tocca('Gancio');
    await vivi(1.5);
    verifica('un tocco la aggancia', (await soccorso()).fase === 'cavo');
    verifica('il pulsante propone di portarla a bordo', /Porta a bordo/.test(await testo('.gancio')), await testo('.gancio'));
    await tocca('Gancio');
    await vivi(3);
    await foto('soccorso_sale');
    verifica('sale a bordo da sola', await finche((r) => r.fase === 'bordo', 18));
    await vivi(0.3);
    await foto('soccorso_bordo');
    await p.evaluate(() => {
      const v = window.__sim.gioco.sessione.volo;
      v.comandi.hovering = false;
      v.riparti({ x: v.mondo.base.x, z: v.mondo.base.z });
    });
    await vivi(2.5);
    await tocca('Motore ed elicottero');
    await tocca('Fai scendere la persona');
    verifica('a terra scende', await finche((r) => r.fase === 'terra' && r.salva, 9), JSON.stringify(await soccorso()));
    await vivi(0.3);
    await foto('soccorso_salva');
    await tocca('Motore ed elicottero');
    await tocca('Torna al gancio');
    verifica('si torna al gancio dei carichi', await finche((r) => !r.attivo, 5));
    verifica('nessun errore in console', b.errori.length === 0, b.errori.join(' | '));
  } finally {
    await b.chiudi();
  }
}

/** La mappa: luoghi, destinazione, spostamento con le dita, e la partenza da ogni luogo con tutti e due gli elicotteri. */
async function provaMappa() {
  const { b, p, verifica, foto, tocca, dito } = await banco('mappa');
  const vivi = (secondi) => p.evaluate((s) => window.__sim.vivi(s, { fps: 30, disegna: false }), secondi);
  const scheda = () => p.$eval('.scheda-mappa', (x) => x.innerText.replace(/\s+/g, ' ').trim());
  const schermata = async (n) => { await p.waitForTimeout(150); await p.screenshot({ path: `${cartella}/ui_${n}.jpg`, type: 'jpeg', quality: 88 }); };
  /** Tocca un punto della mappa, dato in metri, appena aperta. */
  const punto = (x, z, centro, scala = 0.13) => p.touchscreen.tap(IPAD.width / 2 + (x - centro[0]) * scala, IPAD.height / 2 + (z - centro[1]) * scala);
  /** Si apre sull'elicottero, ma senza uscire dal foglio. */
  const attorno = (x, z) => [Math.min(x, 5120 - IPAD.width / 0.13 / 2), Math.min(z, 5120 - IPAD.height / 0.13 / 2)];
  try {
    await b.vai('heli=seahawk&pos=900,1500&alt=60&hdg=300');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.6 }));
    await vivi(0.3);
    const posizione = () => p.evaluate(() => JSON.stringify(window.__sim.stato().volo.posizione));
    const prima = await posizione();
    await tocca('Mappa');
    await p.waitForTimeout(500);
    await vivi(2);
    verifica('la mappa si apre a gioco fermo', prima === (await posizione()) && !(await p.locator('.volo .hovering').isVisible()));
    const centro = attorno(900, 1500);
    await punto(-2800, -400, centro);
    verifica('un tocco vicino a un nome sceglie il luogo', /^Isolotto del faro a 4,2 km da te Parti da qui Metti la destinazione Chiudi$/.test(await scheda()), await scheda());
    const tasti = await p.$$eval('.mappa .tasto', (t) => t.filter((x) => x.offsetParent).map((x) => { const r = x.getBoundingClientRect(); return [x.textContent, r.width, r.height]; }));
    verifica('pulsanti della mappa di almeno 56 punti', tasti.length === 3 && tasti.every(([, l, a]) => l >= 56 && a >= 56), JSON.stringify(tasti));
    await tocca('Metti la destinazione');
    await schermata('mappa');
    verifica('la destinazione si può togliere', /Togli la destinazione/.test(await scheda()));
    await punto(-2000, 1500, centro);
    verifica('un punto qualunque si può scegliere, ma non ci si parte', /^Punto sulla mappa .* Metti la destinazione Chiudi$/.test(await scheda()) && !/Parti/.test(await scheda()), await scheda());
    // un dito sposta, due ingrandiscono: nessuno dei due sceglie qualcosa
    const era = await scheda();
    await dito('touchStart', [[600, 300]]);
    for (let i = 1; i <= 6; i++) await dito('touchMove', [[600, 300 + i * 30]]);
    await dito('touchEnd', []);
    await dito('touchStart', [[540, 400], [640, 400]]);
    for (let i = 1; i <= 8; i++) await dito('touchMove', [[540 - i * 20, 400], [640 + i * 20, 400]]);
    await dito('touchEnd', []);
    verifica('trascinare e ingrandire non cambia la scelta', (await scheda()) === era);
    await schermata('mappa_vicino');
    await tocca('Chiudi');
    await vivi(0.3);
    const meta = () => p.$eval('.meta', (x) => (x.hidden ? '' : x.textContent));
    verifica('in volo si legge dove andare', /^Isolotto del faro · 4,2 km$/.test(await meta()), await meta());
    await foto('destinazione');
    await p.evaluate(() => { const s = window.__sim.gioco.sessione; const c = s.volo.adesso.posizione; s.destinazione = { x: c.x + 50, z: c.z, nome: 'Qui vicino' }; });
    await vivi(0.3);
    const detto = await p.$eval('.messaggi', (x) => x.textContent);
    verifica('arrivando la destinazione si toglie da sola', (await meta()) === '' && /Sei arrivato: Qui vicino/.test(detto), detto);

    // il porto dalla mappa, con il dito; poi tutti i luoghi, uno dopo l'altro
    await tocca('Mappa');
    await punto(-482, 1022, centro);
    await tocca('Parti da qui');
    await vivi(2);
    const v = await p.evaluate(() => { const { x, z } = window.__sim.gioco.sessione.volo.adesso.posizione; return { x, z, posato: window.__sim.stato().volo.posato }; });
    verifica('Parti da qui: a terra nel porto', Math.hypot(v.x + 482, v.z - 1022) < 1 && v.posato && !(await p.locator('.mappa').count()), JSON.stringify(v));
    await foto('parti_porto');
    for (const id of ['seahawk', 'ch47']) {
      const male = await p.evaluate(async (id) => {
        const s = window.__sim;
        await s.vola(id);
        const g = s.gioco.sessione;
        const esce = [];
        for (const l of s.luoghi.filter((l) => l.parti)) {
          g.partiDa(l);
          await s.vivi(2.5, { fps: 30, disegna: false });
          const { giri } = g.volo;
          const q = g.volo.adesso.rotazione;
          const pende = (Math.acos(Math.min(1, 1 - 2 * (q.x * q.x + q.z * q.z))) * 180) / Math.PI;
          // motori pronti e si sale diritti: non si deve toccare nulla
          g.volo.motore.pronto();
          s.comandi({ su: 1 });
          await s.vivi(6, { fps: 30, disegna: false });
          const { distrutto, letture } = g.volo;
          if (distrutto || pende > 5 || letture.altezza < 8 || !(giri > 0)) esce.push(`${l.nome}: giri ${giri.toFixed(2)}, pende ${pende.toFixed(1)}°, poi ${letture.altezza.toFixed(1)} m${distrutto ? ', distrutto' : ''}`);
        }
        return esce;
      }, id);
      if (id === 'ch47') {
        for (const n of ['Segheria', 'Deserto', 'Rifugio']) {
          await p.evaluate((n) => { const s = window.__sim; s.gioco.sessione.partiDa(s.luoghi.find((l) => l.nome === n)); }, n);
          await vivi(2);
          await foto(`parti_${n.toLowerCase()}`);
        }
      }
      verifica(`si parte e si decolla da ogni luogo, ${id}`, male.length === 0, male.join(' | '));
    }
    verifica('nessun errore in console', b.errori.length === 0, b.errori.join(' | '));
  } finally {
    await b.chiudi();
  }
}

async function provaTempo() {
  const { b, p, verifica, foto, tocca, storti } = await banco('tempo');
  const cielo = () => p.evaluate(() => { const g = window.__sim.gioco; return { ora: g.oraGiorno, meteo: g.meteo.quale, scorre: g.scorre, fermo: g.congelato, pioggia: g.meteo.adesso.pioggia, vento: g.sessione?.volo.vento.velocita }; });
  /** Tempo vero che passa mentre si guarda il cielo: qui i fotogrammi sono fermi. */
  const guarda = (secondi) => p.evaluate((s) => { const g = window.__sim.gioco; for (let i = 0; i < s * 5; i++) (g.reale = 0.2), g.congelato || window.__sim.avanza(24), g.applica(); }, secondi);
  try {
    await b.vai('');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.5 }));
    await tocca('Volo libero');
    const male = await storti('.pagina.libero .tasto');
    verifica('Volo libero: pulsanti di almeno 56 punti e dentro lo schermo', !male.length, JSON.stringify(male));
    const stretti = await p.$$eval('.pagina.libero .tasto', (t) => t.filter((x) => x.scrollWidth > x.clientWidth).map((x) => x.textContent));
    verifica('Volo libero: nessuna scritta tagliata', !stretti.length, stretti.join());
    verifica('sopra restano liberi quasi due terzi dello schermo: il cielo e l’elicottero', (await p.$eval('.pagina.libero', (x) => x.getBoundingClientRect().top)) > IPAD.height * 0.62);
    await tocca('Notte');
    verifica('un tocco e viene notte', (await cielo()).ora === 22.5);
    await foto('tempo_notte');
    await tocca('Tramonto');
    await tocca('Pioggia');
    await guarda(8);
    let c = await cielo();
    verifica('la pioggia arriva mentre si sceglie', c.meteo === 'pioggia' && c.pioggia > 0.95, JSON.stringify(c));
    await foto('tempo_menu');
    await tocca('Agitato');
    await tocca('Indietro');
    verifica('si chiude e si torna al menu', !(await p.$('.pagina.libero')) && (await p.locator('.menu').isVisible()));
    await tocca('Volo libero');
    await p.getByRole('button', { name: 'Porto', exact: true }).tap();
    verifica('riaprendo restano le scelte', (await p.$$eval('.pagina.libero [aria-pressed=true]', (t) => t.map((x) => x.textContent).join())) === 'Seahawk,Porto,Pioggia,Agitato', await p.$$eval('.pagina.libero [aria-pressed=true]', (t) => t.map((x) => x.textContent).join()));
    await tocca('Vola col Seahawk');
    await p.waitForFunction(() => window.__sim.stato().volo, null, { timeout: 60_000 });
    await p.evaluate(() => window.__sim.vivi(7, { disegna: false }));
    c = await cielo();
    verifica('in volo il tempo è quello scelto, con il suo vento', c.meteo === 'pioggia' && Math.abs(c.ora - 18.75) < 0.2 && c.vento > 4, JSON.stringify(c));
    const dove = await p.evaluate(() => { const s = window.__sim; const q = s.gioco.sessione.volo.adesso.posizione; const l = s.luoghi.find((x) => x.nome === 'Porto'); return { metri: Math.hypot(q.x - l.x, q.z - l.z), mare: s.gioco.onde.stato, scelto: s.gioco.impostazioni.mare }; });
    verifica('si parte dal posto scelto, col mare scelto', dove.metri < 60 && dove.scelto === 'agitato' && dove.mare > 1.2, JSON.stringify(dove));
    await tocca('Motore ed elicottero');
    await p.getByRole('button', { name: /^Ora e meteo/ }).tap();
    verifica('in volo il gioco si ferma mentre si sceglie', (await cielo()).fermo);
    await p.$eval('.pagina.tempo input', (x) => { x.value = '9.5'; x.dispatchEvent(new Event('input')); });
    await tocca('Nebbia');
    await tocca('Veloce');
    await guarda(8);
    c = await cielo();
    verifica('cursore, meteo e scorrere del tempo', c.ora === 9.5 && c.meteo === 'nebbia' && c.scorre === 1 && c.pioggia < 0.05, JSON.stringify(c));
    await foto('tempo_volo');
    await tocca('Fatto');
    await p.evaluate(() => window.__sim.vivi(30, { disegna: false, fps: 10 }));
    c = await cielo();
    verifica('poi si riparte e le ore passano', !c.fermo && Math.abs(c.ora - 10) < 0.1, JSON.stringify(c));
    verifica('nessun errore in console', b.errori.length === 0, b.errori.join(' | '));
  } finally {
    await b.chiudi();
  }
}

/** Attrezzi per l'audio: quanto è forte ciò che esce davvero dagli altoparlanti, in media su mezzo secondo. */
const orecchio = (p) => ({
  stato: () => p.evaluate(() => { const { valori, ...a } = window.__sim.audio(); return { ...a, ...valori }; }),
  livello: () => p.evaluate(async () => {
    window.__orecchio ??= window.__sim.ascoltatore();
    const d = new Float32Array(window.__orecchio.fftSize);
    let somma = 0;
    for (let i = 0; i < 12; i++) {
      window.__orecchio.getFloatTimeDomainData(d);
      somma += d.reduce((t, x) => t + x * x, 0) / d.length;
      await new Promise((q) => setTimeout(q, 43));
    }
    return Math.sqrt(somma / 12);
  }),
});

async function provaSuoni() {
  const { b, p, verifica, foto } = await banco('suoni');
  // la pagina sta sopra al menu, che ha voci con gli stessi nomi
  const tocca = (nome) => p.getByRole('button', { name: nome, exact: true }).last().tap();
  const o = orecchio(p);
  const cursore = (nome, v) => p.getByLabel(nome, { exact: true }).evaluate((x, y) => { x.value = String(y); x.dispatchEvent(new Event('input')); x.dispatchEvent(new Event('change')); }, v);
  const attesa = (s) => p.waitForTimeout(s * 1000);
  try {
    await b.vai('suoni=1');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.5 }));
    verifica('la pagina si apre dall’indirizzo', !!(await p.$('.prova-suoni')));
    // Safari fa partire l'audio solo dopo un tocco vero; qui la prova stessa conta come tocco, perciò lo si finge
    await p.evaluate(() => { const vero = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'state'); window.__muto = true; Object.defineProperty(AudioContext.prototype, 'state', { get() { return window.__muto ? 'suspended' : vero.get.call(this); }, configurable: true }); });
    await attesa(0.3);
    verifica('finché Safari blocca l’audio la pagina chiede un tocco', /Tocca/.test(await p.$eval('.prova-suoni .centro', (x) => x.textContent)));
    await p.evaluate(() => { window.__muto = false; });
    await tocca('Seahawk');
    await p.waitForFunction(() => window.__sim.audio().pronto && window.__sim.audio().stato === 'running', null, { timeout: 15_000 });
    await attesa(0.6);
    const tutti = await o.livello();
    verifica('dopo un tocco l’elicottero si sente', tutti > 0.03 && tutti < 0.5, tutti.toFixed(3));
    await foto('suoni_elicottero');
    const misure = await p.$$eval('.prova-suoni .tasto', (t) => t.map((x) => { const r = x.getBoundingClientRect(); return [x.textContent, Math.round(r.width), Math.round(r.height), r.right <= innerWidth]; }));
    verifica('tasti di almeno 56 punti', misure.every(([, l, a, dentro]) => l >= 56 && a >= 56 && dentro), JSON.stringify(misure));
    const soli = {};
    for (const n of ['Colpi delle pale', 'Rotore di coda', 'Turbina', 'Ingranaggi', 'Vento']) {
      await tocca(n);
      await attesa(0.5);
      soli[n] = await o.livello();
    }
    verifica('ogni strato si sente da solo', Object.values(soli).every((x) => x > 0.003), JSON.stringify(soli));
    await tocca('Tutti insieme');
    await cursore('Velocità', 0);
    await cursore('Distanza', 1);
    await attesa(1);
    const lontano = await o.livello();
    verifica('da lontano è molto più piano', lontano < tutti * 0.12, `${tutti.toFixed(3)} -> ${lontano.toFixed(4)}`);
    await cursore('Distanza', 0.25);
    await tocca('Chinook');
    verifica('col Chinook gli strati cambiano nome', await p.getByRole('button', { name: 'Pale dietro', exact: true }).isVisible());
    const nota = () => p.$eval('.azioni-suoni b', (x) => x.textContent);
    await attesa(0.3);
    verifica('11,3 colpi al secondo', (await nota()) === '11,3', await nota());
    await tocca('Spegni i motori');
    await attesa(3);
    const cala = Number((await nota()).replace(',', '.'));
    verifica('spegnendo i colpi rallentano', cala < 11 && cala > 2, cala);
    await tocca('Accendi i motori');
    await attesa(1.5);
    const avvio = await o.stato();
    verifica('l’accensione parte dallo starter, con le pale quasi ferme', avvio.starter > 0.7 && avvio.turbina > 0.02 && avvio.giri < 0.1, JSON.stringify([avvio.starter, avvio.turbina, avvio.giri]));

    await tocca('Effetti e avvisi');
    await foto('suoni_effetti');
    await attesa(0.4);
    const zitto = await o.livello();
    await tocca('Terreno vicino');
    await attesa(0.1);
    const avviso = await o.livello();
    verifica('gli avvisi suonano con un tocco', avviso > 0.02 && avviso > zitto * 4, `${zitto.toFixed(4)} -> ${avviso.toFixed(3)}`);
    await tocca('Verricello');
    await attesa(0.4);
    verifica('i suoni che durano restano accesi', (await o.livello()) > 0.01 && (await p.getByRole('button', { name: 'Verricello', exact: true }).getAttribute('aria-pressed')) === 'true');
    await tocca('Verricello');
    await tocca('Luoghi');
    await tocca('Riva');
    await foto('suoni_luoghi');
    await attesa(1.5);
    verifica('i luoghi si sentono', (await o.livello()) > 0.004);

    // come dopo una telefonata, o tornando da un'altra app
    await p.evaluate(() => window.__contesto = window.__orecchio.context);
    await p.evaluate(() => window.__contesto.suspend());
    await attesa(1);
    verifica('se iPadOS ferma l’audio, riparte da solo', (await o.stato()).stato === 'running');
    await tocca('Chiudi');
    verifica('chiusa la pagina i suoni tornano al gioco', !(await o.stato()).inProva && !(await p.$('.prova-suoni')));

    await tocca('Impostazioni');
    await tocca('Suoni');
    await foto('impostazioni_suoni');
    await cursore('Volume generale', 0);
    await attesa(0.6);
    verifica('volume generale a zero = silenzio', (await o.livello()) < 1e-4);
    await cursore('Volume generale', 1);
    await cursore('Elicottero', 0.4);
    await attesa(0.8);
    const piano = await o.livello();
    await cursore('Elicottero', 1);
    await attesa(0.8);
    const pieno = await o.livello();
    verifica('muovendo un volume si sente subito la differenza', piano < pieno * 0.4 && piano > 0.001, `${piano.toFixed(3)} / ${pieno.toFixed(3)}`);
    await cursore('Ambiente', 0.5);
    verifica('i volumi restano salvati', (await p.evaluate(() => JSON.parse(localStorage.getItem('elicotteri.impostazioni')).volumi.ambiente)) === 0.5);
    await tocca('Spenti');
    await attesa(0.5);
    verifica('suoni spenti: l’audio si ferma', (await o.stato()).stato === 'suspended');
    await tocca('Accesi');
    await attesa(0.5);
    verifica('riaccesi: riparte', (await o.stato()).stato === 'running');
    await tocca('Chiudi');
    verifica('nessun errore in console', b.errori.length === 0, b.errori.join(' | '));
  } finally {
    await b.chiudi();
  }
}

/** In volo: ciò che succede davvero arriva ai suoni, agli avvisi e alla radio. Senza disegnare nulla. */
async function provaAscolto() {
  const { b, p, verifica, foto, vola } = await banco('ascolto');
  const o = orecchio(p);
  const vivi = (s, fps = 30) => p.evaluate(([t, f]) => window.__sim.vivi(t, { fps: f, disegna: false }), [s, fps]);
  const sim = (f, x) => p.evaluate(f, x);
  /** Fa andare il tempo a pezzetti e tiene il massimo di ogni valore. */
  const massimi = async (s) => {
    const m = {};
    for (let t = 0; t < s; t += 0.25) {
      await vivi(0.25);
      for (const [k, v] of Object.entries(await o.stato())) if (typeof v === 'number') m[k] = Math.max(m[k] ?? -Infinity, v);
    }
    return m;
  };
  const numeri = (s, ...chi) => JSON.stringify(Object.fromEntries(chi.map((k) => [k, +(+s[k]).toFixed(3)])));
  const testi = () => p.evaluate(() => [...document.querySelectorAll('.messaggi > *')].filter((e) => !e.hidden).map((e) => e.textContent).join(' | '));
  try {
    await b.vai('heli=seahawk');
    await sim(() => window.__sim.imposta({ risoluzione: 0.5 }));
    // dal pulsante, così ci sono anche avvisi e radio
    await vola('Seahawk');
    await p.waitForFunction(() => window.__sim.stato().volo && !document.body.classList.contains('in-partenza'), null, { timeout: 60_000 });
    await sim(() => window.__sim.gioco.arruolata.then(() => {}));
    await vivi(1.2);
    let s = await o.stato();
    verifica('accensione: starter, turbina in salita, prime pale lente', s.starter > 0.8 && s.turbina > s.giri && s.giri < 0.5 && s.segui === 1, numeri(s, 'starter', 'turbina', 'giri', 'segui'));
    await vivi(8);
    s = await o.stato();
    verifica('a regime tutto gira', s.giri > 0.97 && s.turbina > 0.88 && s.starter < 0.05 && s.vivo === 1 && s.tipo === 0, numeri(s, 'starter', 'turbina', 'giri'));

    await sim(() => window.__sim.vola('seahawk', { x: 200, z: -600, altezza: 120, prua: 0 }));
    await sim(() => window.__sim.comandi({ su: 0, gira: 0, avanti: 1, destra: 0 }));
    const dritto = await massimi(12);
    verifica('più va veloce più sente l’aria e lo sforzo', dritto.aria > 35 && dritto.sforzo > 0.35 && dritto.schiocco < 0.4, numeri(dritto, 'aria', 'sforzo', 'schiocco'));
    await sim(() => window.__sim.comandi({ su: 0, gira: 0, avanti: 0.6, destra: 1 }));
    const curva = await massimi(6);
    verifica('in virata le pale schioccano', curva.schiocco > 0.5, numeri(curva, 'schiocco', 'aria', 'spinta'));
    await sim(() => window.__sim.comandi({ su: -0.5, gira: 0, avanti: 0.3, destra: 0 }));
    verifica('anche scendendo', (await massimi(6)).schiocco > 0.5);

    await sim(() => { const x = window.__sim; x.vola('seahawk', { x: 0, z: -80, altezza: 25, prua: 0 }); x.inquadra('abitacolo'); });
    await vivi(1.5);
    s = await o.stato();
    verifica('in abitacolo è ovattato', s.dentro === 1 && s.aperto < 0.1 && s.distanza < 6, numeri(s, 'dentro', 'aperto', 'distanza'));
    await sim(() => (window.__sim.gioco.elicotteri.get('seahawk').impianti.portellone.meta = 1));
    const porta = await massimi(6);
    s = await o.stato();
    verifica('col portellone aperto torna il rumore, e il motorino si sente', s.aperto > 0.9 && porta.motorino > 60 && s.motorino === 0 && s.suonati.includes('fineCorsa'), numeri({ ...s, m: porta.motorino }, 'aperto', 'motorino', 'm'));

    await sim(() => { const x = window.__sim; x.inquadra('esterna'); x.corda({ appendi: 'cassa', cala: 10 }); });
    await vivi(2);
    s = await o.stato();
    verifica('il carico tira la corda', s.tiro > 0.02, numeri(s, 'tiro', 'cigola'));
    await sim(() => window.__sim.corda({ muovi: 1 }));
    const giu = await massimi(1.5);
    verifica('il tamburo gira e si sente', Math.abs(giu.verricello) > 0.2, numeri(giu, 'verricello'));
    await sim(() => { window.__sim.corda({ muovi: 0 }); window.__sim.corda({ sgancia: true }); });
    await vivi(5);
    s = await o.stato();
    verifica('sgancio e urto a terra', s.suonati.includes('sgancio') && ['legno', 'metallo', 'sordo'].some((x) => s.suonati.includes(x)), s.suonati.join(' '));

    // --- luoghi
    const posti = await sim(() => window.__sim.luoghi);
    const luoghi = Object.fromEntries(['faro', 'Paese', 'Rifugio'].map((n) => [n.toLowerCase(), posti.find((l) => l.nome.includes(n))]));
    const vai = async (l, dy = 30) => { await sim(([q, h]) => window.__sim.vola('seahawk', { x: q.x + 40, z: q.z + 40, altezza: h, prua: 0, mappa: true }), [l, dy]); await vivi(4); return o.stato(); };
    s = await vai(luoghi.faro);
    verifica('al faro: onde, gabbiani, vento', s.riva > 0.3 && s.gabbiani > 0.2 && s.fischia > 0.2, numeri(s, 'riva', 'gabbiani', 'fischia', 'paese'));
    // la frase aspetta il suo turno se c'è un avviso o un suggerimento
    let frase = '';
    for (let t = 0; t < 12 && !/Faro/.test(frase); t += 0.5) { await vivi(0.5); frase = await testi(); }
    verifica('il faro chiama alla radio', /Faro/.test(frase), frase);
    await foto('radio');
    s = await vai(luoghi.paese);
    verifica('al paese: gente, niente onde forti', s.paese > 0.4 && s.riva < 0.6, numeri(s, 'paese', 'riva', 'bosco'));
    s = await vai(luoghi.rifugio);
    verifica('al rifugio il vento fischia', s.fischia > 0.5 && s.paese < 0.05 && s.riva < 0.05, numeri(s, 'fischia', 'paese', 'riva'));
    await sim(() => { window.__sim.imposta({ meteo: 'pioggia', ora: 23 }); window.__sim.vola('seahawk', { x: 0, z: 0, altezza: 12, prua: 0 }); window.__sim.inquadra('abitacolo'); });
    await vivi(6);
    s = await o.stato();
    verifica('pioggia sulla fusoliera', s.gocce > 0.6 && s.pioggia > 0.6, numeri(s, 'gocce', 'pioggia', 'notte'));
    await sim(() => { window.__sim.imposta({ meteo: 'sereno', ora: 23 }); window.__sim.inquadra('esterna'); });
    await vivi(8, 10);
    s = await o.stato();
    verifica('di notte si sentono i grilli, non i gabbiani', s.notte > 0.1 && s.gabbiani < 0.02, numeri(s, 'notte', 'gabbiani'));

    // --- avvisi
    // contro la parete più ripida che c'è tra ovest e la cima, a 40 m dal suolo e a tutta velocità
    await sim(async (l) => {
      const x = window.__sim;
      const h = (q) => x.gioco.rilievo.altezza(q, l.z);
      let da = l.x - 1500;
      for (let q = da; q < l.x; q += 20) if (h(q + 180) - h(q) > h(da + 180) - h(da)) da = q;
      x.imposta({ ora: 12 });
      await x.vola('seahawk', { x: da, z: l.z, altezza: 40, prua: 90, mappa: true });
      x.gioco.sessione.volo.corpo.setLinvel({ x: 52, y: 0, z: 0 }, true);
      x.comandi({ su: 0, gira: 0, avanti: 1, destra: 0 });
    }, posti.find((l) => l.nome === 'Cima'));
    let detto = '';
    for (let t = 0; t < 4 && !/Terreno/.test(detto); t += 0.2) { await vivi(0.2); detto = await testi(); }
    verifica('andando contro il monte avvisa in tempo', /Terreno davanti/.test(detto) && (await o.stato()).suonati.slice(-3).includes('terreno') && !(await sim(() => window.__sim.stato().volo.distrutto)), detto);
    await sim(async () => { const x = window.__sim; await x.vola('ch47', { x: 0, z: -100, altezza: 80, prua: 0 }); x.comandi({ su: 0, gira: 0, avanti: 0, destra: 0 }); });
    await vivi(1.5);
    s = await o.stato();
    verifica('il Chinook ha la sua voce e due rotori a distanze diverse', s.tipo === 1 && Math.abs(s.dietro) > 1, numeri(s, 'tipo', 'dietro'));
    await sim(() => { window.__sim.gioco.sessione.volo.carburante = 60; });
    await vivi(2);
    s = await o.stato();
    verifica('carburante quasi finito: scritta e campanello', /Carburante/.test(await testi()) && s.suonati.includes('carburante'), await testi());
    await sim(() => { window.__sim.gioco.sessione.volo.motore.spegni(); });
    await vivi(2.5);
    s = await o.stato();
    verifica('motori spenti in volo: suono dei giri bassi', s.suonati.includes('giriBassi') && /Motori spenti/.test(await testi()), await testi());
    await p.getByRole('button', { name: 'Pausa', exact: true }).tap();
    await vivi(0.1);
    verifica('in pausa elicottero ed effetti tacciono', (await o.stato()).vivo === 0);
    verifica('nessun errore in console', b.errori.length === 0, b.errori.join(' | '));
  } finally {
    await b.chiudi();
  }
}

const prove = { menu: provaMenu, missioni: provaMissioni, scritte: provaScritte, salvataggio: provaSalvataggio, volo: provaVolo, scelte: provaScelte, impianti: provaImpianti, rampa: provaRampa, corda: provaCorda, soccorso: provaSoccorso, mappa: provaMappa, tempo: provaTempo, suoni: provaSuoni, ascolto: provaAscolto };
const ignote = solo.filter((n) => !prove[n]);
if (ignote.length) throw new Error(`parti sconosciute: ${ignote.join(', ')}`);
// due browser alla volta: di più si rallentano a vicenda
const coda = Object.entries(prove).filter(([n]) => !solo.length || solo.includes(n));
const fatte = coda.map(([n]) => n).join(', ');
const fila = async () => {
  for (let x = coda.shift(); x; x = coda.shift()) await x[1]().catch((e) => (esiti.push(false), console.log(`NO  ${x[0]}: ${e.message}`)));
};
await Promise.all([fila(), fila()]);
console.log(`${esiti.filter(Boolean).length} su ${esiti.length} (${fatte})`);
if (esiti.includes(false)) process.exitCode = 1;
