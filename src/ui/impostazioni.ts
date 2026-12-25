import { scelteCambiate } from '../audio/motore';
import type { Gioco } from '../core/gioco';
import { PREDEFINITE, salvaImpostazioni, type Impostazioni } from '../core/impostazioni';
import type { IdAzione } from '../input/azioni';
import type { Ingressi } from '../input/ingressi';
import { schedaController } from './controller';
import { el, numero, tasto, tastoChiudi } from './dom';
import { posto, type NomeComando } from './leve';
import { rigaCursore, rigaScelta } from './righe';
import { schedaSalvataggio } from './salvataggio';
import { Scritta } from './scritte';
import { schedaSuoni } from './suoni';
import type { InterfacciaVolo } from './volo';

/** Scheda aperta l'ultima volta: riaprendo si riparte da lì. */
let ultima: 'Gioco' | 'Suoni' | 'Controller' | 'Salvataggio' = 'Gioco';

/** Pagina delle impostazioni: ogni scelta vale subito e resta salvata su questo iPad. */
export function mostraImpostazioni(gioco: Gioco, volo: InterfacciaVolo, ingressi: Ingressi, cambiate: () => void): void {
  const i = gioco.impostazioni;
  const salva = () => {
    salvaImpostazioni(i);
    cambiate();
  };

  function scelta<K extends keyof Impostazioni>(nome: string, chiave: K, voci: [Impostazioni[K], string][], spiega?: (v: Impostazioni[K]) => string): HTMLElement {
    return rigaScelta(nome, voci, () => i[chiave], (v) => {
      i[chiave] = v;
      salva();
    }, spiega);
  }

  const cursore = (nome: string, chiave: 'sensibilita' | 'grandezza' | 'opacita', minimo: number, massimo: number): HTMLElement =>
    rigaCursore(nome, [minimo, massimo], 0.05, () => i[chiave], (v, fine) => {
      i[chiave] = v;
      if (fine) salva();
      else cambiate();
    }, (v) => `${numero(v * 100)}%`);

  /** Riga che cambia la stessa cosa di un'azione del controller. */
  const di = (a: IdAzione, r: HTMLElement): HTMLElement => {
    r.dataset.azione = a;
    return r;
  };

  const schede = el('div', 'scelta schede');
  schede.dataset.schede = '';
  const corpo = el('div', 'corpo-scheda');
  const apri = (quale: typeof ultima) => {
    ultima = quale;
    for (const b of schede.children) b.setAttribute('aria-pressed', String(b.textContent === quale));
    corpo.replaceChildren(...(quale === 'Gioco' ? [schedaGioco()] : quale === 'Suoni' ? schedaSuoni(gioco, salva) : quale === 'Controller' ? schedaController(ingressi, () => apri('Controller')) : schedaSalvataggio(gioco, ingressi, () => apri('Salvataggio'))));
  };
  schede.append(...(['Gioco', 'Suoni', 'Controller', 'Salvataggio'] as const).map((n) => tasto(n, '', () => {
    apri(n);
    pagina.scrollTop = 0;
  })));
  const pagina = el('section', 'pagina impostazioni', el('header', '', el('h1', '', 'Impostazioni'), schede, tastoChiudi(() => pagina.remove())), corpo);

  const schedaGioco = () =>
    el(
      'div',
      'colonne',
      el(
        'div',
        '',
        el('h2', '', 'Volo'),
        di('modalita', scelta('Pilotaggio', 'modalita', [['assistita', 'Assistito'], ['realistica', 'Realistico']], (v) =>
          v === 'assistita' ? 'Se lasci le leve si livella, si ferma e tiene la quota.' : 'Nessun aiuto. La leva sinistra resta dove la lasci e devi compensare la rotazione.',
        )),
        scelta('Accensione', 'avvioRapido', [[true, '5 secondi'], [false, '25 secondi']]),
        scelta('Vento', 'vento', [['calmo', 'Calmo'], ['leggero', 'Leggero'], ['forte', 'Forte']]),
        scelta('Mare', 'mare', [['calmo', 'Calmo'], ['mosso', 'Mosso'], ['agitato', 'Agitato'], ['tempesta', 'Tempesta']]),
        scelta('Carburante', 'carburante', [[true, 'Si consuma'], [false, 'Infinito']]),
        el('h2', '', 'Schermo'),
        di('hud', scelta('Strumenti', 'hud', [['completo', 'Completi'], ['minimo', 'Minimi'], ['spento', 'Spenti']])),
        scelta('Vista dal gancio', 'riquadro', [[true, 'Accesa'], [false, 'Spenta']], () => 'Riquadro in alto a sinistra quando la corda è calata.'),
      ),
      el(
        'div',
        '',
        el('h2', '', 'Leve a schermo'),
        cursore('Sensibilità', 'sensibilita', 0.5, 1.5),
        cursore('Grandezza', 'grandezza', 0.8, 1.4),
        cursore('Visibilità', 'opacita', 0.4, 1.6),
        scelta('Spingere in su la sinistra', 'invertiSali', [[false, 'Sale'], [true, 'Scende']]),
        scelta('Spingere in su la destra', 'invertiAvanti', [[false, 'Avanti'], [true, 'Indietro']]),
        scelta('Mano', 'mancino', [[false, 'Destra'], [true, 'Mancina']], (v) => (v ? 'Leve scambiate di lato.' : '')),
        el('div', 'riga', tasto('Sposta le leve', '', () => spostaComandi(gioco, volo, ingressi, pagina)), tasto('Torna ai valori iniziali', '', () => {
          Object.assign(i, structuredClone(PREDEFINITE));
          salva();
          scelteCambiate();
          apri('Gioco');
        })),
      ),
    );
  apri(ultima);
  document.body.append(pagina);
}

/** Leve, Hovering e Gancio si trascinano dove fa comodo. */
function spostaComandi(gioco: Gioco, volo: InterfacciaVolo, ingressi: Ingressi, pagina: HTMLElement): void {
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
    const porta = (px: number, py: number) => {
      const x = Math.min(1, Math.max(0, px / innerWidth));
      const y = Math.min(1, Math.max(0, py / innerHeight));
      i.posti[nome] = { x: i.mancino ? 1 - x : x, y };
      metti();
    };
    m.addEventListener('pointermove', (e) => {
      if (presa?.id === e.pointerId) porta(e.clientX + presa.dx, e.clientY + presa.dy);
    });
    // col controller la sposta la levetta destra
    m.addEventListener('trascina', (e) => {
      const { dx, dy } = (e as CustomEvent<{ dx: number; dy: number }>).detail;
      const p = posto(nome, i);
      porta(p.x + dx, p.y + dy);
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
  const guida = new Scritta(el('p'), ingressi);
  guida.scrivi('{naviga|Trascina leve e pulsanti dove ti è più comodo|Scegli un comando con la croce e spostalo con la levetta destra}');
  const strato = el(
    'div',
    'sposta',
    el('div', 'istruzioni', guida.corpo, el('div', '', tastoChiudi(() => {
      salvaImpostazioni(i);
      removeEventListener('resize', metti);
      strato.remove();
      volo.mostraPerSpostare(false);
      pagina.hidden = false;
    }, 'Fatto'), tasto('Rimetti a posto', '', () => {
      i.posti = {};
      metti();
    }))),
    ...maniglie.map(([, m]) => m),
  );
  addEventListener('resize', metti);
  document.body.append(strato);
  metti();
}
