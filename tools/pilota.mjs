// Pilota automatico di prova. Gira nella pagina e gioca come una persona: legge l'obiettivo e gli strumenti,
// e muove le leve a schermo (dita finte) oppure un controller finto. Non tocca mai la fisica né lo stato della missione.
// Di suo è un pilota esperto. Con `__pilota.umano(carattere)` diventa una persona: legge, esita, trema, arriva lungo, si perde, urta.

/**
 * Tre persone. Secondi di riflesso, tremito della mano (parte della corsa), parte della velocità massima che osa usare,
 * metri di frenata sbagliata, secondi per leggere un obiettivo e per decidersi a toccare un pulsante, quanto si accontenta
 * (parte del raggio del cerchio). Per il maldestro anche quante volte si perde, urta e tocca il gancio per sbaglio.
 */
export const PERSONE = {
  pratico: { riflesso: 0.2, tremito: 0.06, velocita: 0.9, lungo: 0, legge: 0.8, esita: 0.4, siAccontenta: 0.45 },
  normale: { riflesso: 0.3, tremito: 0.12, velocita: 0.72, lungo: 12, legge: 3, esita: 1.2, siAccontenta: 0.6 },
  maldestro: { riflesso: 0.45, tremito: 0.22, velocita: 0.55, lungo: 55, legge: 4.5, esita: 2, siAccontenta: 0.8, siPerde: 0.7, urta: 2, lascia: 0.5 },
};

/** Da mettere nella pagina prima che parta: controller finto e dita finte. */
export function preparaMani() {
  window.__pad = { tasti: Array(17).fill(0), assi: [0, 0, 0, 0], collegato: false };
  Navigator.prototype.getGamepads = () => {
    const x = window.__pad;
    return [x.collegato ? { index: 0, id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', mapping: 'standard', connected: true, axes: [...x.assi], buttons: x.tasti.map((v) => ({ pressed: v > 0.1, touched: v > 0, value: v })) } : null, null, null, null];
  };
  // le dita finte non sono dita vere per il browser: la cattura del puntatore fallirebbe
  Element.prototype.setPointerCapture = () => {};
}

/** Nella pagina, a gioco pronto: `__pilota.gioca(secondi, { schermo })`. */
export function montaPilota() {
  const sim = window.__sim;
  const g = sim.gioco;
  const lim = (x, a, b) => Math.max(a, Math.min(b, x));
  const giro = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const NOMI = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'Su', 'Giu', 'Sinistra', 'Destra'];

  /** Quanto spingere la leva perché, dopo la curva del gioco, esca il comando voluto. */
  const inversa = (v, morta) => {
    const m = lim(Math.abs(v), 0, 1);
    if (m < 0.004) return 0;
    let [a, b] = [0, 1];
    for (let i = 0; i < 18; i++) {
      const t = (a + b) / 2;
      if (t * 0.4 + t ** 3 * 0.6 < m) a = t;
      else b = t;
    }
    return Math.sign(v) * (morta + a * (1 - morta));
  };

  // --- mani: dita
  const evento = (tipo, dove, id, x, y) => dove.dispatchEvent(new PointerEvent(tipo, { pointerId: id, pointerType: 'touch', isPrimary: id === 11, clientX: x, clientY: y, bubbles: true, cancelable: true }));
  const casa = (lato) => {
    const [x, y] = document.querySelector(`.leva.${lato}`).style.transform.match(/-?[\d.]+/g).map(Number);
    return { x, y };
  };
  const dita = {
    prese: { sinistra: null, destra: null },
    /** Leva a questo punto: x e y da -1 a 1. `resta` = leva del collettivo, che nasce dove stava. */
    leva(lato, id, x, y, resta, ora) {
      const s = document.querySelector('.tocco');
      if (!document.querySelector(`.leva.${lato}`).classList.contains('presa')) this.prese[lato] = null;
      let p = this.prese[lato];
      if (!p && !resta && x === 0 && y === 0) return;
      if (!p) {
        const c = casa(lato);
        evento('pointerdown', s, id, c.x, c.y);
        p = this.prese[lato] = { x: c.x, y: c.y + (resta ? ora * 105 : 0), corsa: resta ? 105 : 70 };
      }
      evento('pointermove', s, id, p.x + x * 70, p.y - y * p.corsa);
      if (!resta && x === 0 && y === 0) this.lascia(lato, id);
    },
    lascia(lato, id) {
      if (this.prese[lato]) evento('pointerup', document.querySelector('.tocco'), id, 0, 0);
      this.prese[lato] = null;
    },
  };
  let tenuto = null;
  const premi = (selettore, secondi) => {
    const b = [...document.querySelectorAll(selettore)].find((e) => e.getClientRects().length);
    if (!b) return false;
    evento('pointerdown', b, 21, 0, 0);
    tenuto = { b, resta: secondi };
    return true;
  };
  const batti = (tasto, secondi) => {
    window.__pad.tasti[NOMI.indexOf(tasto)] = 1;
    tenuto = { tasto, resta: secondi };
    return true;
  };

  const stato = { mezzo: 'dita', somma: { x: 0, z: 0 }, storta: { x: 0, z: 0 }, sommaGiro: 0, sommaSu: 0, attesa: 0, prua: null, scritte: [], guasto: null, tempo: 0, era: '', coll: null, umano: null };

  // --- una persona al posto dell'esperto
  const fra = (a, b) => a + (b - a) * stato.umano.caso();
  /** Un difetto scelto a sorte per tutta la missione: quando urta e quando gli scappa il dito sul gancio. */
  function nuovaPartita() {
    const h = stato.umano;
    if (!h) return;
    h.semina(g.incarico?.missione?.id ?? '');
    Object.assign(h, { coda: [], frase: '', lettura: 0, dito: 0, vuole: '', sviato: null, colpo: 0, urti: h.urta ?? 0, attesaUrto: fra(15, 60), lasciare: h.caso() < (h.lascia ?? 0) ? fra(8, 30) : Infinity, fase: [fra(0, 6), fra(0, 6), fra(0, 6), fra(0, 6)] });
  }
  /** Sbaglia come una persona: cambia ciò che l'esperto vorrebbe fare. */
  function inciampa(dt, s, i, v) {
    const h = stato.umano;
    const l = s.volo.letture;
    const p = i.partita.passoAttuale;
    const c = s.operazioni.corda;
    const fermo = { ...v, avanti: 0, destra: 0, su: 0 };
    const aTerra = l.appoggio > 0.05;
    h.dito -= dt;
    if (i.obiettivo.frase !== h.frase) {
      h.frase = i.obiettivo.frase;
      h.lettura = h.legge * fra(0.7, 1.3);
      if (p.fa === 'raggiungi' && h.caso() < (h.siPerde ?? 0)) {
        h.sviato = { verso: (h.caso() < 0.5 ? -1 : 1) * fra(0.9, 2.2), resta: fra(8, 18) };
        stato.scritte.push(`${stato.tempo.toFixed(0)}: si perde`);
      }
    }
    // da quasi fermo legge a mani ferme; in corsa legge volando
    if ((h.lettura -= dt) > 0 && l.suolo < 6 && !aTerra) return fermo;
    if (h.sviato && l.altezza > 14 && !aTerra) {
      if ((h.sviato.resta -= dt) <= 0) h.sviato = null;
      else {
        h.sviato.prua ??= l.prua + h.sviato.verso;
        return { ...v, prua: h.sviato.prua, avanti: 22, destra: 0 };
      }
    }
    // il carico lasciato per sbaglio, per aria
    if (c.carico && !c.carico.persona && (p.fa === 'raggiungi' || p.fa === 'consegna') && (h.lasciare -= dt) <= 0 && !tenuto) {
      h.lasciare = Infinity;
      stato.scritte.push(`${stato.tempo.toFixed(0)}: gli scappa il dito sul gancio, a ${l.altezza.toFixed(0)} m`);
      fai.gancio();
    }
    // una botta: scende a tutta forza e se ne accorge tardi
    if (h.urti > 0 && !aTerra && l.altezza < 60 && (h.attesaUrto -= dt) <= 0) {
      h.urti--;
      h.attesaUrto = fra(40, 90);
      h.colpo = fra(2.5, 7);
      stato.scritte.push(`${stato.tempo.toFixed(0)}: spinge giù per sbaglio, a ${l.altezza.toFixed(0)} m`);
    }
    if ((h.colpo -= dt) > 0) return { ...v, su: -20, avanti: Math.max(v.avanti, 7) };
    return v;
  }
  /** La mano arriva tardi e trema. */
  function maniVere(dt, k) {
    const h = stato.umano;
    h.coda.push(k);
    const x = { ...(h.coda.length > h.riflesso / dt ? h.coda.shift() : h.coda[0]) };
    const t = stato.tempo;
    // più spinge meno è preciso; vicino al centro la leva perdona
    const trema = (n, v, quanto) => lim(v + (Math.sin(t * 2.1 + h.fase[n]) + Math.sin(t * 5.3 + h.fase[n] * 1.7) * 0.6) * h.tremito * (0.06 + quanto), -1, 1);
    const piano = Math.hypot(x.avanti, x.destra);
    if (piano) [x.avanti, x.destra] = [trema(0, x.avanti, piano), trema(1, x.destra, piano)];
    if (x.su) x.su = trema(2, x.su, Math.abs(x.su));
    if (x.gira) x.gira = trema(3, x.gira, Math.abs(x.gira));
    return x;
  }

  /** Dai comandi voluti (già in unità del gioco: -1..1) alle mani. */
  function muovi(k, volo) {
    const v = volo.controllo.modalita === 'realistica' && !volo.comandi.hovering;
    const p = window.__pad;
    if (stato.mezzo === 'dita') {
      const d = Math.hypot(k.destra, k.avanti);
      const f = d ? inversa(d, 0.04) / d : 0;
      dita.leva('destra', 11, k.destra * f, k.avanti * f, false, 0);
      if (v) dita.leva('sinistra', 12, inversa(k.gira, 0.12), k.coll * 2 - 1, true, volo.comandi.collettivo * 2 - 1);
      else dita.leva('sinistra', 12, inversa(k.gira, 0.12), inversa(k.su, 0.04), false, 0);
      return;
    }
    const d = Math.hypot(k.destra, k.avanti);
    const f = d ? (0.1 + Math.abs(inversa(d, 0)) * 0.87) / d : 0;
    const [ix, iy] = stato.schema === 'simulatore' ? [2, 3] : [0, 1];
    p.assi[ix] = k.destra * f;
    p.assi[iy] = -k.avanti * f;
    // in realistica sali e scendi muovono il collettivo un po' alla volta
    const su = v ? lim((k.coll - volo.comandi.collettivo) * 6, -1, 1) : k.su;
    if (stato.schema === 'simulatore') {
      const asse = (x) => (Math.abs(x) < 0.004 ? 0 : Math.sign(x) * (0.12 + Math.abs(inversa(x, 0)) * 0.88));
      const [x, y] = [asse(k.gira), asse(su)];
      const m = Math.hypot(x, y);
      const u = m > 0 ? (0.1 + Math.min(1, m) * 0.87) / m : 0;
      p.assi[0] = x * u;
      p.assi[1] = -y * u;
    } else {
      const gr = (x) => (x < 0.004 ? 0 : 0.03 + Math.abs(inversa(x, 0)) * 0.94);
      p.tasti[7] = gr(su);
      p.tasti[6] = gr(-su);
      // la rotazione sta su due tasti: o tutta o niente
      p.tasti[5] = k.gira > 0.16 ? 1 : 0;
      p.tasti[4] = k.gira < -0.16 ? 1 : 0;
    }
  }

  const fai = {
    gancio: () => (stato.mezzo === 'dita' ? premi('.gruppo-gancio .gancio', 0.1) : batti('A', 0.1)),
    hovering: () => (stato.mezzo === 'dita' ? premi('.volo > .hovering', 0.1) : batti('Y', 0.1)),
    cala: (s) => (stato.mezzo === 'dita' ? premi('.freccia-corda.cala', s) : batti(stato.schema === 'simulatore' ? 'LT' : 'Giu', s)),
    recupera: (s) => (stato.mezzo === 'dita' ? premi('.freccia-corda.recupera', s) : batti(stato.schema === 'simulatore' ? 'RT' : 'Su', s)),
  };

  function assettoDi(q) {
    // muso su e destra giù, come li fa vedere l'orizzonte
    const { x, y, z, w } = q;
    return { becch: Math.asin(lim(2 * (w * x - y * z), -1, 1)), roll: -Math.atan2(2 * (x * y + w * z), 1 - 2 * (x * x + z * z)) };
  }

  /** Da velocità volute (avanti, destra, su) e prua voluta ai comandi. */
  function pilota(dt, s, voglio) {
    const v = s.volo;
    const c = v.carattere;
    const l = v.letture;
    const [sp, cp] = [Math.sin(l.prua), Math.cos(l.prua)];
    const vf = l.velocita.x * sp - l.velocita.z * cp;
    const vr = l.velocita.x * cp + l.velocita.z * sp;
    // chi ha riflessi lenti impara ad anticipare: guarda dove sarà il muso, non dov'è
    const errore = voglio.prua === null ? 0 : giro(voglio.prua - l.prua + l.omega.y * (stato.umano ? stato.umano.riflesso + 0.35 : 0));
    const quasi = stato.umano ? 0.2 : 0.05;
    const k = { su: 0, gira: 0, avanti: 0, destra: 0, coll: v.comandi.collettivo };
    if (v.controllo.modalita === 'assistita' || v.comandi.hovering) {
      const tetto = v.comandi.hovering ? 4.5 : Infinity;
      const su = lim(voglio.su, -c.scende, c.sale);
      k.su = Math.abs(su) < 0.12 ? 0 : su > 0 ? su / c.sale : su / c.scende;
      const af = lim(voglio.avanti, -tetto, tetto);
      const ar = lim(voglio.destra, -tetto, tetto);
      // col controller, in hovering, la corsa della levetta è già ridotta dal gioco
      const [ma, mi, ml] = v.comandi.hovering && stato.mezzo !== 'dita' ? [4.5, 4.5, 4.5] : [c.avanti, c.indietro, c.lato];
      k.avanti = Math.abs(af) < 0.1 ? 0 : af > 0 ? af / ma : af / mi;
      k.destra = vf > 15 ? lim(errore * 1.6, -0.8, 0.8) : Math.abs(ar) < 0.1 ? 0 : ar / ml;
      k.gira = vf > 15 || Math.abs(errore) < quasi ? 0 : lim(errore * 1.5, -1, 1);
      stato.sommaGiro = 0;
      stato.coll = null;
      return k;
    }
    // realistica: si inclina l'elicottero a mano, si dosa il collettivo e si tiene dritto il muso
    const a = assettoDi(v.adesso.rotazione);
    stato.coll ??= v.comandi.collettivo;
    const [ef, er] = [voglio.avanti - vf, voglio.destra - vr];
    const veloce = vf > 16;
    if (!v.controllo.posato && Math.hypot(ef, er) < 5) {
      stato.somma.x = lim(stato.somma.x + ef * dt * 0.012, -0.22, 0.22);
      stato.somma.z = lim(stato.somma.z + er * dt * 0.012, -0.15, 0.15);
    }
    const becch = -lim(ef * 0.055 + stato.somma.x, -0.24, 0.27);
    const roll = veloce ? lim(errore * 1.1, -0.5, 0.5) : lim(er * 0.06 + stato.somma.z, -0.17, 0.17);
    const rad = Math.PI / 180;
    // si toglie ciò che sta già ruotando, come fa la mano: senza, il muso ondeggia avanti e indietro
    k.avanti = lim(-((becch - a.becch) * 2.2 - l.omega.x * 0.9) / (c.rapidita * 1.3 * rad), -1, 1);
    k.destra = lim(((roll - a.roll) * 2.4 + l.omega.z * 0.9) / (c.rapidita * 2 * rad), -1, 1);
    // in velocità il muso segue la virata
    const gira = veloce ? (9.81 * Math.tan(a.roll)) / vf + Math.atan2(vr, vf) * 1.2 : lim(errore * 1.2, -0.6, 0.6);
    const ora = -l.omega.y;
    stato.sommaGiro = lim(stato.sommaGiro + (gira - ora) * dt * 1.2, -0.9, 0.9);
    k.gira = lim((gira + (gira - ora) * 0.8) / (c.ruota * rad) + stato.sommaGiro, -1, 1);
    if (voglio.posa && l.appoggio > 0.05) stato.coll = Math.max(0, stato.coll - dt * 0.5);
    else {
      // quasi fermi si scende piano, altrimenti si cade nella propria aria (anello di vortice)
      // e col controller, dove il collettivo si muove un po' alla volta, si sale con calma: altrimenti lo si insegue in ritardo
      const su = lim(voglio.su, vf > 16 ? -4 : -2, stato.mezzo === 'dita' || vf > 16 ? 7 : 3.5);
      if (Math.abs(stato.coll - v.comandi.collettivo) < 0.12) stato.sommaSu = lim(stato.sommaSu + (su - l.velocita.y) * dt * 0.035, 0.1, 0.95);
      stato.coll = lim(stato.sommaSu + (su - l.velocita.y) * 0.06, 0, 1);
    }
    k.coll = stato.coll;
    return k;
  }

  /** Che cosa farebbe una persona adesso, guardando solo l'obiettivo e gli strumenti. */
  function pensa(s, i) {
    const l = s.volo.letture;
    const q = s.volo.adesso.posizione;
    const o = i.obiettivo;
    const p = i.partita.passoAttuale;
    const op = s.operazioni;
    const c = op.corda;
    const mano = s.volo.comandi.hovering;
    const v = { avanti: 0, destra: 0, su: 0, prua: stato.prua ?? l.prua, posa: false };
    // si guarda anche dove si sta andando: davanti alla montagna si sale prima di arrivarci
    let sale = 0;
    const mondo = s.visitatore.mondo;
    // così vicino c'è solo il proprio elicottero, che non è un ostacolo
    for (let t = 1; t <= 14; t += t < 6 ? 1 : 2) if (l.suolo * t > 16) sale = Math.max(sale, mondo.solido(q.x + l.velocita.x * t, l.quota + 90, q.z + l.velocita.z * t).quota - (l.quota - l.altezza) - t * 1.5);
    // da quasi fermi la montagna conta solo se sta proprio lì davanti: chi si è fermato per quello deve salire, o resta lì per sempre
    const davanti = l.suolo > 8 || (stato.umano && sale > 25) ? sale : 0;
    const vaiAQuota = (h) => (v.su = lim((h + davanti - l.altezza) * 0.45, -4, 7));
    const tocca = (cosa, ...a) => {
      if (stato.attesa > 0 || tenuto) return;
      const h = stato.umano;
      if (h) {
        if (h.vuole !== cosa) return void ([h.vuole, h.dito] = [cosa, h.esita * fra(0.5, 1.5)]);
        if (h.dito > 0) return;
        h.vuole = '';
      }
      fai[cosa](...a);
      stato.attesa = 0.9;
      stato.scritte.push(`${stato.tempo.toFixed(0)}: ${cosa}`);
    };
    const usaMano = (si) => mano !== si && s.volo.controllo.modalita === 'realistica' && tocca('hovering');
    if (s.volo.distrutto || s.inRipartenza || s.volo.motore.stato !== 'acceso') return v;
    /** Va sopra un punto con il riferimento dato (elicottero, gancio o carico). Restituisce la distanza. */
    const vai = (dove, rif = q, { piano = false } = {}) => {
      const [dx, dz] = [dove.x - rif.x, dove.z - rif.z];
      const d = Math.hypot(dx, dz);
      if (d > 45) {
        const peso = (c.carico ? 32 : 58) * (stato.umano?.velocita ?? 1);
        const verso = Math.atan2(dx, -dz);
        const storto = Math.abs(giro(verso - l.prua));
        stato.prua = v.prua = verso;
        // se la montagna sale più in fretta dell'elicottero si rallenta
        const salita = lim(6 / Math.max(1, (sale / 9)), 0.35, 1);
        // e se sotto manca già lo spazio ci si ferma quasi, e si sale sul posto
        const ripida = sale > 25 && l.altezza < 55 ? Math.min(salita, Math.max(0.06, (l.altezza - 30) / 70)) : salita;
        v.avanti = ripida * Math.min(peso, Math.sqrt(2 * (c.carico ? 0.9 : 1.7) * Math.max(0, d - 25 + (stato.umano?.lungo ?? 0))) + 4) * (storto > 1 ? 0.12 : storto > 0.35 ? 0.5 : 1);
      } else {
        const [sp, cp] = [Math.sin(l.prua), Math.cos(l.prua)];
        const m = Math.min(piano ? 3 : 9, d * (c.carico || !c.riposto ? 0.28 : 0.4)) / (d || 1);
        v.avanti = (dx * sp - dz * cp) * m;
        v.destra = (dx * cp + dz * sp) * m;
      }
      return d;
    };
    if (o.dove === null && p.fa !== 'recupera' && p.fa !== 'cerca') {
      if (p.fa === 'sali') vaiAQuota((p.altezza ?? 10) + 3);
      else if (p.fa === 'hovering') tocca('hovering');
      else if (p.fa === 'atterra') [v.su, v.posa] = [-Math.min(3, 0.4 + l.altezza * 0.25), true];
      return v;
    }
    const crociera = 45;
    /** Si parte dalla quota giusta: da terra prima si sale. */
    const inViaggio = (d, h) => {
      vaiAQuota(h);
      if (l.altezza < Math.min(12, h * 0.6) && d > 20) v.avanti = v.destra = 0;
    };
    if (p.fa === 'gira') {
      stato.prua = v.prua = Math.atan2(o.dove.x - q.x, q.z - o.dove.z);
      return v;
    }
    if (p.fa === 'cerca') {
      // si fa quello che dice la voce alla radio, e nient'altro
      const a = o.aiuto;
      const lato = /destra/.test(a) ? 1 : -1;
      const quanto = /davanti a te/.test(a) ? 0 : /un po/.test(a) ? 0.6 : /alla tua/.test(a) ? 1.5 : 2.2;
      if (stato.attesa <= 0) [stato.prua, stato.attesa] = [l.prua + lato * quanto, quanto ? 1.6 : 0.8];
      v.prua = stato.prua;
      const metri = Number(a.match(/circa (\d+)/)?.[1] ?? 60);
      v.avanti = Math.abs(giro(v.prua - l.prua)) > 0.4 ? 6 : Math.min(30, 5 + metri * 0.06);
      vaiAQuota(38);
      return v;
    }
    if (p.fa === 'raggiungi' && (!c.carico || i.lettura.appeso) && o.frase === p.frase) {
      const d = vai(o.dove);
      usaMano(false);
      inViaggio(d, c.carico ? c.lunghezza + 28 : d > 250 ? crociera : Math.max(15, Math.min(crociera, l.altezza)));
      return v;
    }
    if (p.fa === 'fermo') {
      const d = vai(o.dove);
      if (d < 40) usaMano(true);
      vaiAQuota(Math.min(p.altezza ? p.altezza * 0.7 : 14, d > 60 ? 45 : 22));
      return v;
    }
    if (p.fa === 'atterra') {
      const d = vai(o.dove);
      if (d < 40 && l.suolo < 9 && !l.appoggio) usaMano(true);
      if (d > 45) inViaggio(d, d > 250 ? crociera : Math.max(22, Math.min(l.altezza, crociera)));
      else if (d > (stato.umano ? o.raggio * stato.umano.siAccontenta : Math.min(4, o.raggio * 0.4)) && l.altezza > 2) vaiAQuota(Math.max(8, Math.min(l.altezza, 8 + d * 0.5)));
      else {
        if (l.altezza < 4) v.avanti = v.destra = 0;
        v.su = -Math.min(2.6, 0.45 + l.altezza * 0.2);
        v.posa = true;
        // in realistica l'ultimo tratto si fa a mano, con l'hovering ancora acceso il collettivo si abbassa da solo
      }
      return v;
    }
    const gancio = c.riposto ? null : c.fine;
    const riprende = p.fa === 'aggancia' || ((p.fa === 'raggiungi' || p.fa === 'consegna') && !c.carico && o.frase !== p.frase);
    if (riprende) {
      const d = Math.hypot(o.dove.x - q.x, o.dove.z - q.z);
      if (d > 45) {
        vai(o.dove);
        // chi non è esperto resta alto finché non ci è sopra: se arriva lungo non trova un muro
        inViaggio(d, d > 250 ? crociera : stato.umano ? 36 : 22);
        return v;
      }
      usaMano(true);
      // come con la cassa: si guida l'elicottero, tenendo conto di quanto pende il gancio in media
      if (gancio) for (const a of ['x', 'z']) stato.storta[a] += (lim(gancio[a] - q[a], -3, 3) - stato.storta[a]) * 0.008;
      else stato.storta = { x: 0, z: 0 };
      vai({ x: o.dove.x - stato.storta.x, z: o.dove.z - stato.storta.z }, q, { piano: true });
      const rif = gancio ?? q;
      const lontano = Math.hypot(o.dove.x - rif.x, o.dove.z - rif.z);
      if (c.riposto) {
        vaiAQuota(stato.umano && l.suolo > 4 ? 36 : 17);
        if (lontano < 6 && l.suolo < 2 && l.altezza > 12) tocca('gancio');
      } else if (c.presa) v.avanti = v.destra = 0;
      else if (c.vicino) {
        v.avanti = v.destra = 0;
        tocca('gancio');
      } else if (c.lunghezza < 14 && c.comando !== 0) vaiAQuota(18);
      else v.su = lontano < 2.2 ? -0.7 : l.altezza < c.lunghezza + 1.5 ? 0.8 : 0;
      return v;
    }
    if (p.fa === 'consegna') {
      const k = i.lettura.oggetto(p.cosa);
      if (!c.carico) return v;
      // si porta l'elicottero sopra il cerchio, un po' controvento: inseguire la cassa la farebbe solo dondolare
      const f = 0.005;
      stato.storta.x += (k.x - q.x - stato.storta.x) * f;
      stato.storta.z += (k.z - q.z - stato.storta.z) * f;
      const d = vai({ x: o.dove.x - stato.storta.x, z: o.dove.z - stato.storta.z });
      const manca = Math.hypot(o.dove.x - k.x, o.dove.z - k.z);
      if (d < 45) usaMano(true);
      if (d > 45) inViaggio(d, c.lunghezza + 28);
      else if (manca > o.raggio * (stato.umano?.siAccontenta ?? 0.45) || c.inclinazione > 9) v.su = lim((5 - k.altezza) * 0.4, -2, 4);
      else if (k.altezza > 0.15) v.su = -Math.min(1.6, 0.35 + k.altezza * 0.25);
      else tocca('gancio');
      return v;
    }
    if (p.fa === 'recupera') {
      const r = op.soccorso;
      const e = i.lettura.verricello;
      if (e.persona || e.sale || !o.dove) {
        usaMano(true);
        vaiAQuota(13);
        if (c.presa) return v;
        if (c.carico?.persona && !op.staSalendo && l.altezza > 9) tocca('gancio');
        return v;
      }
      const d = Math.hypot(o.dove.x - q.x, o.dove.z - q.z);
      if (d > 45) {
        vai(o.dove);
        inViaggio(d, 30);
        return v;
      }
      usaMano(true);
      const lontano = vai(o.dove, gancio ?? q, { piano: true });
      vaiAQuota(12);
      if (c.riposto) {
        if (e.pronto && lontano < 6 && l.suolo < 2) tocca('gancio');
      } else if (c.vicino && !c.presa) tocca('gancio');
      else if (!c.presa && c.comando === 0 && c.fine.y > l.quota - l.altezza + 1.2 && lontano < 8) tocca('cala', 0.35);
      void r;
      return v;
    }
    return v;
  }

  window.__pilota = {
    stato,
    mani(mezzo, schema = 'classico') {
      stato.mezzo = mezzo;
      stato.schema = schema;
      window.__pad.collegato = mezzo !== 'dita';
      if (mezzo !== 'dita') window.__pad.tasti[8 + 3] = 0;
    },
    /** Da adesso gioca una persona con questo carattere (vedi `PERSONE`), sempre la stessa a parità di seme. Senza nulla torna l'esperto. */
    umano(carattere, seme = 1) {
      let a = 0;
      const semina = (id) => (a = [...id].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 0x01000193), (seme * 0x9e3779b9) | 0));
      const caso = () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
      stato.umano = carattere ? { ...carattere, caso, semina } : null;
      nuovaPartita();
    },
    azzera() {
      nuovaPartita();
      Object.assign(stato, { somma: { x: 0, z: 0 }, storta: { x: 0, z: 0 }, sommaGiro: 0, sommaSu: 0.5, attesa: 0, prua: null, scritte: [], tempo: 0, coll: null });
      if (tenuto?.b) evento('pointerup', tenuto.b, 21, 0, 0);
      tenuto = null;
      window.__pad.tasti.fill(0);
      window.__pad.assi.fill(0);
      dita.lascia('destra', 11);
      dita.lascia('sinistra', 12);
    },
    /** Gioca per tot secondi di gioco, o finché `smetti` non dice di fermarsi. Restituisce un riassunto. */
    gioca(secondi, { fps = 30, smetti = () => false } = {}) {
      const dt = 1 / fps;
      const inizio = performance.now();
      let eraRipartenza = false;
      for (let t = 0; t < secondi; t += dt) {
        if (performance.now() - inizio > 20000) break;
        const s = g.sessione;
        const i = g.incarico;
        if (!s || !i || document.querySelector('.carta.esito') || smetti(s, i)) break;
        stato.tempo += dt;
        stato.attesa -= dt;
        if (tenuto && (tenuto.resta -= dt) <= 0) {
          if (tenuto.b) evento('pointerup', tenuto.b, 21, 0, 0);
          else window.__pad.tasti[NOMI.indexOf(tenuto.tasto)] = 0;
          tenuto = null;
        }
        const giu = s.volo.distrutto || s.inRipartenza;
        if (giu && !eraRipartenza) stato.scritte.push(`${stato.tempo.toFixed(0)}: INCIDENTE a ${s.volo.letture.altezza.toFixed(0)} m dal suolo, in ${s.volo.adesso.posizione.x.toFixed(0)},${s.volo.adesso.posizione.z.toFixed(0)} (${stato.ultimo})`);
        if (!giu && eraRipartenza) Object.assign(stato, { somma: { x: 0, z: 0 }, sommaGiro: 0, sommaSu: s.volo.letture.passo || 0.5, coll: null, prua: null });
        eraRipartenza = giu;
        const cavo = s.operazioni.corda;
        if (!giu) stato.ultimo = `${s.volo.letture.suolo.toFixed(0)} m/s, cavo ${cavo.lunghezza.toFixed(0)} m storto ${cavo.inclinazione.toFixed(0)}°, carico a ${(i.lettura.oggetto(i.partita.passoAttuale.cosa ?? '')?.altezza ?? 0).toFixed(0)} m, giri ${s.volo.giri.toFixed(2)}`;
        const nome = `${i.partita.indice} ${i.obiettivo.frase}`;
        if (nome !== stato.era) stato.scritte.push(`${stato.tempo.toFixed(0)}: [${(stato.era = nome)}]`);
        // appena cambia la schermata ciò che era già premuto non conta: si comincia a mani libere
        if (!g.congelato && stato.tempo > 0.3) {
          const h = stato.umano;
          const v = h ? inciampa(dt, s, i, pensa(s, i)) : pensa(s, i);
          if (s.volo.controllo.modalita === 'realistica' && !s.volo.comandi.hovering && stato.coll === null) stato.sommaSu = s.volo.comandi.collettivo || 0.45;
          const k = pilota(dt, s, v);
          muovi(h ? maniVere(dt, k) : k, s.volo);
        }
        g.avanza(1000 * dt, false);
      }
      return this.riassunto();
    },
    riassunto() {
      const i = g.incarico;
      const s = g.sessione;
      if (!i || !s) return null;
      const { misure, indice, finita } = i.partita;
      const l = s.volo.letture;
      const q = s.volo.adesso.posizione;
      return {
        finita, indice, esito: !!document.querySelector('.carta.esito'), tempo: +misure.tempo.toFixed(1), stelle: i.voto?.stelle ?? null, voci: i.voto?.voci.map((v) => `${v.nome} ${v.stelle}: ${v.perche}`), misure: structuredClone(misure),
        frase: i.obiettivo.frase, aiuto: i.obiettivo.aiuto, x: +q.x.toFixed(1), z: +q.z.toFixed(1), altezza: +l.altezza.toFixed(1), suolo: +l.suolo.toFixed(1), hovering: s.volo.comandi.hovering, fonte: stato.mezzo, scritte: stato.scritte,
      };
    },
  };
}
