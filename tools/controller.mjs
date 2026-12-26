// Gioca con un controller finto (al posto di navigator.getGamepads) e controlla che tutto si possa fare senza toccare lo schermo.
// Uso: npm run build && node tools/controller.mjs [cartella] [classico | simulatore | menu | mezzi | pannelli | focus | muto | tempo | suoni | missioni | prova]
// Senza nome le parti vanno a due a due: circa un minuto e mezzo. `prova` dura 60 secondi veri.
import { mkdirSync } from 'node:fs';
import { AZIONI, ID_AZIONI, TOCCO } from '../src/input/azioni.ts';
import { apri } from './browser.mjs';

const cartella = process.argv[2] ?? 'foto';
mkdirSync(cartella, { recursive: true });
const solo = process.argv.slice(3);
const esiti = [];
const TASTI = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'Su', 'Giu', 'Sinistra', 'Destra'];

async function banco(titolo, { visibile = true, schermo } = {}) {
  const b = await apri({ webgpu: false, ...(schermo && { schermo }) });
  const p = b.pagina;
  await p.addInitScript((si) => {
    window.__pad = { tasti: Array(17).fill(0), assi: [0, 0, 0, 0], collegato: si, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', mapping: 'standard' };
    // come quello vero: ogni lettura dà un oggetto nuovo, e scollegato lascia un posto vuoto
    // il nome di una voce, senza le note che ha accanto ("0 di 9 ★")
    window.__testo = (e) => e.getAttribute('aria-label') ?? (e.matches('.voce') ? e.firstChild.textContent : e.matches('.missione') ? e.querySelector('b').textContent : e.textContent);
    Navigator.prototype.getGamepads = () => {
      const x = window.__pad;
      return [x.collegato ? { index: 0, id: x.id, mapping: x.mapping, connected: true, axes: [...x.assi], buttons: x.tasti.map((v) => ({ pressed: v > 0.1, touched: v > 0, value: v })) } : null, null, null, null];
    };
  }, visibile);
  const cdp = await p.context().newCDPSession(p);
  const inizio = performance.now();
  const vivi = (secondi, fps = 60) => p.evaluate(([s, f]) => window.__sim.vivi(s, { fps: f, disegna: false }), [secondi, fps]);
  const metti = (cosa) => p.evaluate((c) => {
    const x = window.__pad;
    for (const [i, v] of Object.entries(c.tasti ?? {})) x.tasti[i] = v;
    if (c.assi) Object.assign(x.assi, c.assi);
    for (const k of ['collegato', 'id', 'mapping']) if (k in c) x[k] = c[k];
  }, cosa);
  const banco = {
    b, p, vivi, metti,
    verifica: (nome, ok, extra = '') => { esiti.push(!!ok); console.log(ok ? 'ok ' : 'NO ', `${titolo} ${((performance.now() - inizio) / 1000).toFixed(0)} s: ${nome}`, ok ? '' : extra); },
    foto: async (n) => {
      // le dissolvenze sono a tempo vero
      await p.waitForTimeout(350);
      await p.evaluate(() => window.__sim.disegna());
      await p.screenshot({ path: `${cartella}/pad_${n}.jpg`, type: 'jpeg', quality: 88 });
    },
    giu: (t, v = 1) => metti({ tasti: { [TASTI.indexOf(t)]: v } }),
    su: (t) => metti({ tasti: { [TASTI.indexOf(t)]: 0 } }),
    /** Levette come le sente la mano: destra e su positivi. */
    sinistra: (x, y) => metti({ assi: { 0: x, 1: -y } }),
    destra: (x, y) => metti({ assi: { 2: x, 3: -y } }),
    premi: async (t, secondi = 0.08) => {
      await banco.giu(t);
      await vivi(secondi);
      await banco.su(t);
      await vivi(0.05);
    },
    dito: (tipo, punti) => cdp.send('Input.dispatchTouchEvent', { type: tipo, touchPoints: punti.map(([x, y], id) => ({ x, y, id })) }),
    tocca: (nome) => p.getByRole('button', { name: nome, exact: true }).first().tap(),
    scelto: () => p.evaluate(() => { const e = document.querySelector('.scelto'); return e && window.__testo(e); }),
    /** Sposta la selezione fino alla voce voluta, come farebbe una persona: solo con la croce. */
    vaiA: async (nome) => {
      const dove = () => p.evaluate((n) => {
        const testo = window.__testo;
        const vive = [...document.querySelectorAll('button, input[type=range], a[href], .maniglia')].filter((e) => e.getClientRects().length);
        const s = document.querySelector('.scelto');
        const m = vive.filter((e) => testo(e) === n).at(-1);
        if (!m) return { manca: vive.map(testo) };
        const c = (r) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
        const [a, b] = [c((s ?? document.body).getBoundingClientRect()), c(m.getBoundingClientRect())];
        return { li: s === m, dx: b[0] - a[0], dy: b[1] - a[1], range: s?.type === 'range', ora: s && testo(s) };
      }, nome);
      const visti = new Map();
      for (let i = 0; i < 60; i++) {
        const d = await dove();
        if (d.manca) throw new Error(`${titolo}: "${nome}" non c'è tra ${d.manca.join(' | ')}`);
        if (d.li) return;
        const versi = [];
        if (Math.abs(d.dy) > 12) versi.push(d.dy > 0 ? 'Giu' : 'Su');
        if (Math.abs(d.dx) > 12 && !d.range) versi.push(d.dx > 0 ? 'Destra' : 'Sinistra');
        // da una voce già vista si prova un'altra strada
        const n = visti.get(d.ora) ?? 0;
        visti.set(d.ora, n + 1);
        const tutti = [...versi, ...['Giu', 'Destra', 'Su', 'Sinistra'].filter((v) => !versi.includes(v) && !(d.range && (v === 'Destra' || v === 'Sinistra')))];
        await banco.premi(tutti[n % tutti.length], 0.03);
      }
      throw new Error(`${titolo}: con la croce non si arriva a "${nome}" (fermo su "${await banco.scelto()}")`);
    },
    scegli: async (nome) => { await banco.vaiA(nome); await banco.premi('A', 0.05); },
    /** Dal menu al volo libero con l'elicottero scelto. */
    vola: async (nome) => { await banco.scegli('Volo libero'); await vivi(0.05); await banco.scegli(nome); await banco.scegli(`Vola col ${nome}`); },
    volo: () => p.evaluate(() => {
      const g = window.__sim.gioco;
      const s = g.sessione;
      if (!s) return null;
      const i = s.elicottero.impianti;
      const c = document.body.classList;
      return {
        ...window.__sim.stato().volo,
        impianti: { portellone: i.portellone.meta, porta: i.porta.meta, pieghe: i.pieghe.meta, luci: i.luci, faro: i.faro, mira: { ...i.mira } },
        scelte: { ...g.impostazioni }, rallenta: g.rallenta, zoom: s.telecamere.dito.zoom, giro: s.telecamere.dito.giro, alto: s.telecamere.dito.alto,
        verricello: !!s.operazioni.soccorso?.vuole, comandoCorda: s.operazioni.corda.comando,
        stati: document.querySelector('.stati')?.textContent, messaggio: document.querySelector('.messaggio[role=status]')?.textContent,
        cerchio: !document.querySelector('.cerchio')?.hidden, ruota: !document.querySelector('.ruota-azioni')?.hidden, classi: [...c],
        grande: document.querySelector('.riquadro')?.classList.contains('grande'), pausa: !!document.querySelector('.pausa'), collettivoHud: !document.querySelector('.collettivo-hud')?.hidden,
      };
    }),
    /** Apre la ruota, punta una voce e rilascia. */
    ruota: async (nome, { tasto = 'View', annulla = false } = {}) => {
      await banco.giu(tasto);
      await vivi(0.45);
      const voci = await p.$$eval('.spicchio', (x) => x.map((e) => ({ nome: e.textContent, spento: e.getAttribute('aria-disabled') === 'true' })));
      const i = voci.findIndex((v) => v.nome === nome);
      if (i < 0) throw new Error(`${titolo}: nella ruota manca "${nome}": ${voci.map((v) => v.nome)}`);
      const giro = (i / voci.length) * 2 * Math.PI;
      await banco.destra(Math.sin(giro), Math.cos(giro));
      await vivi(0.1);
      const mozzo = await p.$eval('.mozzo', (x) => x.innerText);
      const lento = (await banco.volo()).rallenta;
      if (annulla) await banco.premi('B', 0.05);
      await banco.su(tasto);
      await vivi(0.05);
      await banco.destra(0, 0);
      await vivi(0.05);
      return { voci, spento: voci[i].spento, mozzo, lento };
    },
    finito: () => banco.verifica('nessun errore in console', b.errori.length === 0, b.errori.join(' | ')),
  };
  return banco;
}

/** Con il tasto giù finché la condizione non è vera, al massimo per tot secondi di gioco. */
const finche = async (k, vera, secondi) => {
  for (let t = 0; t < secondi; t += 0.25) {
    if (vera(await k.volo())) return true;
    await k.vivi(0.25, 30);
  }
  return vera(await k.volo());
};

/** Dal menu iniziale all'atterraggio con lo schema Classico, sul Seahawk: tutti i tasti e tutta la ruota. */
async function provaClassico() {
  const k = await banco('classico');
  const { p, verifica, volo, vivi, premi, giu, su, sinistra, destra, foto, ruota } = k;
  try {
    await k.b.vai('');
    await vivi(0.1);
    await premi('X');
    verifica('in vetrina il controller sceglie subito "Volo libero"', (await k.scelto()) === 'Volo libero', await k.scelto());
    await foto('vetrina');
    await k.vola('Seahawk');
    await p.waitForFunction(() => window.__sim.gioco.sessione && !document.body.classList.contains('in-partenza'), null, { timeout: 60_000 });
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.6 }));
    await vivi(0.3);
    let v = await volo();
    verifica('A porta in volo, senza leve a schermo', v.elicottero === 'seahawk' && v.classi.includes('con-controller') && !(await p.locator('.volo .hovering').isVisible()));

    // a terra: impianti e motore
    await premi('Sinistra');
    v = await volo();
    verifica('croce sinistra breve: luci', v.impianti.luci && !v.impianti.faro);
    await premi('Sinistra', 0.75);
    v = await volo();
    verifica('croce sinistra tenuta: faro', v.impianti.faro && v.impianti.luci);
    await premi('X');
    verifica('X breve: portellone', (await volo()).impianti.portellone === 1);
    const primaMotore = (await volo()).motore;
    await giu('Y');
    await vivi(0.6);
    v = await volo();
    verifica('Y tenuto: il cerchio si riempie', v.cerchio && v.motore === primaMotore);
    await foto('cerchio');
    await su('Y');
    await vivi(0.05);
    v = await volo();
    verifica('lasciato prima, si annulla e non fa nemmeno la funzione breve', !v.cerchio && v.motore === primaMotore && !v.comandi.hovering);
    if (primaMotore === 'spento') await premi('Y', 1.1);
    verifica('motori accesi', await finche(k, (x) => x.motore === 'acceso', 12), (await volo()).motore);
    await premi('Y', 1.1);
    verifica('Y tenuto 1 s: a terra i motori si spengono', !['acceso', 'avviamento'].includes((await volo()).motore));
    await finche(k, (x) => x.giri < 0.01, 90);
    await premi('Destra', 1.1);
    verifica('croce destra tenuta: ripiega pale e coda', (await volo()).impianti.pieghe === 1, (await volo()).messaggio);
    await vivi(1);
    await premi('Destra', 1.1);
    verifica('e le riapre', (await volo()).impianti.pieghe === 0);
    // ruota: voci spente con il motivo
    let r = await ruota('Fai scendere la persona');
    verifica('ruota: le voci non disponibili sono grigie e dicono perché', r.spento && /Nessuno a bordo/.test(r.mozzo), r.mozzo);
    verifica('ruota aperta: il gioco va al 20%', Math.abs(r.lento - 0.2) < 1e-6 && (await volo()).rallenta === 1, r.lento);
    await p.evaluate(() => (window.__sim.gioco.sessione.volo.carburante = 200));
    await ruota('Rifornimento');
    verifica('ruota: rifornimento', (await volo()).carburante > 1000, (await volo()).messaggio);
    await p.evaluate(() => { const s = window.__sim.gioco.sessione; s.elicottero.impianti.pieghe.subito(0); });
    await premi('Y', 1.1);
    await finche(k, (x) => x.motore === 'acceso' && x.giri > 0.98, 40);

    // decollo e assetto
    await giu('RT', 0.9);
    verifica('RT: sale', await finche(k, (x) => x.altezza > 7, 12), JSON.stringify((await volo()).comandi));
    await su('RT');
    await vivi(3, 30);
    v = await volo();
    verifica('grilletti lasciati: comando a zero esatto e quota ferma', v.comandi.su === 0 && Math.abs(v.velocita[1]) < 0.1, `${v.comandi.su} ${v.velocita[1]}`);
    await giu('LB');
    await vivi(0.3);
    const aSinistra = (await volo()).comandi.gira;
    await su('LB');
    await vivi(0.3);
    await giu('RB');
    await vivi(0.3);
    v = await volo();
    verifica('LB e RB: ruota', aSinistra === -1 && v.comandi.gira === 1, `${aSinistra} ${v.comandi.gira}`);
    await su('RB');
    await vivi(0.2);
    verifica('rotazione lasciata: zero esatto', (await volo()).comandi.gira === 0);
    await sinistra(0, 0.6);
    await vivi(1, 30);
    v = await volo();
    verifica('levetta sinistra: inclina in avanti, con la curva dolce', v.comandi.avanti > 0.2 && v.comandi.avanti < 0.6 && v.comandi.destra === 0, JSON.stringify(v.comandi));
    // levetta un po' difettosa: non torna proprio al centro
    await k.metti({ assi: { 0: 0.06, 1: 0.05, 2: -0.05, 3: 0.04 } });
    await vivi(9, 30);
    const da = await volo();
    await vivi(4, 30);
    v = await volo();
    verifica('levette ferme, anche se difettose: si ferma e tiene la quota', v.comandi.avanti === 0 && Math.hypot(v.velocita[0], v.velocita[2]) < 0.25 && Math.abs(v.posizione[1] - da.posizione[1]) < 0.15, `${v.velocita} ${v.posizione[1] - da.posizione[1]}`);
    verifica('levetta destra difettosa: la telecamera non scivola', v.giro === da.giro);
    await premi('Y');
    v = await volo();
    verifica('Y breve: hovering, scritto a schermo', v.comandi.hovering && /Hovering/.test(v.stati), v.stati);
    // hovering preciso: mezzo metro alla volta
    await sinistra(0, 0);
    await vivi(2, 30);
    const h0 = await volo();
    await sinistra(0.42, 0);
    await vivi(0.5);
    await sinistra(0, 0);
    await vivi(3, 30);
    v = await volo();
    const mosso = Math.hypot(v.posizione[0] - h0.posizione[0], v.posizione[2] - h0.posizione[2]);
    verifica('in hovering un tocco di levetta corregge meno di un metro', mosso > 0.08 && mosso < 1, `${mosso.toFixed(2)} m`);
    console.log(`    correzione in hovering: ${mosso.toFixed(2)} m`);
    await foto('hovering');

    // telecamere
    await destra(0.8, 0);
    await vivi(0.4);
    await destra(0, 0);
    v = await volo();
    verifica('levetta destra: gira la telecamera', Math.abs(v.giro) > 0.2, v.giro);
    await giu('R3');
    await vivi(0.45);
    const z0 = (await volo()).zoom;
    await destra(0, 0.9);
    await vivi(0.5);
    const z1 = await volo();
    await su('R3');
    await vivi(0.1);
    verifica('R3 tenuto e levetta: zoom, senza girare', z1.zoom < z0 * 0.8 || z1.zoom > z0 * 1.2, `${z0} ${z1.zoom}`);
    verifica('lasciando R3 non cambia telecamera né scivola', (await volo()).telecamera === 'esterna' && Math.abs((await volo()).alto - z1.alto) < 1e-9);
    await destra(0, 0);
    await vivi(0.05);
    await ruota('Ricentra la telecamera');
    await vivi(1.5);
    verifica('ruota: ricentra la telecamera', Math.abs((await volo()).giro) < 0.01 && Math.abs((await volo()).zoom - 1) < 0.02);
    const viste = [];
    for (let i = 0; i < 5; i++) { await premi('R3'); viste.push((await volo()).telecamera); }
    verifica('R3 breve: passa tutte le telecamere e torna', viste.join() === 'abitacolo,gancio,portellone,cinematica,esterna', viste.join());
    await premi('L3');
    await sinistra(0, 1);
    await vivi(0.2);
    const fini = await volo();
    await sinistra(0, 0);
    await premi('L3');
    verifica('L3: comandi fini', /Comandi fini/.test(fini.stati) && !/Comandi fini/.test((await volo()).stati), fini.stati);

    // corda e gancio
    await premi('B');
    const senza = (await volo()).scelte.riquadro;
    await premi('B');
    verifica('B breve: vista dal gancio sì e no', senza === false && (await volo()).scelte.riquadro === true);
    await giu('Giu');
    await vivi(0.2);
    const lenta = (await volo()).comandoCorda;
    await vivi(1);
    const veloce = (await volo()).comandoCorda;
    await su('Giu');
    await vivi(1.5);
    v = await volo();
    verifica('croce giù: la corda parte lenta e poi accelera', lenta > 0.2 && lenta < 0.5 && veloce === 1 && v.corda.lunghezza > 1, `${lenta} ${veloce} ${v.corda.lunghezza}`);
    const lunga = v.corda.lunghezza;
    await premi('Su', 0.8);
    await vivi(0.5);
    verifica('croce su: la corda rientra', (await volo()).corda.lunghezza < lunga - 0.2);
    await ruota('Ingrandisci la vista dal gancio');
    const grande = (await volo()).grande;
    await ruota('Ingrandisci la vista dal gancio');
    verifica('ruota: ingrandisce la vista dal gancio', grande && !(await volo()).grande);
    // un oggetto sotto il gancio: A aggancia e sgancia subito
    await p.evaluate(() => {
      const s = window.__sim.gioco.sessione;
      const { x, z } = s.volo.adesso.posizione;
      s.volo.riparti({ x, z, altezza: 14, prua: 0 });
      s.volo.comandi.hovering = true;
    });
    await vivi(0.5);
    await p.evaluate(() => { const s = window.__sim; const q = s.gioco.sessione.volo.adesso.posizione; s.corda({ cala: 9.5 }); s.corda({ metti: { id: 'cassa', x: q.x, z: q.z, mappa: true } }); });
    const vicina = await (async () => {
      await giu('Giu', 1);
      for (let i = 0; i < 30; i++) { await vivi(0.15); if ((await volo()).corda.vicino) return true; }
      return false;
    })();
    await su('Giu');
    await vivi(0.2);
    verifica('il gancio trova la cassa', vicina, JSON.stringify((await volo()).corda));
    await foto('aggancia');
    await premi('A', 0.03);
    verifica('A: aggancia', await finche(k, (x) => x.corda.carico, 3), (await volo()).messaggio);
    await giu('RT');
    await finche(k, (x) => x.corda.altezza > 2, 8);
    await su('RT');
    await vivi(1);
    await foto('carico');
    await giu('A');
    await vivi(0.05);
    const subito = await volo();
    await su('A');
    verifica('A: in volo sgancia subito, alla pressione', !subito.corda.carico, subito.messaggio);
    await p.evaluate(() => window.__sim.corda({ appendi: 'cassa', cala: 8 }));
    await vivi(0.5);
    await premi('B', 0.5);
    const ancora = (await volo()).corda.carico;
    await premi('B', 0.9);
    v = await volo();
    verifica('B tenuto 0,8 s: sgancio di emergenza, prima no', ancora && !v.corda.carico && v.scelte.riquadro === true);
    await vivi(2);
    await ruota('Rimetti a posto gli oggetti');
    verifica('ruota: rimette a posto gli oggetti', /loro posti/.test((await volo()).messaggio), (await volo()).messaggio);
    await premi('Destra');
    verifica('croce destra breve: verricello', (await volo()).verricello, (await volo()).messaggio);
    await vivi(1, 30);
    await premi('Destra');
    verifica('e di nuovo gancio', !(await volo()).verricello, (await volo()).messaggio);

    // il resto della ruota
    const m0 = (await volo()).impianti.mira.giro;
    await ruota('Orienta il faro');
    await destra(0.9, -0.6);
    await vivi(0.8);
    await foto('faro');
    v = await volo();
    await destra(0, 0);
    await premi('A');
    const dopo = await volo();
    verifica('ruota: orienta il faro con la levetta, A finisce', v.impianti.mira.giro > m0 + 10 && v.impianti.mira.alto < -5 && v.impianti.faro && !/faro/.test(dopo.stati) && dopo.corda.riposto === v.corda.riposto, JSON.stringify(v.impianti.mira));
    await ruota('Strumenti a schermo');
    const hud = (await volo()).scelte.hud;
    await ruota('Strumenti a schermo');
    await ruota('Strumenti a schermo');
    verifica('ruota: strumenti completi, minimi, spenti', hud === 'minimo' && (await volo()).scelte.hud === 'completo');
    r = await ruota('Assistita / Realistica', { annulla: true });
    verifica('ruota: B annulla', (await volo()).scelte.modalita === 'assistita' && (await volo()).scelte.riquadro === true);
    await giu('View');
    await vivi(0.45);
    await destra(0.6, 0.8);
    await vivi(0.05);
    await foto('ruota');
    await premi('B');
    await su('View');
    await destra(0, 0);
    await vivi(0.05);
    // la mappa: cursore, zoom, destinazione e chiusura
    const legenda = () => p.$eval('.legenda', (x) => (x.hidden ? '' : x.textContent));
    const mappa = () => p.$eval('.scheda-mappa b', (x) => x.textContent).catch(() => null);
    const meta = () => p.evaluate(() => window.__sim.gioco.sessione.destinazione);
    await premi('View');
    await vivi(0.2);
    verifica('View breve apre la mappa, e A non serve dove sei già', (await mappa()) === 'Tu, Seahawk' && !/destinazione/.test(await legenda()), `${await mappa()} ${await legenda()}`);
    await sinistra(-1, 0);
    await vivi(0.5);
    await sinistra(0, 0);
    await vivi(0.1);
    const mare = await mappa();
    await premi('A');
    const messa = await meta();
    await foto('mappa');
    verifica('mappa: la levetta muove il cursore e A mette la destinazione', mare === 'Punto sulla mappa' && messa?.x < 0 && /Togli la destinazione/.test(await legenda()), `${mare} ${JSON.stringify(messa)} ${await legenda()}`);
    await premi('A');
    await premi('RT', 0.5);
    await premi('LT', 0.5);
    await premi('B');
    await vivi(0.1);
    verifica('mappa: A la toglie, B chiude e il gioco riprende', (await mappa()) === null && !(await meta()) && !(await volo()).pausa && !(await p.evaluate(() => window.__sim.gioco.congelato)));
    await ruota('Assistita / Realistica');
    v = await volo();
    verifica('ruota: Realistica, con la leva del collettivo a schermo', v.scelte.modalita === 'realistica' && (v.collettivoHud || v.comandi.hovering));
    if (v.comandi.hovering) await premi('Y');
    const c0 = (await volo()).comandi.collettivo;
    await premi('RT', 0.4);
    const c1 = (await volo()).comandi.collettivo;
    await vivi(0.3);
    v = await volo();
    verifica('in Realistica RT muove il collettivo, che resta dov’è', c1 > c0 + 0.05 && v.comandi.collettivo === c1 && v.collettivoHud, `${c0} ${c1} ${v.comandi.collettivo}`);
    await foto('realistica');
    await premi('Y');
    await vivi(1);
    await premi('Y', 1.2);
    const nonAncora = (await volo()).motore;
    await premi('Y', 2.1);
    verifica('motori spenti in volo: solo in Realistica e dopo 2 secondi', nonAncora === 'acceso' && (await volo()).motore !== 'acceso', `${nonAncora} ${(await volo()).motore}`);
    await ruota('Riparti dalla base');
    await vivi(0.3);
    v = await volo();
    verifica('ruota: riparti dalla base', v.posato || v.altezza < 1, v.altezza);
    await ruota('Assistita / Realistica');
    await p.evaluate(() => window.__sim.gioco.sessione.accendi(true));
    await vivi(2, 30);
    await premi('X', 1.1);
    await vivi(0.3);
    verifica('X tenuto: cambia elicottero', (await volo()).elicottero === 'ch47', (await volo()).messaggio);
    await ruota('Porta anteriore');
    verifica('ruota: porta anteriore del Chinook', (await volo()).impianti.porta === 1);

    // decollo e atterraggio con il solo controller
    await finche(k, (x) => x.motore === 'acceso' && x.giri > 0.98, 40);
    if ((await volo()).motore !== 'acceso') { await premi('Y', 1.1); await finche(k, (x) => x.motore === 'acceso' && x.giri > 0.98, 40); }
    await giu('RT');
    await finche(k, (x) => x.altezza > 4, 12);
    await su('RT');
    await vivi(2, 30);
    await giu('LT', 0.75);
    verifica('LT: scende e atterra', await finche(k, (x) => x.posato, 25), (await volo()).altezza);
    await su('LT');
    await vivi(1, 30);
    v = await volo();
    verifica('elicottero intero', !v.distrutto, v.messaggio);
    await ruota('Elenco dei comandi');
    verifica('ruota: elenco dei comandi, col disegno', (await p.locator('.schema .disegno-controller').isVisible()) && (await volo()).congelato);
    await foto('comandi');
    await premi('B');
    await premi('B');
    verifica('B torna in volo', !(await volo()).congelato && !(await volo()).pausa);
    await premi('Menu');
    verifica('Menu: pausa', (await volo()).pausa && (await k.scelto()) === 'Riprendi', await k.scelto());
    await foto('pausa');
    await k.scegli('Torna al menu');
    verifica('dalla pausa si torna al menu', (await volo()) === null && (await p.getByRole('button', { name: 'Volo libero' }).isVisible()));
    k.finito();
  } finally {
    await k.b.chiudi();
  }
}

/** Schema Simulatore, sul Chinook: solo ciò che cambia, e lo scambio delle levette. */
async function provaSimulatore() {
  const k = await banco('simulatore');
  const { p, verifica, volo, vivi, premi, giu, su, sinistra, destra, foto, ruota } = k;
  try {
    await p.addInitScript(() => { if (!localStorage.getItem('elicotteri.controller')) localStorage.setItem('elicotteri.controller', JSON.stringify({ schema: 'simulatore' })); });
    await k.b.vai('heli=ch47&pos=1170,1960&alt=25');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.6 }));
    await premi('Su', 0.05);
    await sinistra(0, 0.7);
    await vivi(0.6);
    let v = await volo();
    verifica('levetta sinistra in su: sale senza ruotare', v.comandi.su > 0.2 && v.comandi.gira === 0 && v.comandi.avanti === 0, JSON.stringify(v.comandi));
    await sinistra(0.9, 0.05);
    await vivi(0.3);
    v = await volo();
    verifica('levetta sinistra ai lati: ruota senza salire', v.comandi.gira > 0.5 && v.comandi.su === 0, JSON.stringify(v.comandi));
    await sinistra(0, 0);
    await destra(0, 0.8);
    await vivi(0.3);
    v = await volo();
    verifica('levetta destra: inclina, la telecamera sta ferma', v.comandi.avanti > 0.3 && v.giro === 0, JSON.stringify(v.comandi));
    const pieno = v.comandi.avanti;
    await giu('RB');
    await vivi(0.2);
    v = await volo();
    verifica('RB tenuto: comandi fini al 40%', Math.abs(v.comandi.avanti / pieno - 0.4) < 0.01 && /Comandi fini/.test(v.stati), `${v.comandi.avanti / pieno} ${v.stati}`);
    await su('RB');
    await vivi(0.1);
    verifica('lasciato, finiscono', !/Comandi fini/.test((await volo()).stati));
    await destra(0, 0);
    await vivi(0.1);
    await giu('LB');
    await vivi(0.05);
    await destra(0.8, 0);
    await giu('RT', 0.8);
    await vivi(0.4);
    v = await volo();
    verifica('LB tenuto: levetta destra guarda, RT fa zoom, il volo resta fermo', Math.abs(v.giro) > 0.2 && Math.abs(v.zoom - 1) > 0.05 && v.comandi.avanti === 0 && v.comandi.destra === 0 && v.comandoCorda === 0, `${v.giro} ${v.zoom} ${JSON.stringify(v.comandi)}`);
    await su('LB');
    await vivi(0.2);
    v = await volo();
    verifica('lasciando LB nulla parte finché non torna al centro', v.comandi.destra === 0 && v.comandoCorda === 0);
    await su('RT');
    await destra(0, 0);
    await vivi(0.1);
    await giu('LT', 0.5);
    await vivi(0.3);
    const meta = (await volo()).comandoCorda;
    await giu('LT', 1);
    await vivi(0.3);
    v = await volo();
    verifica('LT allunga la corda in proporzione alla pressione', meta > 0.2 && meta < 0.8 && v.comandoCorda === 1, `${meta} ${v.comandoCorda}`);
    await su('LT');
    await vivi(1);
    const l0 = (await volo()).corda.lunghezza;
    await giu('RT', 1);
    await vivi(0.8);
    await su('RT');
    verifica('RT la accorcia', (await volo()).corda.lunghezza < l0, `${l0}`);
    await premi('Y');
    verifica('Y: hovering anche qui', (await volo()).comandi.hovering);
    await premi('L3');
    verifica('L3: comandi fini accesi', /Comandi fini/.test((await volo()).stati));
    await premi('L3');
    await premi('Sinistra');
    await premi('X');
    v = await volo();
    verifica('luci e rampa', v.impianti.luci && v.impianti.portellone === 1, v.messaggio);
    await premi('R3');
    verifica('R3: telecamera', (await volo()).telecamera === 'abitacolo');
    for (let i = 0; i < 4; i++) await premi('R3');
    // Cambia i tasti dalla pausa, con lo scambio
    await premi('Menu');
    await k.scegli('Impostazioni');
    await premi('RB');
    await premi('RB');
    verifica('Impostazioni: RB passa alla scheda Controller', await p.locator('.impostazioni .disegno-controller').isVisible());
    await foto('impostazioni_controller');
    await k.scegli('Cambia i tasti');
    await foto('cambia_tasti');
    await k.scegli('Hovering');
    verifica('chiede di premere il nuovo tasto', /Premi il nuovo tasto/.test(await p.locator('.cattura').innerText()));
    await premi('X', 0.05);
    verifica('se è già usato propone lo scambio', /serve già/.test(await p.locator('.cattura').innerText()));
    await foto('scambio');
    await premi('A', 0.05);
    const salvato = await p.evaluate(() => JSON.parse(localStorage.getItem('elicotteri.controller')));
    verifica('scambiati e salvati', salvato.schema === 'personale' && salvato.personale.base === 'simulatore' && salvato.personale.tasti.X.breve === 'hovering' && salvato.personale.tasti.Y.breve === 'portellone', JSON.stringify(salvato.personale?.tasti));
    await premi('B');
    await k.scegli('Normale');
    await premi('B');
    await premi('B');
    await premi('X');
    verifica('in volo X adesso spegne l’hovering', !(await volo()).comandi.hovering, (await volo()).messaggio);
    await premi('Menu');
    await k.scegli('Impostazioni');
    verifica('riaprendo le Impostazioni si riparte dalla stessa scheda', await p.locator('.impostazioni .disegno-controller').isVisible());
    await k.scegli('Ripristina');
    const torna = await p.evaluate(() => JSON.parse(localStorage.getItem('elicotteri.controller')));
    verifica('Ripristina rimette tutto', torna.schema === 'classico' && torna.personale === null);
    await k.scegli('Scambiate');
    await premi('B');
    await premi('B');
    await destra(0, 0.8);
    await vivi(0.3);
    v = await volo();
    verifica('levette scambiate: nel Classico inclina la destra', v.comandi.avanti > 0.2 && v.comandi.su === 0);
    await destra(0, 0);
    await vivi(0.1);
    // controller con una disposizione sconosciuta
    k.finito();
  } finally {
    await k.b.chiudi();
  }
}

/** Ogni schermata dei menu, solo con croce, levette, A e B. */
async function provaMenu() {
  const k = await banco('menu', { visibile: false });
  const { p, verifica, vivi, premi, giu, su, sinistra, destra, foto } = k;
  const aperta = (s) => p.locator(s).isVisible();
  /** La voce scelta è una sola, visibile e dentro lo schermo. */
  const evidente = () => p.evaluate(() => {
    const s = document.querySelectorAll('.scelto');
    if (s.length !== 1) return `scelte ${s.length}`;
    const r = s[0].getBoundingClientRect();
    return r.width > 0 && r.left >= -8 && r.top >= -8 && r.right <= innerWidth + 8 && r.bottom <= innerHeight + 8 ? '' : `fuori: ${s[0].textContent} ${r.top} ${r.bottom}`;
  });
  try {
    await k.b.vai('');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.6 }));
    await vivi(0.1);
    verifica('senza controller invita a premere un tasto', await aperta('.invito-controller'));
    await foto('invito');
    await k.metti({ collegato: true });
    await k.giu('A');
    await vivi(0.3);
    verifica('la pressione che lo fa comparire non fa partire nulla', (await k.volo()) === null && !(await aperta('.invito-controller')));
    await su('A');
    await vivi(0.05);
    const vista = () => p.evaluate(() => window.__sim.stato().vista);
    const v0 = await vista();
    await premi('RB');
    await premi('RB');
    const v2 = await vista();
    await premi('LB');
    verifica('LB e RB cambiano elicottero in vetrina', v2 === 'ch47' && (await vista()) === 'entrambi', `${v0} ${v2} ${await vista()}`);
    const cam = () => p.evaluate(() => window.__sim.stato().camera);
    await premi('LB');
    await vivi(1.5);
    const c0 = await cam();
    await destra(0.8, 0);
    await vivi(0.6);
    await destra(0, 0);
    const c1 = await cam();
    await giu('RT');
    await vivi(0.5);
    await su('RT');
    const c2 = await cam();
    const lontano = (c) => Math.hypot(c[0] + 11, c[1] - 1.9, c[2]);
    verifica('levetta destra gira attorno, RT avvicina', Math.hypot(c1[0] - c0[0], c1[2] - c0[2]) > 3 && lontano(c2) < lontano(c1) * 0.85, `${c0} ${c1} ${c2}`);

    await k.scegli('Altro');
    await k.scegli('Parti mobili');
    await k.scegli('Rotore di coda');
    verifica('parti mobili: si sceglie una parte con la croce', (await aperta('.elenco-parti')) && (await k.scelto()) === 'Rotore di coda');
    await foto('parti');
    await premi('B');
    const chiuse = !(await aperta('.elenco-parti'));
    await premi('B');
    verifica('B chiude le parti, poi Altro', chiuse && !(await aperta('.altre')));

    await k.scegli('Comandi');
    verifica('Comandi: si apre sul controller', await aperta('.schema .disegno-controller'));
    const alto = () => p.$eval('.pagina', (x) => x.scrollTop);
    await destra(0, -1);
    await vivi(0.5);
    const giuUnPo = await alto();
    await foto('comandi_sotto');
    await destra(0, 0);
    await premi('RB');
    verifica('levetta destra scorre, RB cambia scheda', giuUnPo > 60 && /Tastiera/.test(await p.locator('.schema').innerText()), giuUnPo);
    await foto('comandi_dita');
    await premi('B');

    await k.scegli('Impostazioni');
    await foto('impostazioni');
    await k.vaiA('Sensibilità');
    const sens = () => p.evaluate(() => JSON.parse(localStorage.getItem('elicotteri.impostazioni') ?? '{}').sensibilita);
    await giu('Destra');
    await vivi(0.9);
    await su('Destra');
    verifica('tenendo premuto a destra il cursore scorre da solo, e resta salvato', (await sens()) > 1.15, await sens());
    await giu('Su');
    await vivi(1.2);
    await su('Su');
    verifica('tenendo premuto la selezione scorre da sola', !(await evidente()) && (await k.scelto()) !== 'Sensibilità', `${await evidente()} ${await k.scelto()}`);
    // nessuna voce irraggiungibile, in tutte le schede
    for (const scheda of ['Gioco', 'Suoni', 'Controller', 'Salvataggio']) {
      if (scheda !== 'Gioco') await premi('RB');
      const nomi = await p.$$eval('.corpo-scheda :is(button, input)', (x) => x.filter((e) => e.checkVisibility()).map((e) => e.getAttribute('aria-label') ?? e.textContent));
      let guai = '';
      for (const n of [...new Set(nomi)]) {
        await k.vaiA(n).catch((e) => (guai += e.message));
        guai += await evidente();
      }
      verifica(`Impostazioni, ${scheda}: con la croce si arriva a tutte le ${nomi.length} voci, sempre in vista`, !guai, guai);
    }
    // senza un dito il file si scarica, e Safari non apre la scelta dei file: va detto
    const [copia] = await Promise.all([p.waitForEvent('download', { timeout: 10_000 }), k.scegli('Esporta')]);
    verifica('Esporta funziona anche dal controller', /^elicotteri-.*\.json$/.test(copia.suggestedFilename()), copia.suggestedFilename());
    // qui Playwright fa credere al browser che ci sia stato un tocco: col controller in Safari non c'è
    await p.evaluate(() => Object.defineProperty(navigator, 'userActivation', { value: { isActive: false }, configurable: true }));
    await k.scegli('Importa');
    verifica('Importa chiede il dito che serve a Safari', /tocca Importa/.test(await p.locator('body').innerText()));
    await foto('impostazioni_salvataggio');
    await premi('LB');
    await foto('impostazioni_controller_sotto');
    await k.scegli('Prova del controller');
    await vivi(0.2);
    await p.waitForTimeout(100);
    await sinistra(0.07, 0.05);
    await giu('RT', 0.6);
    await giu('LB');
    await vivi(0.1);
    await p.waitForTimeout(120);
    const testo = await p.locator('.prova-controller').innerText();
    verifica('prova del controller: valori grezzi e dopo la zona morta', /0,07 ; 0,05 → 0,00 ; 0,00/.test(testo) && /0,60 → 0,6/.test(testo) && /Ruota a sinistra/.test(testo), testo);
    await foto('prova');
    const unaSola = await p.$eval('.prova-controller', (x) => [x.scrollHeight, x.clientHeight]);
    verifica('la prova sta in una schermata', unaSola[0] <= unaSola[1] + 1, unaSola.join(' / '));
    await sinistra(0, 0);
    await su('RT');
    await su('LB');
    await vivi(0.1);
    await giu('B');
    for (let i = 0; i < 25; i++) { await vivi(0.1); await p.waitForTimeout(100); if (!(await aperta('.prova-controller'))) break; }
    await su('B');
    verifica('tenendo B si esce dalla prova, e solo da quella', !(await aperta('.prova-controller')) && (await aperta('.impostazioni')));
    await vivi(0.1);
    await premi('LB');
    await premi('LB');
    await k.scegli('Sposta le leve');
    await foto('sposta');
    await k.vaiA('Leva destra');
    await destra(-0.8, 0);
    await vivi(0.4);
    await destra(0, 0);
    await k.scegli('Fatto');
    const posti = await p.evaluate(() => JSON.parse(localStorage.getItem('elicotteri.impostazioni')).posti);
    verifica('anche le leve a schermo si spostano col controller', posti.destra && posti.destra.x < 0.8, JSON.stringify(posti));
    await premi('Menu');
    verifica('Menu chiude la pagina', !(await aperta('.impostazioni')));

    await k.scegli('Altro');
    for (const [voce, pagina] of [['Le mie foto', '.album'], ['Diagnosi', '.diagnosi'], ['Crediti', '.crediti'], ['Prova del controller', '.prova-controller']]) {
      await k.scegli(voce);
      await p.waitForSelector(pagina, { timeout: 15_000 });
      await vivi(0.1);
      if (voce === 'Prova del controller') {
        await p.locator('.prova-controller').getByRole('button', { name: 'Chiudi' }).tap();
        await premi('X');
        continue;
      }
      const e = await evidente();
      if (voce === 'Crediti') {
        const prima = await k.scelto();
        for (let i = 0; i < 6; i++) await premi('Giu', 0.03);
        verifica('crediti: si scorrono i nomi', prima !== (await k.scelto()) && !(await evidente()), `${prima} ${await evidente()}`);
      }
      await foto(voce.replaceAll(' ', '_'));
      await premi('B');
      verifica(`${voce}: si apre, ha una voce scelta e B chiude`, !e && !(await aperta(pagina)), e);
      verifica(`e si riparte da "${voce}"`, (await k.scelto()) === voce, await k.scelto());
    }

    // un guasto: anche la schermata d'errore si usa col controller, a gioco fermo
    await p.evaluate(() => {
      window.__sim.gioco.inPausa = false;
      window.__sim.gioco.avanza = () => {};
      const s = document.createElement('section');
      s.className = 'guasto';
      s.innerHTML = '<h1>Prova di guasto</h1><button class="tasto primario">Riprova</button>';
      s.querySelector('button').onclick = () => (window.__riprovato = true);
      document.body.append(s);
    });
    // i tasti si leggono una volta per fotogramma, e qui un fotogramma può durare più di un tempo fisso
    const fotogrammi = (n) => p.evaluate((n) => new Promise((fatto) => { const conta = () => (n-- > 0 ? requestAnimationFrame(conta) : fatto()); conta(); }), n);
    await p.waitForTimeout(700);
    await fotogrammi(2);
    await giu('A');
    await fotogrammi(3);
    await su('A');
    await fotogrammi(2);
    verifica('errore grave: A preme Riprova', await p.evaluate(() => window.__riprovato === true));
    k.finito();
  } finally {
    await k.b.chiudi();
  }
}

/** Dita e controller insieme, scollegamento, interruzioni, foto, controller non standard. */
async function provaMezzi() {
  const k = await banco('mezzi');
  const { p, verifica, volo, vivi, premi, giu, su, sinistra, destra, foto, ruota, dito } = k;
  const visibile = (s) => p.locator(s).isVisible();
  try {
    await k.b.vai('pos=1170,1960&alt=25');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.6 }));
    await vivi(0.3);
    verifica('si comincia con le leve a schermo', await visibile('.volo .hovering'));
    const consiglio = (await volo()).messaggio;
    await dito('touchStart', [[1030, 640]]);
    await dito('touchMove', [[1030, 580]]);
    await vivi(0.2);
    const colDito = (await volo()).comandi.avanti;
    await premi('Su');
    await p.waitForTimeout(400);
    let v = await volo();
    verifica('appena uso il controller le leve svaniscono, e il dito rimasto non comanda più', colDito > 0.05 && v.comandi.avanti === 0 && !(await visibile('.volo .hovering')) && !(await visibile('.angolo')), `${colDito} ${v.comandi.avanti}`);
    await dito('touchEnd', []);
    verifica('i suggerimenti mostrano i tasti', (await p.locator('.messaggio .glifo').count()) > 0 || !consiglio, `${consiglio} -> ${v.messaggio}`);
    await foto('schermo_pulito');
    await sinistra(0, 0.8);
    await vivi(0.3);
    await dito('touchStart', [[590, 400]]);
    await vivi(0.05);
    v = await volo();
    verifica('toccando lo schermo le leve tornano, e la levetta spinta non comanda finché c’è il dito', (await visibile('.volo .hovering')) && v.comandi.avanti === 0, v.comandi.avanti);
    await dito('touchEnd', []);
    await sinistra(0, 0);
    await vivi(0.1);

    // scollegamento in volo, con tutto premuto
    await sinistra(0, 1);
    await giu('RT');
    await vivi(0.4);
    const prima = await volo();
    await k.metti({ collegato: false });
    await vivi(0.05);
    v = await volo();
    verifica('scollegato in volo: gioco fermo, comandi a zero, avviso', prima.comandi.avanti > 0.5 && v.congelato && v.comandi.avanti === 0 && v.comandi.su === 0 && /Controller scollegato. Ricollegalo o tocca lo schermo/.test(await p.locator('.scollegato').innerText()), JSON.stringify(v.comandi));
    await foto('scollegato');
    const y0 = v.posizione.join();
    await vivi(1);
    verifica('resta fermo', (await volo()).posizione.join() === y0);
    await k.metti({ collegato: true });
    await vivi(0.1);
    verifica('ricollegato: "Premi A per continuare", e i tasti rimasti giù non fanno nulla', /Premi[\sA]+per continuare/.test(await p.locator('.scollegato').innerText()) && (await volo()).congelato, await p.locator('.scollegato').innerText());
    await foto('ricollegato');
    await premi('A');
    await vivi(0.1);
    v = await volo();
    verifica('A riprende, sempre senza muoversi finché non rilascio', !v.congelato && v.comandi.avanti === 0 && v.comandi.su === 0 && v.corda.lunghezza === prima.corda.lunghezza, JSON.stringify(v.comandi));
    await sinistra(0, 0);
    await su('RT');
    await vivi(0.05);
    await sinistra(0, 0.8);
    await vivi(0.3);
    verifica('rilasciati e ripresi, comandano di nuovo', (await volo()).comandi.avanti > 0.2);
    await k.metti({ collegato: false });
    await vivi(0.05);
    await dito('touchStart', [[590, 400]]);
    await dito('touchEnd', []);
    await vivi(0.05);
    verifica('oppure si tocca lo schermo e si continua con le dita', !(await volo()).congelato && (await visibile('.volo .hovering')));
    await sinistra(0, 0);
    await k.metti({ collegato: true });
    await vivi(0.05);

    // app in secondo piano con un tasto premuto
    await premi('L3');
    await premi('L3');
    await giu('RT');
    await vivi(0.3);
    await p.evaluate(() => {
      document.hasFocus = () => false;
      dispatchEvent(new Event('blur'));
    });
    await vivi(1.1);
    await p.evaluate(() => delete document.hasFocus);
    v = await volo();
    verifica('interruzione: pausa e comandi a zero', v.pausa && v.congelato && v.comandi.su === 0);
    await premi('B');
    await vivi(0.3);
    v = await volo();
    verifica('al ritorno il grilletto rimasto premuto non fa nulla', !v.pausa && v.comandi.su === 0, v.comandi.su);
    await su('RT');
    await vivi(0.05);
    await giu('RT');
    await vivi(0.2);
    verifica('finché non lo rilascio', (await volo()).comandi.su > 0.5);
    await su('RT');
    await vivi(0.1);

    // foto
    await ruota('Modalità foto');
    v = await volo();
    verifica('ruota: modalità foto, a gioco fermo', v.telecamera === 'foto' && v.congelato);
    const cam = () => p.evaluate(() => { const { position: a, quaternion: q, fov } = window.__sim.gioco.motore.camera; return { x: a.x, y: a.y, z: a.z, q: q.toArray(), fov }; });
    await vivi(0.05);
    const f0 = await cam();
    await sinistra(1, 0);
    await giu('RT');
    await vivi(0.6);
    await sinistra(0, 0);
    await su('RT');
    const f1 = await cam();
    await destra(0.6, 0.3);
    await giu('LB');
    await giu('Su');
    await vivi(0.4);
    await destra(0, 0);
    await su('LB');
    await su('Su');
    await vivi(0.05);
    const f2 = await cam();
    verifica('foto: sposta, sale, guarda, inclina, zoom', Math.hypot(f1.x - f0.x, f1.z - f0.z) > 2 && f1.y > f0.y + 1 && f2.fov < f1.fov - 3 && Math.abs(f2.q[2] - f1.q[2]) > 0.05 && f2.x === f1.x, `${JSON.stringify(f0)} ${JSON.stringify(f1)} ${JSON.stringify(f2)}`);
    await foto('modo_foto');
    await premi('X');
    await p.waitForTimeout(350);
    verifica('X nasconde ogni scritta', !(await visibile('.legenda')) && !(await visibile('.scatto')));
    await foto('foto_nuda');
    await premi('X');
    await giu('A');
    // un fotogramma solo, disegnato davvero: come nel gioco
    await p.evaluate(() => window.__sim.vivi(1 / 60));
    await su('A');
    await p.waitForSelector('.avviso', { timeout: 20_000 });
    verifica('A scatta e la foto resta nel gioco', /Foto salvata/.test(await p.locator('.avviso').innerText()), await p.locator('.avviso').innerText());
    await premi('B');
    v = await volo();
    verifica('B esce dalle foto e il volo riprende', v.telecamera === 'esterna' && !v.congelato);
    await premi('Menu');
    await p.waitForTimeout(150);
    await vivi(0.05);
    await k.scegli('Le mie foto');
    await p.waitForSelector('.album img', { timeout: 10_000 });
    await p.waitForFunction(() => document.querySelector('.album img').naturalWidth > 0);
    await vivi(0.05);
    verifica('la foto è in "Le mie foto", a piena risoluzione', (await p.$eval('.album img', (x) => x.naturalWidth)) === 2360);
    const luce = await p.$eval('.album img', (im) => {
      const c = Object.assign(document.createElement('canvas'), { width: 8, height: 8 }).getContext('2d');
      c.drawImage(im, 0, 0, 8, 8);
      return Math.min(...[0, 1, 2].map((k) => c.getImageData(0, 0, 8, 8).data.reduce((s, v, i) => s + (i % 4 === k ? v : 0), 0) / 64));
    });
    verifica('e non è nera', luce > 40, luce);
    await foto('album');
    await k.scegli('Elimina');
    const chiede = await p.locator('.album').innerText();
    await premi('A');
    await p.waitForFunction(() => !document.querySelector('.album img'), null, { timeout: 5000 });
    verifica('si elimina solo confermando', /Elimina davvero/.test(chiede));
    await vivi(0.05);
    await premi('B');
    await k.scegli('Riprendi');

    // Safari che usa A, B e croce per conto suo
    await premi('Menu');
    await giu('B');
    await vivi(0.05);
    const doppio = await p.evaluate(() => {
      const e = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', cancelable: true, bubbles: true });
      // il browser marca come veri solo i suoi eventi: qui basta sapere che la guardia è in cronologia
      return { stato: history.state?.elicotteri === true, prova: e.isTrusted };
    });
    await su('B');
    await vivi(0.1);
    verifica('una pagina di guardia assorbe l’"indietro" di Safari', doppio.stato);
    verifica('B ha chiuso la pausa una volta sola', !(await volo()).pausa);

    // controller con una disposizione sconosciuta
    await k.metti({ collegato: false });
    await vivi(0.05);
    await dito('touchStart', [[590, 400]]);
    await dito('touchEnd', []);
    await k.metti({ collegato: true, id: 'Controller strano', mapping: '' });
    await vivi(0.05);
    await premi('A');
    await vivi(0.05);
    verifica('disposizione non standard: parte la procedura guidata, a gioco fermo', (await visibile('.cattura')) && (await volo()).congelato);
    const { PASSI } = await import('../src/input/guidata.ts').catch(() => ({ PASSI: null }));
    await foto('guidata');
    // questo controller ha i tasti in ordine inverso
    const ordine = ['A', 'B', 'X', 'Y', 'LSx', 'LSy', 'RSx', 'RSy', 'LB', 'RB', 'LT', 'RT', 'Su', 'Giu', 'Sinistra', 'Destra', 'View', 'Menu', 'L3', 'R3'];
    if (PASSI) verifica('le domande sono quelle attese', PASSI.map((x) => x.voce).join() === ordine.join());
    const assi = { LSx: [3, 1], LSy: [2, 1], RSx: [1, 1], RSy: [0, 1] };
    // il tempo lo fa andare la prova: col mondo intero, senza scheda video, un fotogramma vero dura secondi
    const aspetta = async (cosa, i) => {
      for (let t = 0; t < 80; t++) {
        if (await p.evaluate(cosa, i)) return;
        await vivi(0.05);
      }
      throw new Error(`mezzi: la procedura guidata è ferma a "${await p.$eval('.cattura', (x) => x.innerText).catch(() => 'niente')}"`);
    };
    for (const voce of ordine) {
      const n = ordine.indexOf(voce);
      await aspetta((i) => document.querySelector('.cattura[data-pronta=true] .nota')?.textContent.startsWith(`${i + 1} di`), n);
      const cosa = assi[voce] ? { assi: { [assi[voce][0]]: assi[voce][1] } } : { tasti: { [15 - TASTI.indexOf(voce)]: 1 } };
      await k.metti(cosa);
      await aspetta((i) => document.querySelector('.cattura progress')?.value !== i, n);
      await k.metti(assi[voce] ? { assi: { [assi[voce][0]]: 0 } } : { tasti: { [15 - TASTI.indexOf(voce)]: 0 } });
    }
    await vivi(0.15);
    // B di questo controller (posto 14) chiude la pausa; poi la sua levetta sinistra in su inclina avanti
    await k.metti({ tasti: { 14: 1 } });
    await vivi(0.05);
    await k.metti({ tasti: { 14: 0 } });
    await vivi(0.05);
    await k.metti({ assi: { 2: 0.9 } });
    await vivi(0.3);
    v = await volo();
    verifica('imparato: B e levetta sinistra sono al loro posto', !v.pausa && v.comandi.avanti > 0.3 && v.comandi.destra === 0, JSON.stringify(v.comandi));
    k.finito();
  } finally {
    await k.b.chiudi();
  }
}

/** Ogni azione con un pulsante a schermo ce l'ha davvero: si raccolgono i pulsanti in tutte le situazioni in cui compaiono. */
async function provaPannelli() {
  const k = await banco('pannelli', { visibile: false });
  const { p, vivi, tocca, verifica } = k;
  const trovate = new Set();
  const raccogli = async () => { for (const a of await p.$$eval('[data-azione]', (x) => x.filter((e) => e.getClientRects().length).map((e) => e.dataset.azione))) trovate.add(a); };
  const pannello = async (prepara) => {
    await p.evaluate(prepara);
    await vivi(0.05);
    if (!(await p.$('.tendina'))) await tocca('Motore ed elicottero');
    await vivi(0.05);
    await raccogli();
  };
  try {
    await k.b.vai('');
    await tocca('Volo libero');
    await tocca('Vola col Seahawk');
    await p.waitForFunction(() => window.__sim.gioco.sessione && !document.body.classList.contains('in-partenza'), null, { timeout: 60_000 });
    await p.evaluate(async () => { window.__sim.imposta({ risoluzione: 0.5 }); await window.__sim.gioco.arruolata; });
    await vivi(1, 30);
    await pannello(() => { window.__sim.gioco.sessione.volo.carburante = 300; });
    await k.foto('pannello');
    const righe = await p.$eval('.tendina', (x) => [x.getBoundingClientRect().bottom, innerHeight]);
    verifica('il pannello sta tutto nello schermo', righe[0] <= righe[1], righe.join(' / '));
    await pannello(() => { const s = window.__sim.gioco.sessione; s.volo.motore.spegni(); for (let i = 0; i < 40 && !s.puoRipiegare; i++) window.__sim.vivi(2, { fps: 20, disegna: false }); });
    await pannello(() => { const s = window.__sim.gioco.sessione; s.operazioni.soccorso.prepara({ fuori: [], dentro: 1 }); });
    await pannello(() => { const s = window.__sim.gioco.sessione; s.operazioni.soccorso.prepara(null); window.__sim.corda({ metti: { id: 'cassa', x: 60, z: 60 } }); });
    await tocca('Luci');
    await raccogli();
    await tocca('Orienta il faro');
    await vivi(0.05);
    await k.dito('touchStart', [[590, 400]]);
    await k.dito('touchMove', [[690, 430]]);
    await k.dito('touchEnd', []);
    const mira = await p.evaluate(() => ({ ...window.__sim.gioco.sessione.elicottero.impianti.mira }));
    verifica('anche con un dito si orienta il faro', mira.giro > 2 && mira.alto < -0.5, JSON.stringify(mira));
    await tocca('Fatto');
    await tocca('Mappa');
    // il porto, a ovest dell'aeroporto
    await k.dito('touchStart', [[452, 296]]);
    await k.dito('touchEnd', []);
    await raccogli();
    await tocca('Chiudi');
    await tocca('Telecamera');
    await raccogli();
    await tocca('Foto');
    await vivi(0.05);
    await raccogli();
    await tocca('Nascondi');
    const nascosti = !(await p.locator('.scatto').isVisible());
    await k.dito('touchStart', [[590, 300]]);
    await k.dito('touchEnd', []);
    verifica('foto: Nascondi, e un tocco riporta i pulsanti', nascosti && (await p.locator('.scatto').isVisible()));
    const rollio = () => p.evaluate(() => window.__sim.gioco.sessione.telecamere.libera.rollio);
    await k.dito('touchStart', [[490, 400], [690, 400]]);
    for (let i = 1; i <= 8; i++) { const g = i * 0.07; await k.dito('touchMove', [[590 - 100 * Math.cos(g), 400 - 100 * Math.sin(g)], [590 + 100 * Math.cos(g), 400 + 100 * Math.sin(g)]]); }
    await k.dito('touchEnd', []);
    verifica('foto: girando due dita l’orizzonte si inclina', Math.abs(await rollio()) > 0.2, await rollio());
    await tocca('Esci');
    await p.evaluate(() => window.__sim.corda({ cala: 0.5 }));
    await vivi(0.1);
    await raccogli();
    await tocca('Pausa');
    await raccogli();
    await tocca('Impostazioni');
    await raccogli();
    await tocca('Chiudi');
    await tocca('Torna al menu');
    await vivi(0.05);
    await tocca('Volo libero');
    await tocca('Chinook');
    await tocca('Vola col Chinook');
    await p.waitForFunction(() => window.__sim.gioco.sessione?.attivo === 'ch47' && !document.body.classList.contains('in-partenza'), null, { timeout: 60_000 });
    await vivi(1, 30);
    await pannello(() => {});
    const mancano = ID_AZIONI.filter((a) => !AZIONI[a].futura && TOCCO[a] && 'pulsante' in TOCCO[a] && !trovate.has(a));
    verifica('ogni azione ha il suo pulsante a schermo', !mancano.length, `mancano ${mancano.join(', ')}`);
    k.finito();
  } finally {
    await k.b.chiudi();
  }
}

/**
 * Da iPadOS 26 il sistema usa i tasti del controller anche per conto suo: ogni pulsante può spostare il focus dalla pagina ai pulsanti di Safari.
 * Alla pagina arriva `blur` e `hasFocus()` resta falso finché non la si tocca. Chiedere il focus con `window.focus()` non serve (visto sull'iPad il 24 dicembre 2026).
 * Il controller può continuare a parlare (`muto: false`) o restare congelato all'ultimo valore (`muto: true`): il gioco deve reggere tutti e due i casi.
 */
async function provaFocus() {
  const k = await banco('focus', { visibile: false });
  const { p, verifica, volo, vivi, premi, giu, su, foto } = k;
  const safari = (muto) => p.evaluate((m) => {
    if (window.__safari) return void (window.__safari.muto = m);
    const s = (window.__safari = { focus: true, muto: m, visto: null });
    const vero = Navigator.prototype.getGamepads;
    Navigator.prototype.getGamepads = function () {
      if (s.focus || !s.muto || !s.visto) s.visto = vero.call(this);
      return s.visto;
    };
    document.hasFocus = () => s.focus;
    window.focus = () => {};
    addEventListener('click', () => {
      if (s.focus) return;
      s.focus = true;
      dispatchEvent(new Event('focus'));
    }, true);
  }, muto);
  /** Un pulsante premuto come sull'iPad: se la pagina ha il focus, lo perde a inizio corsa. */
  const schiaccia = async (t) => {
    await giu(t, 0.2);
    await vivi(0.03);
    await p.evaluate(() => {
      const s = window.__safari;
      if (!s.focus) return;
      s.focus = false;
      dispatchEvent(new Event('blur'));
    });
    await vivi(0.03);
    await giu(t, 1);
  };
  const lascia = async (t) => {
    await su(t);
    await vivi(0.1);
  };
  /** Un dito sullo sfondo della pagina: ridà il focus. */
  const ridai = () => p.evaluate(() => window.dispatchEvent(new MouseEvent('click', { detail: 1 })));
  try {
    await k.b.vai('heli=seahawk&pos=1130,1900&alt=40');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.6 }));
    await vivi(0.2);

    // il controller parla ancora: nessuna pausa, con nessun pulsante, né alla prima volta né dopo un tocco
    await safari(false);
    await p.evaluate(() => {
      window.__safari.focus = false;
      dispatchEvent(new Event('blur'));
    });
    await k.metti({ collegato: true });
    await giu('RT', 0.5);
    await vivi(1.5);
    verifica('partiti con un dito, il primo pulsante del controller non mette in pausa', !(await volo()).pausa);
    if ((await volo()).pausa) await k.tocca('Riprendi');
    await lascia('RT');
    await ridai();
    for (const [t, verso] of [['RT', 1], ['LT', -1], ['RT', 1], ['LT', -1]]) {
      const prima = (await volo()).altezza;
      await schiaccia(t);
      await vivi(2.5);
      const v = await volo();
      verifica(`${t} senza focus: niente pausa e l'elicottero ${verso > 0 ? 'sale' : 'scende'}`, !v.pausa && !v.congelato && v.comandi.su * verso > 0.9 && (v.altezza - prima) * verso > 1, JSON.stringify({ pausa: v.pausa, su: v.comandi.su, prima, dopo: v.altezza }));
      if (v.pausa) await k.tocca('Riprendi');
      await lascia(t);
      await vivi(1);
      await ridai();
    }
    const fermati = [];
    for (const t of TASTI.filter((x) => !['Menu', 'View', 'RT', 'LT'].includes(x))) {
      await schiaccia(t);
      // più del secondo di silenzio: anche un tasto tenuto fermo non deve allarmare
      await vivi(1.2);
      await lascia(t);
      await vivi(0.1);
      if ((await volo()).pausa) {
        fermati.push(t);
        await k.tocca('Riprendi');
      }
      await ridai();
    }
    verifica('nessun altro pulsante mette in pausa', !fermati.length, fermati.join(', '));
    await schiaccia('Menu');
    await vivi(0.08);
    await lascia('Menu');
    await vivi(0.1);
    verifica('Menu invece sì', (await volo()).pausa);
    await premi('B');
    await vivi(0.1);
    verifica('e B la toglie, sempre senza focus', !(await volo()).pausa);
    k.finito();
  } finally {
    await k.b.chiudi();
  }
}

/** Come sopra, ma il controller tace del tutto finché non si tocca la pagina: qui fermarsi è giusto, e va spiegato. */
async function provaMuto() {
  const k = await banco('muto');
  const { p, verifica, volo, vivi, premi, giu, su, foto } = k;
  try {
    await k.b.vai('heli=seahawk&pos=1130,1900&alt=40');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.6 }));
    await vivi(0.2);
    await p.evaluate(() => {
      const s = (window.__safari = { focus: true, muto: true, visto: null });
      const vero = Navigator.prototype.getGamepads;
      Navigator.prototype.getGamepads = function () {
        if (s.focus || !s.muto || !s.visto) s.visto = vero.call(this);
        return s.visto;
      };
      document.hasFocus = () => s.focus;
      window.focus = () => {};
      window.__ruba = () => {
        s.focus = false;
        dispatchEvent(new Event('blur'));
      };
      addEventListener('click', () => {
        if (s.focus) return;
        s.focus = true;
        dispatchEvent(new Event('focus'));
      }, true);
    });
    await giu('RT', 0.4);
    await vivi(0.05);
    await p.evaluate(() => window.__ruba());
    await vivi(0.5);
    verifica('mentre si aspetta di sentirlo il gioco va avanti', !(await volo()).pausa);
    await vivi(0.7);
    let v = await volo();
    const testo = (await p.locator('.pausa').innerText({ timeout: 2000 }).catch(() => '')).replace(/\s+/g, ' ');
    verifica('se tace: pausa, comandi a zero e spiegazione', v.pausa && v.comandi.su === 0 && /controller/.test(testo) && /tocca/i.test(testo) && /schermata Home/.test(testo), testo);
    await foto('focus_perso');
    await su('RT');
    await k.tocca('Riprendi');
    await vivi(0.1);
    await giu('RT');
    await vivi(0.4);
    v = await volo();
    verifica('un tocco su Riprendi e il controller comanda di nuovo', !v.pausa && v.comandi.su > 0.5, v.comandi.su);
    await su('RT');
    await vivi(0.2);

    // un tasto tenuto fermo sembra silenzio: appena si muove, la pausa se ne va da sola
    await giu('Giu');
    await vivi(0.05);
    await p.evaluate(() => { window.__safari.muto = false; window.__ruba(); });
    await vivi(1.3);
    const era = (await volo()).pausa;
    await su('Giu');
    await vivi(0.1);
    verifica('se torna a farsi sentire la pausa si toglie da sola', era && !(await volo()).pausa, `pausa prima ${era}`);
    await p.evaluate(() => { window.dispatchEvent(new MouseEvent('click', { detail: 1 })); });
    await vivi(0.1);

    // un tasto finto mandato dal sistema all'inizio della corsa del grilletto non mette in pausa
    await giu('LT', 0.2);
    await vivi(0.7);
    await p.keyboard.press('Escape');
    await vivi(0.05);
    verifica('Esc mandato da iPadOS mentre si tiene un grilletto non fa nulla', !(await volo()).pausa);
    await su('LT');
    await vivi(0.8);
    // la protezione dai doppioni conta secondi veri
    await p.waitForTimeout(600);
    await p.keyboard.press('Escape');
    await vivi(0.05);
    verifica('Esc della tastiera vera mette in pausa', (await volo()).pausa);
    k.finito();
  } finally {
    await k.b.chiudi();
  }
}

/** La prova di 60 secondi, lanciata e chiusa col controller: è l'unica schermata che dura davvero. */
async function provaProva() {
  const k = await banco('prova', { schermo: { width: 590, height: 410 } });
  try {
    await k.b.vai('');
    await k.vivi(0.1);
    await k.premi('X');
    await k.scegli('Altro');
    await k.scegli('Prova 60 s');
    // da qui in poi conta solo che arrivi in fondo: schermo minuscolo, perché disegna il processore
    await k.p.setViewportSize({ width: 295, height: 205 });
    await k.p.evaluate(() => window.__sim.pausa(false));
    await k.p.waitForSelector('.risultati', { timeout: 170_000 }).catch(async () => {
      throw new Error(`prova: ferma a "${await k.p.$eval('.stato-prova', (x) => x.textContent).catch(() => 'nessuna prova in corso')}"`);
    });
    await k.p.evaluate(() => window.__sim.pausa(true));
    await k.vivi(0.1);
    const s = await k.scelto();
    await k.premi('B');
    k.verifica('i risultati della prova si chiudono con B', s === 'Chiudi' && !(await k.p.$('.risultati')), s);
    k.finito();
  } finally {
    await k.b.chiudi();
  }
}

/** Ora e meteo dal menu e in volo, senza mai toccare lo schermo. */
async function provaSuoni() {
  const k = await banco('suoni');
  const { p, verifica, vivi, premi, scegli, vaiA, scelto, foto } = k;
  const audio = () => p.evaluate(() => window.__sim.audio());
  const titolo = () => p.evaluate(() => [...document.querySelectorAll('.pagina h1')].at(-1)?.textContent ?? null);
  const accesa = () => p.evaluate(() => [...document.querySelectorAll('.pagina .schede')].at(-1)?.querySelector('[aria-pressed=true]')?.textContent);
  try {
    await k.b.vai('heli=seahawk');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.5 }));
    await premi('A');
    await vivi(0.1);
    if (await p.evaluate(() => !!window.__sim.stato().volo)) throw new Error('il primo tasto ha fatto decollare');
    await scegli('Impostazioni');
    for (let i = 0; i < 4 && (await accesa()) !== 'Suoni'; i++) await premi('RB');
    verifica('LB e RB portano alla scheda Suoni', (await accesa()) === 'Suoni', await accesa());
    await vaiA('Volume generale');
    for (let i = 0; i < 4; i++) await premi('Sinistra');
    const v = await p.evaluate(() => window.__sim.gioco.impostazioni.volumi.generale);
    verifica('la croce abbassa il volume, un passo alla volta', v < 0.95 && v >= 0.7, v);
    for (let i = 0; i < 6; i++) await premi('Destra');
    await foto('suoni_volumi');
    await scegli('Ascolta i suoni');
    // l'audio parte un attimo dopo la pagina: con la macchina carica può volerci qualche secondo
    await p.waitForFunction(() => window.__sim.audio().inProva, null, { timeout: 8000 }).catch(() => {});
    verifica('si apre la pagina dei suoni', (await titolo()) === 'Suoni' && (await audio()).inProva, await titolo());
    await scegli('Turbina');
    await vivi(0.1);
    verifica('scelto uno strato la selezione resta lì', (await scelto()) === 'Turbina' && (await p.getByRole('button', { name: 'Turbina', exact: true }).getAttribute('aria-pressed')) === 'true', await scelto());
    await scegli('Tutti insieme');
    await vaiA('Sforzo');
    for (let i = 0; i < 5; i++) await premi('Destra');
    await p.waitForTimeout(150);
    verifica('la croce muove lo sforzo', (await audio()).valori.sforzo > 0.58, (await audio()).valori.sforzo);
    await foto('suoni_pagina');
    await premi('RB');
    verifica('RB passa a Effetti e avvisi', (await accesa()) === 'Effetti e avvisi', await accesa());
    await scegli('Terreno vicino');
    verifica('A fa sentire l’avviso', (await audio()).suonati.includes('terreno'));
    await premi('RB');
    await scegli('Paese');
    await p.waitForTimeout(150);
    verifica('un luogo si accende', (await audio()).valori.paese === 1);
    await premi('B');
    await vivi(0.1);
    verifica('B chiude e torna alle Impostazioni', (await titolo()) === 'Impostazioni' && !(await audio()).inProva, await titolo());
    await premi('B');
    await vivi(0.1);
    await scegli('Altro');
    await scegli('Ascolta i suoni');
    verifica('anche dal menu Altro', (await titolo()) === 'Suoni');
    await premi('B');
    await vivi(0.1);
    verifica('B torna al menu', (await titolo()) === null);
    k.finito();
  } finally {
    await k.b.chiudi();
  }
}

/** Elenchi, introduzione, pausa, voto e lezione seguente, senza mai toccare lo schermo. */
async function provaMissioni() {
  const k = await banco('missioni');
  const { p, verifica, vivi, premi, giu, su, scegli, vaiA, foto } = k;
  const aperta = (s) => p.locator(s).isVisible();
  const stato = () => p.evaluate(() => { const i = window.__sim.gioco.incarico; return i && { id: i.missione.id, indice: i.partita.indice, tempo: i.partita.misure.tempo }; });
  const arrivata = async (id) => {
    await p.waitForFunction((n) => window.__sim.gioco.incarico?.missione.id === n && !document.body.classList.contains('in-partenza'), id, { timeout: 60_000 });
    await p.waitForSelector('.presenta');
    await vivi(0.1);
  };
  try {
    await k.b.vai('');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.5 }));
    await premi('X');
    await scegli('Missioni');
    await vivi(0.05);
    verifica('Missioni: è già scelta la prossima da fare', (await k.scelto()) === 'Primo volo', await k.scelto());
    for (const n of ['Uomo in mare', 'Posta per il faro']) await vaiA(n);
    await foto('missioni');
    await premi('B');
    await vivi(0.05);
    verifica('B torna alla voce di prima', !(await aperta('.elenco')) && (await k.scelto()) === 'Missioni', await k.scelto());
    await scegli('Addestramento');
    await vivi(0.05);
    await scegli('Decollo');
    await arrivata('decollo');
    verifica('introduzione: "Comincia" già scelto', (await k.scelto()) === 'Comincia', await k.scelto());
    await foto('introduzione');
    await premi('A');
    await vivi(0.5);
    const obiettivo = () => p.evaluate(() => { const c = document.querySelector('.compito'); return { testo: c.innerText, tasti: c.querySelectorAll('svg').length }; });
    let o = await obiettivo();
    verifica('A la salta, e l’aiuto mostra il tasto del controller', !(await aperta('.presenta')) && /tieni premuto/i.test(o.testo) && o.tasti > 0 && /RT/.test(o.testo), JSON.stringify(o));
    await foto('obiettivo');
    await giu('RT');
    const salito = await finche({ volo: stato, vivi }, (s) => s.indice > 0, 12);
    await su('RT');
    verifica('tenendo RT il passo è fatto', salito, JSON.stringify(await stato()));
    await vivi(1);
    await premi('Menu');
    verifica('Menu: pausa della missione', (await k.scelto()) === 'Riprendi' && (await aperta('.pausa')), await k.scelto());
    await scegli('Riprova da capo');
    await vivi(0.3);
    verifica('Riprova da capo, subito', (await stato()).indice === 0 && !(await aperta('.presenta')), JSON.stringify(await stato()));
    // fino al voto: ultimo passo, e si posa
    await p.evaluate(() => { const { partita } = window.__sim.gioco.incarico; partita.indice = partita.missione.passi.length - 1; });
    await giu('RT');
    await vivi(2);
    await su('RT');
    await giu('LT', 0.5);
    for (let i = 0; i < 20 && !(await aperta('.carta.esito')); i++) await vivi(1);
    await su('LT');
    await vivi(0.1);
    verifica('lezione finita: la prossima è già scelta', /^Avanti: Traslazione/.test(await k.scelto()), await k.scelto());
    await foto('lezione_finita');
    await premi('A');
    await arrivata('traslazione');
    verifica('A porta alla lezione seguente', (await stato()).id === 'traslazione');
    await premi('A');
    await vivi(0.3);
    await premi('Menu');
    await scegli('Esci dalla lezione');
    await vivi(0.1);
    verifica('uscendo c’è l’elenco delle lezioni', (await aperta('.elenco')) && /Fatta/.test(await p.locator('.elenco').innerText()) && (await k.scelto()) === 'Traslazione', await k.scelto());
    await premi('B');
    await vivi(0.05);
    verifica('e B porta al menu', !(await aperta('.elenco')) && (await aperta('.principali')));
    // al Rifugio si sceglie con quale elicottero salire
    await scegli('Missioni');
    await vivi(0.05);
    await scegli('Rifugio');
    await arrivata('rifugio');
    const chi = () => p.evaluate(() => window.__sim.gioco.sessione.attivo);
    const primo = await chi();
    await scegli('Chinook');
    await vivi(0.2);
    verifica('Rifugio: con la croce si sceglie il Chinook, e l’introduzione resta', primo === 'seahawk' && (await chi()) === 'ch47' && (await aperta('.presenta')), await chi());
    await foto('scelta_elicottero');
    await scegli('Comincia');
    await vivi(0.5);
    verifica('e si comincia con quello', (await chi()) === 'ch47' && !(await aperta('.presenta')) && (await stato()).id === 'rifugio');
    k.finito();
  } finally {
    await k.b.chiudi();
  }
}

/** Cambia ora e meteo. */
async function provaTempo() {
  const k = await banco('tempo');
  const { p, verifica, volo, vivi, premi, scegli, vaiA, ruota, foto } = k;
  const cielo = () => p.evaluate(() => { const g = window.__sim.gioco; return { ora: g.oraGiorno, meteo: g.meteo.quale, scorre: g.scorre }; });
  try {
    await k.b.vai('');
    await p.evaluate(() => window.__sim.imposta({ risoluzione: 0.4 }));
    await premi('Giu');
    await scegli('Volo libero');
    await scegli('Alba');
    await scegli('Nuvoloso');
    let c = await cielo();
    verifica('menu: ora e meteo con la croce e A', c.ora === 7.25 && c.meteo === 'nuvoloso', JSON.stringify(c));
    await foto('tempo_menu');
    await scegli('Agitato');
    await premi('B');
    verifica('menu: B chiude', !(await p.$('.pagina.libero')));
    await scegli('Volo libero');
    await vivi(0.05);
    verifica('Volo libero: si parte da "Vola"', /^Vola col/.test(await k.scelto()), await k.scelto());
    await premi('RB');
    await vivi(0.05);
    verifica('Volo libero: LB e RB cambiano elicottero', (await p.locator('.libero .vola').innerText()) === 'Vola col Chinook', await p.locator('.libero .vola').innerText());
    const nomi = await p.$$eval('.libero .tasto', (x) => x.map((e) => e.textContent));
    let guai = '';
    for (const n of nomi) await vaiA(n).catch((e) => (guai += e.message));
    verifica(`Volo libero: con la croce si arriva a tutte le ${nomi.length} voci`, !guai, guai);
    await scegli('Vola col Chinook');
    await p.waitForFunction(() => window.__sim.stato().volo, null, { timeout: 60_000 });
    await vivi(7, 30);
    await ruota('Ora e meteo');
    verifica('volo: la ruota apre il pannello e il gioco si ferma', !!(await p.$('.pagina.tempo')) && (await volo()).congelato);
    await vaiA('Ora');
    await premi('Destra');
    await premi('Destra');
    c = await cielo();
    verifica('volo: destra sposta avanti l’ora', c.ora > 7.4, c.ora);
    await scegli('Vento forte');
    await scegli('Lento');
    c = await cielo();
    verifica('volo: meteo e scorrere del tempo', c.meteo === 'vento' && c.scorre > 0, JSON.stringify(c));
    await foto('tempo_volo');
    await premi('B');
    await vivi(0.3);
    verifica('volo: B chiude e si riparte', !(await p.$('.pagina.tempo')) && !(await volo()).congelato);
    k.finito();
  } finally {
    await k.b.chiudi();
  }
}

const prove = { classico: provaClassico, missioni: provaMissioni, mezzi: provaMezzi, menu: provaMenu, focus: provaFocus, muto: provaMuto, simulatore: provaSimulatore, pannelli: provaPannelli, suoni: provaSuoni, tempo: provaTempo, prova: provaProva };
const ignote = solo.filter((n) => !prove[n]);
if (ignote.length) throw new Error(`parti sconosciute: ${ignote.join(', ')}`);
// due browser alla volta: di più si rallentano a vicenda
const coda = Object.entries(prove).filter(([n]) => (solo.length ? solo.includes(n) : n !== 'prova'));
const fatte = coda.map(([n]) => n).join(', ');
const fila = async () => {
  for (let x = coda.shift(); x; x = coda.shift()) await x[1]().catch((e) => (esiti.push(false), console.log('NO ', e.message.split('\n').slice(0, 4).join(' '))));
};
await Promise.all([fila(), fila()]);
console.log(`${esiti.filter(Boolean).length} su ${esiti.length} (${fatte})`);
if (esiti.includes(false)) process.exitCode = 1;
