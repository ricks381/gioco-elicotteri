import { el, tasto } from './dom';
import { suona } from '../audio/motore';

/** Riga delle impostazioni con pochi valori tra cui scegliere. */
export function rigaScelta<T>(nome: string, voci: readonly [T, string][], leggi: () => T, scrivi: (v: T) => void, spiega?: (v: T) => string): HTMLElement {
  const nota = el('span', 'nota');
  const gruppo = el('div', 'scelta');
  gruppo.setAttribute('role', 'group');
  gruppo.setAttribute('aria-label', nome);
  const tasti = voci.map(([valore, testo]) => {
    const b = tasto(testo, '', () => {
      scrivi(valore);
      mostra();
      suona('tocco');
    });
    gruppo.append(b);
    return [valore, b] as const;
  });
  const mostra = () => {
    for (const [v, b] of tasti) b.setAttribute('aria-pressed', String(v === leggi()));
    nota.textContent = spiega?.(leggi()) ?? '';
  };
  mostra();
  return el('div', 'riga', el('div', '', el('span', '', nome), nota), gruppo);
}

/** Riga con un cursore. `scrivi` riceve anche se il dito si è alzato: è il momento di salvare. */
export function rigaCursore(nome: string, [min, max]: readonly [number, number], passo: number, leggi: () => number, scrivi: (v: number, fine: boolean) => void, testo: (v: number) => string): HTMLElement {
  const valore = el('span', 'nota');
  const c = el('input');
  Object.assign(c, { type: 'range', min: String(min), max: String(max), step: String(passo) });
  c.value = String(leggi());
  c.setAttribute('aria-label', nome);
  const mostra = () => (valore.textContent = testo(leggi()));
  for (const tipo of ['input', 'change'] as const) {
    c.addEventListener(tipo, () => {
      scrivi(Number(c.value), tipo === 'change');
      mostra();
    });
  }
  mostra();
  return el('div', 'riga', el('div', '', el('span', '', nome), valore), c);
}
