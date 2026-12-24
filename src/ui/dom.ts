/** Crea un elemento con classe, testo e figli. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, classe = '', ...figli: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  e.append(...figli);
  return e;
}

export function tasto(testo: string, classe: string, tocco: () => void): HTMLButtonElement {
  const b = el('button', `tasto ${classe}`.trim(), testo);
  b.type = 'button';
  b.addEventListener('click', tocco);
  return b;
}

/** Pulsante che chiude una schermata: con il controller lo fa anche B. */
export function tastoChiudi(tocco: () => void, testo = 'Chiudi'): HTMLButtonElement {
  const b = tasto(testo, 'primario', tocco);
  b.dataset.indietro = '';
  return b;
}

export function tabella(righe: [string, string][]): HTMLElement {
  return el('dl', 'tabella', ...righe.map(([k, v]) => el('div', '', el('dt', '', k), el('dd', '', v))));
}

export const numero = (n: number, decimali = 0): string =>
  n.toLocaleString('it-IT', { minimumFractionDigits: decimali, maximumFractionDigits: decimali });

/** Distanza da leggere in un attimo: "850 m", "3,2 km". */
export const distanza = (m: number): string => (m < 950 ? `${numero(Math.round(m / 10) * 10)} m` : `${numero(m / 1000, 1)} km`);

export function testoVersione(): string {
  const v = __VERSIONE__;
  const data = new Date(v.data).toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' });
  return `Versione ${v.numero} · ${data} · ${v.codice}`;
}
