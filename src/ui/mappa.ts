import { CONFIG } from '../config';
import { registraErrore } from '../core/errori';
import type { Gioco } from '../core/gioco';
import type { Sessione } from '../core/sessione';
import type { IdAzione } from '../input/azioni';
import { curvaCoppia } from '../input/curve';
import type { Ingressi } from '../input/ingressi';
import { limita } from '../physics/numeri';
import { ELICOTTERI } from '../vehicles/dati';
import { LUOGHI, POSTI, type Luogo } from '../world/luoghi';
import { distanza, el, numero, tasto } from './dom';
import { suona } from '../audio/motore';

export interface SchermoMappa {
  /** Un'azione della mappa da controller o tastiera. */
  scatta(a: IdAzione): void;
  /** A ogni fotogramma: cursore e zoom. */
  segui(dt: number): void;
  chiudi(): void;
}

interface Punto {
  x: number;
  z: number;
}
/** Qualcosa che ha un nome sulla mappa. */
interface Segno extends Punto {
  nome: string;
  tipo: 'luogo' | 'oggetto' | 'persona' | 'elicottero' | 'mio';
  luogo?: Luogo;
}

const GIALLO = '#ffb52e';
const NOTTE = '#12181d';
let immagine: Promise<HTMLImageElement> | null = null;

function carica(): Promise<HTMLImageElement> {
  immagine ??= (async () => {
    const im = new Image();
    im.src = `${import.meta.env.BASE_URL}mondo/mappa.webp`;
    await im.decode();
    return im;
  })().catch((e: unknown) => {
    // senza rete si riprova alla prossima apertura
    immagine = null;
    throw e;
  });
  return immagine;
}

/** Mappa a tutto schermo, a gioco fermo: dove sono, cosa c'è, dove andare, da dove partire. */
export function mostraMappa(gioco: Gioco, s: Sessione, ingressi: Ingressi, parti: (l: Luogo) => void, uscita: () => void): SchermoMappa {
  const tela = el('canvas');
  tela.setAttribute('aria-label', 'Mappa');
  const nome = el('b');
  const nota = el('span');
  const metti = azione(tasto('Metti la destinazione', '', () => destinazione()), 'mappaDestinazione');
  const inizia = azione(tasto('Parti da qui', 'primario', () => partenza()), 'mappaParti');
  const via = azione(tasto('Chiudi', '', chiudi), 'mappaChiudi');
  const aiuto = el('p', 'aiuto-mappa');
  const scheda = el('div', 'scheda-mappa', el('div', '', nome, nota), inizia, metti, via);
  const pagina = el('section', 'mappa', tela, aiuto, scheda);
  document.body.append(pagina);

  function azione(b: HTMLButtonElement, a: IdAzione): HTMLButtonElement {
    b.dataset.azione = a;
    return b;
  }

  const io = s.volo.adesso.posizione;
  const segni: Segno[] = [
    { nome: `Tu, ${ELICOTTERI[s.attivo].nome}`, tipo: 'mio', x: io.x, z: io.z },
    ...POSTI.map((l): Segno => ({ nome: l.nome, tipo: 'luogo', x: l.x, z: l.z, luogo: l })),
    ...[...s.voli].filter(([id]) => id !== s.attivo).map(([id, v]): Segno => ({ nome: ELICOTTERI[id].nome, tipo: 'elicottero', x: v.adesso.posizione.x, z: v.adesso.posizione.z })),
    ...s.operazioni.oggetti.map(({ pezzo, carico }): Segno => ({ nome: `${pezzo.dati.nome}, ${numero(pezzo.dati.massa)} kg`, tipo: 'oggetto', x: carico.adesso.posizione.x, z: carico.adesso.posizione.z })),
  ];
  for (const { x, z } of s.operazioni.soccorso?.dove ?? []) segni.push({ nome: 'Persona da soccorrere', tipo: 'persona', x, z });

  /** In missione si va dove dice l'obiettivo, e da lì non si riparte altrove. */
  const meta = s.obiettivo ?? null;
  const inMissione = !!s.incarico;
  const verso = () => meta ?? s.destinazione;

  // --- vista: centro in metri e punti dello schermo per metro
  const mezzo = LUOGHI.lato / 2;
  let [largo, alto] = [1, 1];
  const centro = { x: 0, z: 0 };
  let scala = 0;
  let foto: HTMLImageElement | null = null;
  let scelto: { p: Punto; segno: Segno | null } | null = null;
  const cursore = { x: io.x, z: io.z };

  const minima = () => Math.min(largo, alto) / LUOGHI.lato;
  const suSchermo = (p: Punto) => ({ x: largo / 2 + (p.x - centro.x) * scala, y: alto / 2 + (p.z - centro.z) * scala });
  const suTerra = (x: number, y: number): Punto => ({ x: centro.x + (x - largo / 2) / scala, z: centro.z + (y - alto / 2) / scala });
  function sistema(): void {
    scala = limita(scala, minima(), CONFIG.mappa.massimo);
    const dentro = (v: number, vista: number) => {
      const libero = Math.max(0, mezzo - vista / scala / 2);
      return limita(v, -libero, libero);
    };
    centro.x = dentro(centro.x, largo);
    centro.z = dentro(centro.z, alto);
    chiedi();
  }
  /** Ingrandisce tenendo fermo un punto dello schermo. */
  function zoom(k: number, x: number, y: number): void {
    const p = suTerra(x, y);
    scala = limita(scala * k, minima(), CONFIG.mappa.massimo);
    centro.x = p.x - (x - largo / 2) / scala;
    centro.z = p.z - (y - alto / 2) / scala;
    sistema();
  }
  function misura(): void {
    [largo, alto] = [innerWidth, innerHeight];
    const d = Math.min(devicePixelRatio, 2);
    tela.width = largo * d;
    tela.height = alto * d;
    sistema();
  }

  // --- scelta
  /** Ciò che ha un nome vicino a un punto dello schermo: vince il più vicino, i luoghi si prendono più da lontano. */
  function vicino(x: number, y: number): Segno | null {
    let bene: Segno | null = null;
    let meno = 1;
    for (const g of segni) {
      if (g.tipo === 'oggetto' && !siVede(g)) continue;
      const q = suSchermo(g);
      const d = Math.hypot(q.x - x, q.y - y) / (g.tipo === 'luogo' ? 34 : 24);
      if (d < meno) (meno = d), (bene = g);
    }
    return bene;
  }
  function scegli(p: Punto): void {
    const q = suSchermo(p);
    const segno = vicino(q.x, q.y);
    scelto = { p: segno ?? { x: limita(p.x, -mezzo, mezzo), z: limita(p.z, -mezzo, mezzo) }, segno };
    scrivi();
    chiedi();
  }
  const stessa = () => !!s.destinazione && !!scelto && Math.hypot(s.destinazione.x - scelto.p.x, s.destinazione.z - scelto.p.z) < 1;
  function scrivi(): void {
    scheda.hidden = false;
    const g = scelto?.segno;
    nome.textContent = scelto ? (g?.nome ?? 'Punto sulla mappa') : 'Mappa';
    if (!scelto && meta) nome.textContent = meta.nome;
    nota.textContent = !scelto ? (meta ? `a ${distanza(Math.hypot(meta.x - io.x, meta.z - io.z))} da te` : inMissione ? 'Tocca un luogo per sapere quanto dista' : 'Tocca un luogo per andarci o per partire da lì') : g?.tipo === 'mio' ? 'Sei qui' : `a ${distanza(Math.hypot(scelto.p.x - io.x, scelto.p.z - io.z))} da te`;
    metti.hidden = inMissione || !scelto || g?.tipo === 'mio';
    metti.textContent = stessa() ? 'Togli la destinazione' : 'Metti la destinazione';
    inizia.hidden = inMissione || !g?.luogo?.parti;
  }
  function destinazione(): void {
    if (inMissione || !scelto || scelto.segno?.tipo === 'mio') return suona('attenzione');
    s.destinazione = stessa() ? null : { ...scelto.p, nome: scelto.segno?.nome ?? 'Destinazione' };
    suona('tocco');
    scrivi();
    chiedi();
  }
  function partenza(): void {
    const l = scelto?.segno?.luogo;
    if (inMissione || !l?.parti) return suona('attenzione');
    chiudi();
    parti(l);
  }
  function chiudi(): void {
    removeEventListener('resize', misura);
    ingressi.alCambio.delete(cambiaMezzo);
    pagina.remove();
    uscita();
  }

  // --- dita e mouse
  const dita = new Map<number, { x: number; y: number }>();
  let fermo: { x: number; y: number } | null = null;
  tela.addEventListener('pointerdown', (e) => {
    tela.setPointerCapture(e.pointerId);
    dita.set(e.pointerId, { x: e.clientX, y: e.clientY });
    fermo = dita.size === 1 ? { x: e.clientX, y: e.clientY } : null;
  });
  tela.addEventListener('pointermove', (e) => {
    const era = dita.get(e.pointerId);
    if (!era) return;
    const altro = [...dita].find(([id]) => id !== e.pointerId)?.[1];
    const ora = { x: e.clientX, y: e.clientY };
    if (fermo && Math.hypot(ora.x - fermo.x, ora.y - fermo.y) < 10) return;
    fermo = null;
    dita.set(e.pointerId, ora);
    // con due dita ognuna sposta di metà
    const quota = altro ? 0.5 : 1;
    centro.x -= ((ora.x - era.x) * quota) / scala;
    centro.z -= ((ora.y - era.y) * quota) / scala;
    if (altro) zoom(Math.hypot(ora.x - altro.x, ora.y - altro.y) / Math.max(20, Math.hypot(era.x - altro.x, era.y - altro.y)), (ora.x + altro.x) / 2, (ora.y + altro.y) / 2);
    else sistema();
  });
  const alza = (e: PointerEvent) => {
    if (fermo && e.type === 'pointerup') {
      const p = suTerra(fermo.x, fermo.y);
      Object.assign(cursore, p);
      suona('tocco');
      scegli(p);
    }
    fermo = null;
    dita.delete(e.pointerId);
  };
  tela.addEventListener('pointerup', alza);
  tela.addEventListener('pointercancel', alza);
  tela.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoom(Math.exp(-e.deltaY * 0.002), e.clientX, e.clientY);
  }, { passive: false });

  // --- disegno
  const siVede = (g: Segno) => g.tipo !== 'oggetto' || scala > CONFIG.mappa.oggetti;
  let chiesto = false;
  function chiedi(): void {
    if (chiesto) return;
    chiesto = true;
    requestAnimationFrame(() => {
      chiesto = false;
      if (pagina.isConnected) disegna();
    });
  }
  const famiglia = getComputedStyle(document.body).fontFamily;
  function disegna(): void {
    const c = tela.getContext('2d')!;
    const d = tela.width / largo;
    c.setTransform(d, 0, 0, d, 0, 0);
    c.fillStyle = NOTTE;
    c.fillRect(0, 0, largo, alto);
    const o = suSchermo({ x: -mezzo, z: -mezzo });
    c.fillStyle = '#184a70';
    c.fillRect(o.x, o.y, LUOGHI.lato * scala, LUOGHI.lato * scala);
    if (foto) c.drawImage(foto, o.x, o.y, LUOGHI.lato * scala, LUOGHI.lato * scala);
    costruito(c);
    const la = verso();
    if (la) {
      const [a, b] = [suSchermo(io), suSchermo(la)];
      c.setLineDash([10, 8]);
      for (const [colore, w] of [[NOTTE, 5], [GIALLO, 2.5]] as const) {
        c.strokeStyle = colore;
        c.lineWidth = w;
        c.beginPath();
        c.moveTo(a.x, a.y);
        c.lineTo(b.x, b.y);
        c.stroke();
      }
      c.setLineDash([]);
    }
    // i nomi stanno alla larga dalla scritta in alto e dalla scheda in basso
    const occupato: [number, number, number, number][] = [aiuto, scheda].map((x) => {
      const r = x.getBoundingClientRect();
      return [r.left - 4, r.top - 4, r.right + 4, r.bottom + 4];
    });
    // chi conta di più si disegna per ultimo e scrive il suo nome per primo
    for (const g of [...segni].reverse()) if (siVede(g)) simbolo(c, g);
    if (meta && meta.raggio * scala > 6) {
      const q = suSchermo(meta);
      c.fillStyle = 'rgb(255 181 46 / 0.25)';
      c.strokeStyle = GIALLO;
      c.lineWidth = 2.5;
      c.beginPath();
      c.arc(q.x, q.y, meta.raggio * scala, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    if (la) spillo(c, suSchermo(la));
    for (const g of segni) if (siVede(g) && (g.tipo !== 'oggetto' || scala > CONFIG.mappa.nomi)) scritta(c, g, occupato);
    if (scelto) {
      const q = suSchermo(scelto.p);
      anello(c, q.x, q.y, 17);
    }
    if (ingressi.fonte !== 'dita') mirino(c, suSchermo(cursore));
  }
  /** Pista, case e moli, dagli stessi ostacoli contro cui si urta. */
  function costruito(c: CanvasRenderingContext2D): void {
    c.fillStyle = '#7d7f7d';
    for (const [x0, z0, x1, z1] of gioco.costruzioni.asfalti) {
      const q = suSchermo({ x: x0, z: z0 });
      c.fillRect(q.x, q.y, Math.max(1, (x1 - x0) * scala), Math.max(1, (z1 - z0) * scala));
    }
    const { pista: p } = LUOGHI;
    const a = suSchermo({ x: p.x - p.larga / 2, z: p.z - p.lunga / 2 });
    c.fillStyle = '#4c4f52';
    c.fillRect(a.x, a.y, Math.max(3, p.larga * scala), p.lunga * scala);
    c.strokeStyle = 'rgb(255 255 255 / 0.85)';
    c.lineWidth = 1;
    c.strokeRect(a.x, a.y, Math.max(3, p.larga * scala), p.lunga * scala);
    c.fillStyle = 'rgb(66 48 38 / 0.85)';
    for (const k of gioco.costruzioni.ostacoli) {
      const [w, h] = k.forma === 'scatola' ? [k.mezzi[0], k.mezzi[2]] : [k.raggio, k.raggio];
      if (Math.max(w, h) * scala < 1 || Math.min(w, h) < 2) continue;
      const q = suSchermo(k);
      if (q.x < -60 || q.y < -60 || q.x > largo + 60 || q.y > alto + 60) continue;
      c.save();
      c.translate(q.x, q.y);
      c.rotate(k.forma === 'scatola' ? -(k.giro ?? 0) : 0);
      c.fillRect(-w * scala, -h * scala, w * 2 * scala, h * 2 * scala);
      c.restore();
    }
  }
  function anello(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
    for (const [colore, w] of [[NOTTE, 6], ['#fff', 3]] as const) {
      c.strokeStyle = colore;
      c.lineWidth = w;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.stroke();
    }
  }
  function simbolo(c: CanvasRenderingContext2D, g: Segno): void {
    const { x, y } = suSchermo(g);
    c.lineWidth = 2;
    c.strokeStyle = NOTTE;
    c.fillStyle = g.tipo === 'mio' ? GIALLO : g.tipo === 'persona' ? '#ff6a3d' : '#fff';
    c.beginPath();
    if (g.tipo === 'mio' || g.tipo === 'elicottero') {
      // freccia nel verso del muso
      const v = g.tipo === 'mio' ? s.volo : [...s.voli.values()].find((u) => u !== s.volo)!;
      const r = g.tipo === 'mio' ? 15 : 10;
      const [cos, sen] = [Math.cos(v.letture.prua), Math.sin(v.letture.prua)];
      for (const [px, py] of [[0, -1], [0.72, 0.85], [0, 0.45], [-0.72, 0.85]] as const) c.lineTo(x + (px * cos - py * sen) * r, y + (px * sen + py * cos) * r);
      c.closePath();
    } else if (g.tipo === 'oggetto') c.rect(x - 4, y - 4, 8, 8);
    else c.arc(x, y, g.luogo?.parti ? 7 : 5, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    if (g.luogo?.parti) {
      c.fillStyle = NOTTE;
      c.font = `800 10px ${famiglia}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('H', x, y + 0.5);
    }
  }
  function spillo(c: CanvasRenderingContext2D, { x, y }: { x: number; y: number }): void {
    c.beginPath();
    c.arc(x, y - 24, 11, Math.PI * 0.85, Math.PI * 0.15);
    c.lineTo(x, y);
    c.closePath();
    c.fillStyle = GIALLO;
    c.strokeStyle = NOTTE;
    c.lineWidth = 2.5;
    c.fill();
    c.stroke();
    c.beginPath();
    c.arc(x, y - 25, 4, 0, Math.PI * 2);
    c.fillStyle = NOTTE;
    c.fill();
  }
  function scritta(c: CanvasRenderingContext2D, g: Segno, occupato: [number, number, number, number][]): void {
    const { x, y } = suSchermo(g);
    const grande = g.tipo === 'luogo' || g.tipo === 'mio';
    const testo = g.tipo === 'mio' ? 'Tu' : g.nome;
    c.font = `${grande ? 700 : 600} ${grande ? 17 : 14}px ${famiglia}`;
    c.textAlign = 'left';
    c.textBaseline = 'middle';
    const w = c.measureText(testo).width;
    const alta = grande ? 11 : 9;
    // a destra del simbolo, poi a sinistra, sotto, sopra: il primo posto libero
    const r = g.tipo === 'mio' ? 28 : 22;
    const posti: [number, number][] = [[x + r, y], [x - r - w, y], [x - w / 2, y + r + 8], [x - w / 2, y - r - 8]];
    const libero = posti.find(([a, b]) => a > 4 && a + w < largo - 4 && !occupato.some(([p, q, r, t]) => a < r && a + w > p && b - alta < t && b + alta > q));
    if (!libero) return;
    const [a, b] = libero;
    occupato.push([a, b - alta, a + w, b + alta]);
    c.lineJoin = 'round';
    c.lineWidth = 4.5;
    c.strokeStyle = 'rgb(18 24 29 / 0.85)';
    c.strokeText(testo, a, b);
    c.fillStyle = g.tipo === 'mio' ? GIALLO : '#fff';
    c.fillText(testo, a, b);
  }
  function mirino(c: CanvasRenderingContext2D, { x, y }: { x: number; y: number }): void {
    for (const [colore, w] of [[NOTTE, 5], [GIALLO, 2.5]] as const) {
      c.strokeStyle = colore;
      c.lineWidth = w;
      c.beginPath();
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        c.moveTo(x + a * 7, y + b * 7);
        c.lineTo(x + a * 24, y + b * 24);
      }
      c.stroke();
    }
  }

  const cambiaMezzo = () => {
    // la legenda del controller sta in basso, con le icone dei tasti
    aiuto.hidden = ingressi.fonte === 'controller';
    aiuto.textContent = ingressi.fonte === 'dita' ? 'Tocca un punto o un nome. Trascina per spostarti, allarga due dita per ingrandire' : 'Frecce: cursore. + e −: zoom. Invio: destinazione. P: parti da qui. M: chiudi';
    // senza dita vale sempre ciò che sta sotto il cursore
    if (ingressi.fonte !== 'dita') scegli(cursore);
    chiedi();
  };
  ingressi.alCambio.add(cambiaMezzo);
  addEventListener('resize', misura);
  [largo, alto] = [innerWidth, innerHeight];
  scala = Math.max(minima(), CONFIG.mappa.apertura);
  centro.x = io.x;
  centro.z = io.z;
  misura();
  scrivi();
  cambiaMezzo();
  carica().then((im) => {
    foto = im;
    chiedi();
  }, (e: unknown) => {
    registraErrore(e);
    nota.textContent = 'Il disegno della mappa non si è scaricato: i nomi e le distanze valgono lo stesso';
  });

  return {
    chiudi,
    scatta: (a) => {
      if (a === 'mappaDestinazione') destinazione();
      else if (a === 'mappaParti') partenza();
      else if (a === 'mappaChiudi') (suona('tocco'), chiudi());
    },
    segui: (dt) => {
      const l = curvaCoppia(ingressi.levetta('mappaCursore'), 1);
      const k = ingressi.tastiera.verso('mappaCursore');
      const [x, y] = [l.x + k.x, l.y + k.y];
      const z = ingressi.quanto('mappaAvvicina') - ingressi.quanto('mappaAllontana');
      if (z) {
        const q = suSchermo(cursore);
        zoom(Math.exp(z * CONFIG.mappa.zoom * dt), q.x, q.y);
      }
      if (x || y) {
        const passo = (CONFIG.mappa.cursore * dt) / scala;
        cursore.x = limita(cursore.x + x * passo, -mezzo, mezzo);
        cursore.z = limita(cursore.z - y * passo, -mezzo, mezzo);
        // vicino al bordo dello schermo la mappa scorre sotto il cursore
        const q = suSchermo(cursore);
        const [bx, by] = [largo * 0.18, alto * 0.22];
        centro.x += (Math.min(0, q.x - bx) + Math.max(0, q.x - (largo - bx))) / scala;
        centro.z += (Math.min(0, q.y - by) + Math.max(0, q.y - (alto - by))) / scala;
        sistema();
      }
      if (x || y || z) scegli(cursore);
    },
  };
}
