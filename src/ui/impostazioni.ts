import type { Gioco } from '../core/gioco';
import { PREDEFINITE, salvaImpostazioni, type Impostazioni } from '../core/impostazioni';
import { el, numero, tasto } from './dom';
import { posto, type NomeComando } from './leve';
import { suona } from './suoni';
import type { InterfacciaVolo } from './volo';

/** Pagina delle impostazioni: ogni scelta vale subito e resta salvata su questo iPad. */
export function mostraImpostazioni(gioco: Gioco, volo: InterfacciaVolo, cambiate: () => void): void {
  const i = gioco.impostazioni;
  const salva = () => {
    salvaImpostazioni(i);
    cambiate();
  };

  function scelta<K extends keyof Impostazioni>(nome: string, chiave: K, voci: [Impostazioni[K], string][], spiega?: (v: Impostazioni[K]) => string): HTMLElement {
    const nota = el('span', 'nota');
    const gruppo = el('div', 'scelta');
    gruppo.setAttribute('role', 'group');
    gruppo.setAttribute('aria-label', nome);
    const tasti = voci.map(([valore, testo]) => {
      const b = tasto(testo, '', () => {
        i[chiave] = valore;
        mostra();
        salva();
        suona('tocco');
      });
      gruppo.append(b);
      return [valore, b] as const;
    });
    const mostra = () => {
      for (const [v, b] of tasti) b.setAttribute('aria-pressed', String(v === i[chiave]));
      nota.textContent = spiega?.(i[chiave]) ?? '';
    };
    mostra();
    return el('div', 'riga', el('div', '', el('span', '', nome), nota), gruppo);
  }

  function cursore(nome: string, chiave: 'sensibilita' | 'grandezza' | 'opacita', minimo: number, massimo: number): HTMLElement {
    const valore = el('span', 'nota');
    const c = el('input');
    Object.assign(c, { type: 'range', min: String(minimo), max: String(massimo), step: '0.05' });
    c.value = String(i[chiave]);
    c.setAttribute('aria-label', nome);
    const mostra = () => (valore.textContent = `${numero(i[chiave] * 100)}%`);
    c.addEventListener('input', () => {
      i[chiave] = Number(c.value);
      mostra();
      cambiate();
    });
    c.addEventListener('change', salva);
    mostra();
    return el('div', 'riga', el('div', '', el('span', '', nome), valore), c);
  }

  const pagina = el(
    'section',
    'pagina impostazioni',
    el('header', '', el('h1', '', 'Impostazioni'), tasto('Chiudi', 'primario', () => pagina.remove())),
    el(
      'div',
      'colonne',
      el(
        'div',
        '',
        el('h2', '', 'Volo'),
        scelta('Pilotaggio', 'modalita', [['assistita', 'Assistito'], ['realistica', 'Realistico']], (v) =>
          v === 'assistita' ? 'Se lasci le leve si livella, si ferma e tiene la quota.' : 'Nessun aiuto. La leva sinistra resta dove la lasci e devi compensare la rotazione.',
        ),
        scelta('Accensione', 'avvioRapido', [[true, '5 secondi'], [false, '25 secondi']]),
        scelta('Vento', 'vento', [['calmo', 'Calmo'], ['leggero', 'Leggero'], ['forte', 'Forte']]),
        scelta('Carburante', 'carburante', [[true, 'Si consuma'], [false, 'Infinito']]),
        el('h2', '', 'Schermo e suoni'),
        scelta('Strumenti', 'hud', [['completo', 'Completi'], ['minimo', 'Minimi'], ['spento', 'Spenti']]),
        scelta('Vista dal gancio', 'riquadro', [[true, 'Accesa'], [false, 'Spenta']], () => 'Riquadro in alto a sinistra quando la corda è calata.'),
        scelta('Suoni dei pulsanti', 'suoni', [[true, 'Accesi'], [false, 'Spenti']]),
      ),
      el(
        'div',
        '',
        el('h2', '', 'Leve'),
        cursore('Sensibilità', 'sensibilita', 0.5, 1.5),
        cursore('Grandezza', 'grandezza', 0.8, 1.4),
        cursore('Visibilità', 'opacita', 0.4, 1.6),
        scelta('Spingere in su la sinistra', 'invertiSali', [[false, 'Sale'], [true, 'Scende']]),
        scelta('Spingere in su la destra', 'invertiAvanti', [[false, 'Avanti'], [true, 'Indietro']]),
        scelta('Mano', 'mancino', [[false, 'Destra'], [true, 'Mancina']], (v) => (v ? 'Leve scambiate di lato.' : '')),
        el('div', 'riga', tasto('Sposta le leve', '', () => spostaComandi(gioco, volo, pagina)), tasto('Torna ai valori iniziali', '', () => {
          Object.assign(i, structuredClone(PREDEFINITE));
          salva();
          pagina.remove();
          mostraImpostazioni(gioco, volo, cambiate);
        })),
      ),
    ),
  );
  document.body.append(pagina);
}

/** Leve, Hovering e Gancio si trascinano dove fa comodo. */
function spostaComandi(gioco: Gioco, volo: InterfacciaVolo, pagina: HTMLElement): void {
  const i = gioco.impostazioni;
  pagina.hidden = true;
  volo.mostraPerSpostare(true);
  const maniglie = (['sinistra', 'destra', 'hovering', 'gancio'] as NomeComando[]).map((nome) => {
    const m = el('div', `maniglia ${nome}`);
    m.setAttribute('aria-label', nome === 'hovering' ? 'Pulsante Hovering' : nome === 'gancio' ? 'Pulsanti del gancio' : `Leva ${nome}`);
    let presa: { id: number; dx: number; dy: number } | null = null;
    m.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      m.setPointerCapture(e.pointerId);
      const p = posto(nome, i);
      presa = { id: e.pointerId, dx: p.x - e.clientX, dy: p.y - e.clientY };
    });
    m.addEventListener('pointermove', (e) => {
      if (presa?.id !== e.pointerId) return;
      const x = Math.min(1, Math.max(0, (e.clientX + presa.dx) / innerWidth));
      const y = Math.min(1, Math.max(0, (e.clientY + presa.dy) / innerHeight));
      i.posti[nome] = { x: i.mancino ? 1 - x : x, y };
      metti();
    });
    for (const t of ['pointerup', 'pointercancel']) m.addEventListener(t, () => (presa = null));
    m.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
    return [nome, m] as const;
  });
  const metti = () => {
    volo.disponi();
    for (const [nome, m] of maniglie) {
      const p = posto(nome, i);
      m.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
    }
  };
  const strato = el(
    'div',
    'sposta',
    el('div', 'istruzioni', el('p', '', 'Trascina leve e pulsanti dove ti è più comodo'), el('div', '', tasto('Fatto', 'primario', () => {
      salvaImpostazioni(i);
      removeEventListener('resize', metti);
      strato.remove();
      volo.mostraPerSpostare(false);
      pagina.hidden = false;
    }), tasto('Rimetti a posto', '', () => {
      i.posti = {};
      metti();
    }))),
    ...maniglie.map(([, m]) => m),
  );
  addEventListener('resize', metti);
  document.body.append(strato);
  metti();
}
