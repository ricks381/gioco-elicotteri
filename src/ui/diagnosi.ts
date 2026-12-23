import { type Capacita, leggiCapacita } from '../core/dispositivo';
import { ultimiErrori } from '../core/errori';
import type { Gioco } from '../core/gioco';
import { el, numero, tabella, tasto, testoVersione } from './dom';

const righeCapacita = (c: Capacita): [string, string][] => [
  ['Modello', `${c.dispositivo} · ${c.sistema}`],
  ['Schermo', c.schermata],
  ['Grafica', c.grafica],
  ['Scheda video', c.scheda],
  ['Texture compresse', c.texture],
];

/** Pagina da fotografare: sta tutta in una schermata di iPad in orizzontale. */
export async function mostraDiagnosi(gioco: Gioco): Promise<void> {
  if (document.querySelector('.diagnosi')) return;
  const vive = el('div');
  const fisica = el('div', '', tabella([['Rapier', 'prova in corso…']]));
  const errori = el('pre', 'errori');
  const dita = el('div', 'dita', 'Appoggia qui tutte le dita insieme');
  let massimo = 0;
  const conta = (ev: TouchEvent) => {
    ev.preventDefault();
    massimo = Math.max(massimo, ev.touches.length);
    dita.textContent = `Dita sentite: ${ev.touches.length} · massimo ${massimo}`;
  };
  for (const tipo of ['touchstart', 'touchmove', 'touchend'] as const) dita.addEventListener(tipo, conta, { passive: false });

  const chiudi = () => {
    clearInterval(timer);
    pagina.remove();
  };
  const capacita = await leggiCapacita(gioco.motore);
  // due tocchi veloci non devono aprirne due
  if (document.querySelector('.diagnosi')) return;
  const pagina = el(
    'section',
    'pagina diagnosi',
    el('header', '', el('h1', '', 'Diagnosi'), el('p', '', 'Fai uno screenshot di questa pagina e mandamelo.'), tasto('Chiudi', 'primario', chiudi)),
    el(
      'div',
      'colonne',
      el('div', '', el('h2', '', 'Dispositivo'), tabella(righeCapacita(capacita)), el('h2', '', 'Limiti della scheda video'), tabella(capacita.limiti)),
      el('div', '', el('h2', '', 'Prestazioni adesso'), vive, el('h2', '', 'Fisica'), fisica, el('h2', '', 'Dita'), dita),
    ),
    el('h2', '', 'Ultimi errori'),
    errori,
    el('footer', '', testoVersione()),
  );

  const aggiorna = () => {
    const m = gioco.misure();
    vive.replaceChildren(
      tabella([
        ['Fotogrammi al secondo', `${numero(m.fpsMedi)} medi · ${numero(m.fpsMinimi)} minimi`],
        ['Tempo per fotogramma', `${numero(m.msMedi, 1)} ms · processore ${numero(m.msCpu, 1)} · grafica ${m.msGpu === null ? 'non misurabile' : numero(m.msGpu, 1)}`],
        ['Risoluzione di disegno', `${m.larghezza} × ${m.altezza}`],
        ['Disegni e triangoli', `${numero(m.disegni)} · ${numero(m.triangoli)}`],
        ['Memoria video', `${numero(m.memoria / 1048576)} MB`],
      ]),
    );
    errori.textContent = ultimiErrori().join('\n') || 'Nessuno';
  };
  document.body.append(pagina);
  aggiorna();
  const timer = setInterval(aggiorna, 1000);
  import('../core/fisicaProva').then((f) => f.provaRapier()).then(
    (r) => fisica.replaceChildren(tabella([['Rapier', `${r.versione} · 1 secondo di 60 casse in ${numero(r.ms, 1)} ms`]])),
    (e) => fisica.replaceChildren(tabella([['Rapier', `non funziona: ${String(e)}`]])),
  );
}
