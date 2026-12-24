import { CONFIG } from '../config';
import { AZIONI, esiste, type IdAzione } from '../input/azioni';
import type { Ingressi } from '../input/ingressi';
import { impronta } from '../input/lettore';
import { Pressioni } from '../input/pressioni';
import { TASTI } from '../input/schemi';
import { animaController, disegnaController } from './disegnoController';
import { el, numero, tabella, tasto, testoVersione } from './dom';
import { NOMI_PEZZI } from './glifi';

const due = (n: number) => numero(n, 2).replace('-', '−');
const coppia = (c: { x: number; y: number }) => `${due(c.x)} ; ${due(c.y)}`;

/** Pagina da fotografare: tutto ciò che il gioco legge dal controller, prima e dopo la zona morta, e cosa ne fa. I tasti qui non comandano nulla. */
export function mostraProvaController(ingressi: Ingressi): void {
  if (document.querySelector('.prova-controller')) return;
  const svg = disegnaController(null);
  const dati = el('div');
  const chip = TASTI.map((t) => el('span', 'chip', el('b', '', t === 'Giu' ? 'Giù' : t), el('i')));
  const grezzi = el('p', 'nota');
  const azione = el('b', '', 'nessuna');
  const adesso = el('p', 'adesso');
  const esci = el('i');
  const pressioni = new Pressioni();
  // iPadOS può togliere il controller alla pagina quando si preme un tasto: qui si vede quale
  const focus = { perso: 0, parla: false, con: '', prima: '' };
  const perso = () => {
    focus.perso++;
    focus.prima = impronta();
    focus.con = ingressi.premuti;
  };
  addEventListener('blur', perso);
  let vivo = true;
  const chiudi = () => {
    vivo = false;
    removeEventListener('blur', perso);
    pagina.remove();
    ingressi.interrompi();
  };
  const pagina = el(
    'section',
    'pagina prova-controller',
    el('header', '', el('h1', '', 'Prova del controller'), el('p', '', 'Fai uno screenshot di questa pagina e mandamelo.'), tasto('Chiudi', 'primario', chiudi)),
    el(
      'div',
      'colonne',
      el('div', '', el('div', 'con-disegno', svg), el('p', 'azione-viva', 'Azione attivata: ', azione), adesso, el('p', 'uscita', 'Per uscire tieni premuto B per due secondi, o tocca Chiudi', esci)),
      el('div', '', el('h2', '', 'Controller'), dati, el('h2', '', 'Tasti, da 0 a 1'), el('div', 'chips', ...chip), el('h2', '', 'Come li dà Safari'), grezzi),
    ),
    el('footer', '', testoVersione()),
  );
  pagina.dataset.ascolto = 'diretto';
  document.body.append(pagina);

  let prima = performance.now();
  let conB = 0;
  const gira = (ora: number) => {
    if (!vivo || !pagina.isConnected) return;
    const dt = Math.min(0.1, Math.max(0, (ora - prima) / 1000));
    prima = ora;
    const p = ingressi.lettore.pad;
    const { scelte: s, schema } = ingressi;
    if (focus.perso && !document.hasFocus() && impronta() !== focus.prima) focus.parla = true;
    animaController(svg, p);
    dati.replaceChildren(
      tabella([
        ['Nome', p?.id ?? 'Premi un tasto del controller'],
        ['Disposizione dei tasti', !p ? '—' : p.standard ? 'standard' : p.id in ingressi.guidate ? 'imparata con la procedura guidata' : `non standard${p.disposizione && ` (${p.disposizione})`}`],
        ['Schema', `${{ classico: 'Classico', simulatore: 'Simulatore', personale: 'Personalizzato' }[s.schema]}${s.scambiaLevette ? ', levette scambiate' : ''}`],
        ['Levetta sinistra', p ? `${coppia(p.levetteGrezze.sinistra)} → ${coppia(p.levette.sinistra)}` : '—'],
        ['Levetta destra', p ? `${coppia(p.levetteGrezze.destra)} → ${coppia(p.levette.destra)}` : '—'],
        ['Grilletti LT e RT', p ? `${due(p.grezzi.LT)} → ${due(p.tasti.LT)} · ${due(p.grezzi.RT)} → ${due(p.tasti.RT)}` : '—'],
        ['Controller tolto da iPadOS', focus.perso ? `${focus.perso} volte${focus.con && `, con ${focus.con}`} · dopo ${focus.parla ? 'si sente ancora' : 'non si sente'}` : 'mai'],
        ['Zona morta', `levette ${due(s.mortaLevette)} · grilletti ${due(s.mortaGrilletti)}`],
      ]),
    );
    TASTI.forEach((t, i) => {
      const v = p?.grezzi[t] ?? 0;
      chip[i]!.dataset.giu = String(v > 0);
      chip[i]!.lastElementChild!.textContent = due(v);
    });
    grezzi.textContent = p ? `Assi: ${p.assi.map(due).join(' · ')} — ${p.pulsanti.length} tasti` : 'Nessun controller visibile. Safari lo mostra solo dopo che hai premuto un tasto.';
    // le stesse regole del volo, ma qui le azioni si leggono e basta
    const scattate = pressioni.passo(dt, (t) => p?.tasti[t] ?? 0, schema.tasti, (a) => (CONFIG.controller.tempi[a] ?? CONFIG.controller.breve) * s.tieni);
    const spinte: string[] = [];
    if (p) {
      for (const l of ['sinistra', 'destra'] as const) {
        const u = schema.levette[l];
        if (u && (p.levette[l].x || p.levette[l].y)) spinte.push(u === 'saliRuota' ? 'Sali, scendi, ruota' : AZIONI[u].nome);
      }
      for (const [a, v] of pressioni.tenute) if (esiste(a)) spinte.push(`${AZIONI[a].nome} ${numero(v * 100)}%`);
    }
    const nome = (a: IdAzione) => (esiste(a) ? AZIONI[a].nome : `${AZIONI[a].nome} (arriverà più avanti)`);
    if (scattate.length) azione.textContent = nome(scattate[scattate.length - 1]!);
    const testo = pressioni.cerchio ? `${NOMI_PEZZI[pressioni.cerchio.tasto]} premuto: ${nome(pressioni.cerchio.azione)} ${numero(pressioni.cerchio.quanto * 100)}%` : spinte.join(' · ');
    adesso.textContent = testo || 'Muovi qualcosa: qui leggi cosa succede in volo';
    conB = p && p.tasti.B > 0 ? conB + dt : 0;
    esci.style.transform = `scaleX(${Math.min(1, conB / 2).toFixed(3)})`;
    if (conB >= 2) return chiudi();
    requestAnimationFrame(gira);
  };
  requestAnimationFrame(gira);
}
