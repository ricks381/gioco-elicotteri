// Gioca davvero lezioni e missioni con il pilota automatico di prova (tools/pilota.mjs) e controlla i casi brutti.
// Uso: npm run build && node tools/missioni.mjs [cartella] [dita | controller | realistica | guai | mare] [id di una missione...]
// Senza nome tutte le parti, due alla volta (circa 3 minuti). Con la cartella salva una foto a ogni passo (più lento).
//   dita, controller = tutto in Assistita; realistica = le missioni con dita e con lo schema Simulatore; guai e mare = carico perso, incidente, carburante finito, pausa, uscita e ritorno, persona lasciata in mare
import { mkdirSync } from 'node:fs';
import { apri } from './browser.mjs';
import { montaPilota, preparaMani } from './pilota.mjs';

const PARTI = ['dita', 'controller', 'realistica', 'guai', 'mare'];
const argomenti = process.argv.slice(2);
const cartella = argomenti[0] && /[/.]|foto/.test(argomenti[0]) ? argomenti.shift() : null;
if (cartella) mkdirSync(cartella, { recursive: true });
const parti = argomenti.filter((a) => PARTI.includes(a));
const solo = argomenti.filter((a) => !PARTI.includes(a));
const esiti = [];

async function banco(titolo, { modalita = 'assistita', schema = 'classico' } = {}) {
  const b = await apri({ webgpu: false });
  const p = b.pagina;
  await p.addInitScript(preparaMani);
  await p.addInitScript(([m, s]) => {
    localStorage.setItem('elicotteri.impostazioni', JSON.stringify({ modalita: m }));
    localStorage.setItem('elicotteri.controller', JSON.stringify({ schema: s }));
  }, [modalita, schema]);
  await b.vai('');
  await p.evaluate(montaPilota);
  const inizio = performance.now();
  const vero = (condizione) => p.evaluate((f) => { const g = window.__sim.gioco; return !!new Function('s', 'i', `return ${f}`)(g.sessione, g.incarico); }, condizione);
  const k = {
    b, p, vero,
    verifica: (nome, ok, extra = '') => { esiti.push(!!ok); console.log(ok ? 'ok ' : 'NO ', `${titolo} ${((performance.now() - inizio) / 1000).toFixed(0)} s: ${nome}`, ok && typeof extra !== 'string' ? '' : typeof extra === 'string' ? extra : JSON.stringify(extra)); },
    mani: (mezzo) => p.evaluate(([m, s]) => window.__pilota.mani(m, s), [mezzo, schema]),
    pronto: () => p.evaluate(() => { window.__pilota.azzera(); window.__sim.gioco.congelato = false; }),
    comincia: async (id) => {
      await p.evaluate((n) => window.__sim.missione(n), id);
      await p.evaluate(() => window.__sim.pausa(true));
      await k.pronto();
    },
    /** Gioca al massimo tot secondi, o finché la condizione (su `s` sessione e `i` incarico) non è vera. */
    gioca: async (secondi, fino = 'false') => {
      let r = null;
      for (let t = 0; t < secondi; t += 60) {
        r = await p.evaluate(([s, f]) => window.__pilota.gioca(s, { smetti: new Function('s', 'i', `return ${f}`) }), [Math.min(60, secondi - t), fino]);
        if (!r || r.esito || (await vero(fino))) break;
      }
      return r;
    },
    vivi: (s) => p.evaluate((x) => window.__sim.vivi(x, { fps: 30, disegna: false }), s),
    tocca: (nome) => p.getByRole('button', { name: nome }).first().tap(),
    incidente: () => p.evaluate(() => window.__sim.gioco.sessione.volo.corpo.setLinvel({ x: 0, y: -40, z: 0 }, true)),
    foto: async (n) => {
      await p.evaluate(() => { const s = window.__sim; s.gioco.risoluzioneAutomatica = false; s.imposta({ risoluzione: 1 }); s.disegna(); });
      await p.screenshot({ path: `${cartella}/${n}.jpg`, type: 'jpeg', quality: 86 });
    },
    finito: async () => {
      k.verifica('nessun errore in console', b.errori.length === 0, b.errori);
      await b.chiudi();
    },
  };
  return k;
}

const elenco = (k, lezione) => k.p.evaluate((l) => window.__sim.missioni.filter((m) => !!m.lezione === l).map((m) => m.id), lezione);
const racconta = (r) => (r ? `${r.tempo.toFixed(0)} s, ${r.stelle} stelle. ${(r.voci ?? []).join('; ')}` : '');

/** Gioca una dopo l'altra le missioni indicate, dall'inizio al voto. */
async function gioca(titolo, scelte, mezzo, lezioni) {
  const k = await banco(titolo, scelte);
  await k.mani(mezzo);
  const id = [...(lezioni ? await elenco(k, true) : []), ...(await elenco(k, false))].filter((n) => !solo.length || solo.includes(n));
  for (const n of id) {
    await k.comincia(n);
    let r;
    if (cartella) {
      // una foto all'inizio di ogni passo e una all'arrivo
      for (let passo = 0; passo < 12; passo++) {
        r = await k.gioca(5, `i.partita.indice > ${passo}`);
        await k.foto(`${titolo}_${n}_${passo}`);
        // e una da vicino, dove si lavora sopra un punto
        r = await k.gioca(300, `i.partita.indice > ${passo} || (['atterra', 'recupera', 'consegna', 'aggancia'].includes(i.partita.passoAttuale.fa) && s.obiettivo && Math.hypot(s.obiettivo.x - i.lettura.x, s.obiettivo.z - i.lettura.z) < 9)`);
        if (await k.vero(`i.partita.indice === ${passo}`)) await k.foto(`${titolo}_${n}_${passo}b`);
        r = await k.gioca(300, `i.partita.indice > ${passo}`);
        if (!r || r.esito || r.finita) break;
      }
      r = await k.gioca(10);
      await k.p.waitForTimeout(1700);
      await k.foto(`${titolo}_${n}_voto`);
    } else r = await k.gioca(420);
    k.verifica(`${n} completata`, r?.esito && r.misure.incidenti === 0, r?.esito ? racconta(r) : r);
  }
  await k.finito();
}

async function provaGuai() {
  const k = await banco('guai');
  const { p, verifica } = k;
  // il carico cade in mare
  await k.comincia('posta-faro');
  await k.gioca(120, 'i.partita.indice === 1 && i.lettura.x < -1200');
  await p.evaluate(() => window.__sim.gioco.sessione.operazioni.sgancia());
  await k.vivi(4);
  verifica('carico caduto: lo dice, o ricomincia', await k.vero("/caduto/.test(i.obiettivo.frase) || i.partita.misure.incidenti === 1"));
  await k.gioca(60, 'i.partita.misure.incidenti > 0');
  await k.gioca(6);
  verifica('affondato: si riparte col carico appeso', await k.vero("i.partita.misure.incidenti === 1 && i.lettura.appeso === 'cassa'"));
  let r = await k.gioca(300);
  verifica('carico perso: la missione si finisce', r?.esito, r);
  // il carico cade a terra
  await k.comincia('gancio');
  await k.gioca(90, 'i.lettura.appeso && i.lettura.altezza > 20');
  await p.evaluate(() => window.__sim.gioco.sessione.operazioni.sgancia());
  await k.vivi(4);
  r = await k.gioca(300);
  verifica('carico caduto a terra: si riprende e si finisce', r?.esito, r);
  // incidente, poi carburante finito
  await k.comincia('primo-volo');
  await k.gioca(60, 'i.partita.indice === 1 && i.lettura.x < 600');
  await k.incidente();
  await k.vivi(3);
  verifica('incidente contato una volta', await k.vero('i.partita.misure.incidenti === 1'));
  await k.gioca(30, '!s.volo.distrutto && !s.inRipartenza');
  await k.gioca(2);
  verifica('si riparte in aria, dal punto di controllo', await k.vero('i.partita.indice === 1 && i.lettura.altezza > 5'));
  await p.evaluate(() => { window.__sim.gioco.sessione.volo.carburante = 0.4; });
  await k.gioca(60, 'i.partita.misure.incidenti > 1');
  verifica('carburante finito: si ricomincia', await k.vero('i.partita.misure.incidenti === 2'));
  await k.gioca(30, '!s.volo.distrutto && !s.inRipartenza');
  await k.gioca(2);
  verifica('col pieno', await k.vero('s.volo.carburante > 900'));
  r = await k.gioca(300);
  verifica('dopo i guai si finisce', r?.esito, racconta(r));
  // un colpo subito dopo l'arrivo non cancella il voto
  await k.comincia('decollo');
  await k.gioca(60, 'i.partita.finita');
  await k.incidente();
  await k.vivi(9);
  verifica('un incidente dopo l’ultimo passo non cancella l’esito', await p.evaluate(() => !!document.querySelector('.carta.esito')));
  await k.finito();
}

async function provaMare() {
  const k = await banco('mare');
  const { p, verifica, tocca } = k;
  const adesso = () => p.evaluate(() => { const { incarico: i, sessione: s } = window.__sim.gioco; return `${i.partita.misure.tempo} ${s.volo.adesso.posizione.x}`; });
  const mondo = () => p.evaluate(() => JSON.stringify([window.__sim.gioco.oraGiorno, window.__sim.gioco.meteo.quale, localStorage.getItem('elicotteri.oggetti')]));
  const prima = await mondo();
  // pausa a metà, punto di controllo, da capo, uscita e ritorno
  await k.comincia('posta-faro');
  await k.gioca(90, 'i.partita.indice === 1');
  const era = await adesso();
  await tocca('Pausa');
  await k.vivi(20);
  verifica('in pausa non passa il tempo', era === (await adesso()));
  await tocca('Dal punto di controllo');
  await k.pronto();
  await k.gioca(4);
  verifica('dal punto di controllo, col carico appeso', await k.vero("i.partita.indice === 1 && i.lettura.appeso === 'cassa'"));
  await tocca('Pausa');
  await tocca('Riprova da capo');
  await k.pronto();
  await k.gioca(2);
  verifica('da capo: passi e tempo a zero', await k.vero('i.partita.indice === 0 && i.partita.misure.tempo < 4'));
  await tocca('Pausa');
  await tocca('Esci dalla missione');
  verifica('uscendo si torna all’elenco', await p.evaluate(() => !!document.querySelector('.pagina.elenco') && !window.__sim.gioco.sessione && !window.__sim.gioco.incarico));
  verifica('ora, meteo e oggetti di prima', prima === (await mondo()));
  await tocca(/Primo volo/);
  await p.waitForSelector('.presenta');
  await tocca('Comincia');
  await k.pronto();
  let r = await k.gioca(300);
  verifica('uscita e ritorno: si finisce', r?.esito, racconta(r));
  await tocca('Torna al menu');
  verifica('stelle nell’elenco', (await p.evaluate(() => document.querySelectorAll('.missione')[0].querySelectorAll('.piena').length)) === r?.stelle);
  // persone in mare
  await tocca(/Uomo in mare/);
  await p.waitForSelector('.presenta');
  await tocca('Comincia');
  await k.pronto();
  await k.gioca(240, 'i.lettura.aBordo === 1 && i.lettura.verricello.persona');
  await k.incidente();
  await k.vivi(3);
  await k.gioca(30, '!s.volo.distrutto && !s.inRipartenza');
  await k.gioca(2);
  verifica('incidente con una persona sul cavo: quella a bordo resta, le altre aspettano', await k.vero('i.lettura.aBordo === 1 && s.operazioni.soccorso.fuori.length === 2'));
  await k.gioca(200, 'i.lettura.aBordo === 2');
  await p.evaluate(() => { const v = window.__sim.gioco.sessione.volo; const q = v.adesso.posizione; v.corpo.setTranslation({ x: q.x + 420, y: q.y + 20, z: q.z }, true); });
  await k.gioca(1);
  verifica('persona lasciata in mare: la chiede ancora', await k.vero("i.partita.indice === 1 && i.lettura.prossima"));
  r = await k.gioca(300);
  verifica('e la missione si finisce', r?.esito, racconta(r));
  await k.finito();
}

const PROVE = {
  dita: [() => gioca('dita', {}, 'dita', true)],
  controller: [() => gioca('controller', {}, 'controller', true)],
  realistica: [() => gioca('realistica-dita', { modalita: 'realistica' }, 'dita', false), () => gioca('realistica-controller', { modalita: 'realistica', schema: 'simulatore' }, 'controller', false)],
  guai: [provaGuai],
  mare: [provaMare],
};
const fila = (parti.length ? parti : PARTI).flatMap((n) => PROVE[n]);
await Promise.all([0, 1].map(async () => {
  for (let prova = fila.shift(); prova; prova = fila.shift()) await prova().catch((e) => { esiti.push(false); console.log('NO ', String(e).slice(0, 500)); });
}));
console.log(`${esiti.filter(Boolean).length} su ${esiti.length}`);
process.exit(esiti.every(Boolean) ? 0 : 1);
