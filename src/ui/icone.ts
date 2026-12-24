/** Icone disegnate a mano per i pulsanti piccoli, 24×24. */
const TRATTI = {
  telecamera: '<path d="M3 8.5h4l1.6-2.5h6.8L17 8.5h4v10.5H3z"/><circle cx="12" cy="13.5" r="3.6"/>',
  pausa: '<path d="M8.5 5v14M15.5 5v14" stroke-width="3.4"/>',
  pannello: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/>',
  luci: '<path d="M11 6.5H8.5a5.5 5.5 0 0 0 0 11H11zM14.5 8h6M14.5 12h6M14.5 16h6"/>',
  su: '<path d="M12 4.5v15M5.5 11L12 4.5 18.5 11" stroke-width="2.6"/>',
  giu: '<path d="M12 19.5v-15M5.5 13l6.5 6.5L18.5 13" stroke-width="2.6"/>',
  mappa: '<path d="M3.5 6.5l5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2zM9 4.5v13M15 6.5v13"/>',
  chiudi: '<path d="M6 6l12 12M18 6L6 18"/>',
} as const;

export function icona(nome: keyof typeof TRATTI): SVGSVGElement {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('class', 'icona');
  s.setAttribute('aria-hidden', 'true');
  s.innerHTML = TRATTI[nome];
  return s;
}
