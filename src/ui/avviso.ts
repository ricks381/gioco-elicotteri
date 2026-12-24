import { el } from './dom';

let vivo: { corpo: HTMLElement; timer: number } | null = null;

/** Scritta in basso che non blocca nulla, valida in ogni schermata. Restituisce la funzione che la toglie. */
export function avviso(contenuto: (Node | string)[], secondi = 4): () => void {
  vivo?.corpo.remove();
  clearTimeout(vivo?.timer);
  const corpo = el('p', 'avviso', ...contenuto);
  corpo.setAttribute('role', 'status');
  document.body.append(corpo);
  const togli = () => {
    corpo.remove();
    if (vivo?.corpo === corpo) vivo = null;
  };
  vivo = { corpo, timer: window.setTimeout(togli, secondi * 1000) };
  return togli;
}
