import { ATTESA, Guidata, PASSI } from '../input/guidata';
import type { Ingressi } from '../input/ingressi';
import { salvaGuidate } from '../input/scelte';
import { avviso } from './avviso';
import { el, tasto } from './dom';
import { suona } from '../audio/motore';

/** Procedura guidata per un controller che non segue la disposizione standard. */
export function avviaGuidata(ingressi: Ingressi, id: string, rinuncia: () => void): void {
  if (document.querySelector('.cattura')) return;
  const g = new Guidata();
  const domanda = el('h1');
  const conto = el('p', 'nota');
  const pista = el('progress');
  pista.max = PASSI.length;
  const strato = el(
    'section',
    'cattura',
    el(
      'div',
      '',
      el('p', '', 'Questo controller non dice al gioco dove sono i suoi tasti: te li chiedo uno alla volta.'),
      domanda,
      pista,
      conto,
      el('div', '', tasto('Salta', '', () => g.salta()), tasto('Annulla', '', () => {
        rinuncia();
        chiudi();
      })),
    ),
  );
  strato.dataset.ascolto = 'diretto';
  strato.setAttribute('role', 'dialog');
  document.body.append(strato);

  let vivo = true;
  let prima = performance.now();
  const chiudi = () => {
    vivo = false;
    strato.remove();
    ingressi.interrompi();
  };
  const gira = (t: number) => {
    if (!vivo) return;
    const p = ingressi.lettore.pad;
    // scollegato a metà: si ricomincerà quando torna
    if (!p) return chiudi();
    if (g.passo(Math.min(0.1, Math.max(0, (t - prima) / 1000)), p.assi, p.pulsanti)) suona('acceso');
    prima = t;
    if (g.finita) {
      ingressi.lettore.impara(id, g.mappa);
      salvaGuidate(ingressi.guidate);
      chiudi();
      suona('bene');
      return void avviso(['Fatto: il controller è pronto. Per rifarlo: Impostazioni, Controller'], 5);
    }
    if (domanda.textContent !== g.chiede) domanda.textContent = g.chiede;
    pista.value = g.indice;
    const resta = Math.ceil(Math.min(ATTESA, g.resta));
    strato.dataset.pronta = String(g.pronta);
    conto.textContent = !g.pronta && p.pulsanti.some((x) => x > 0.3) ? 'Rilascia tutto…' : `${g.indice + 1} di ${PASSI.length}. Se non c’è, aspetta: passo alla prossima tra ${resta} s`;
    requestAnimationFrame(gira);
  };
  requestAnimationFrame(gira);
}
