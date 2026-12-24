import { AZIONI, esiste, type IdAzione } from '../input/azioni';
import type { Pad } from '../input/lettore';
import { TASTI, type Lato, type Pezzo, type Schema, type Uso } from '../input/schemi';
import { el } from './dom';
import { glifoInDisegno } from './glifi';

/** Centri dei tasti rotondi e delle levette nel disegno, in punti. */
const CENTRI = { LS: [450, 224], RS: [630, 322], Y: [690, 188], X: [654, 224], B: [726, 224], A: [690, 260], View: [537, 210], Menu: [603, 210] } as const;
const [cx, cy] = [510, 322];
const croce: Record<'Su' | 'Giu' | 'Sinistra' | 'Destra', string> = {
  Su: `M${cx - 12} ${cy - 12}v-26h24v26z`,
  Giu: `M${cx - 12} ${cy + 12}v26h24v-26z`,
  Sinistra: `M${cx - 12} ${cy - 12}h-26v24h26z`,
  Destra: `M${cx + 12} ${cy - 12}h26v24h-26z`,
};
const LETTERE = { A: '#86e05a', B: '#ff7a6b', X: '#6bbcff', Y: '#ffd23e' } as const;

const corpo = `
  <path class="scocca" d="M412 146C450 126 690 126 728 146C770 156 790 210 806 306C822 402 820 458 786 472C750 482 722 440 690 404C670 386 470 386 450 404C418 440 390 482 354 472C320 458 318 402 334 306C350 210 370 156 412 146Z"/>
  <path class="tasto-c" data-t="LT" d="M398 112v-26c0-20 12-32 34-32s36 12 38 32l2 18c-26 0-52 2-74 8z"/>
  <path class="tasto-c" data-t="RT" d="M742 112v-26c0-20-12-32-34-32s-36 12-38 32l-2 18c26 0 52 2 74 8z"/>
  <path class="tasto-c" data-t="LB" d="M386 142c4-14 14-20 30-23c26-5 56-7 80-7l-4 18c-30 0-60 3-80 8c-8 2-16 8-22 12z"/>
  <path class="tasto-c" data-t="RB" d="M754 142c-4-14-14-20-30-23c-26-5-56-7-80-7l4 18c30 0 60 3 80 8c8 2 16 8 22 12z"/>
  <circle class="spento" cx="570" cy="166" r="13"/>
  ${(['LS', 'RS'] as const).map((l) => `<circle class="pozzetto" cx="${CENTRI[l][0]}" cy="${CENTRI[l][1]}" r="37"/><circle class="tasto-c levetta" data-t="${l === 'LS' ? 'L3' : 'R3'}" data-l="${l === 'LS' ? 'sinistra' : 'destra'}" cx="${CENTRI[l][0]}" cy="${CENTRI[l][1]}" r="25"/>`).join('')}
  <circle class="pozzetto" cx="${cx}" cy="${cy}" r="46"/>
  ${Object.entries(croce).map(([t, d]) => `<path class="tasto-c" data-t="${t}" d="${d}"/>`).join('')}
  <rect class="tasto-c centro" x="${cx - 12}" y="${cy - 12}" width="24" height="24"/>
  ${(['View', 'Menu'] as const).map((t) => `<circle class="tasto-c" data-t="${t}" cx="${CENTRI[t][0]}" cy="${CENTRI[t][1]}" r="11"/>`).join('')}
  ${(['A', 'B', 'X', 'Y'] as const).map((t) => `<circle class="tasto-c" data-t="${t}" cx="${CENTRI[t][0]}" cy="${CENTRI[t][1]}" r="17"/><text x="${CENTRI[t][0]}" y="${CENTRI[t][1] + 7}" font-size="19" fill="${LETTERE[t]}">${t}</text>`).join('')}`;

/** Righe scritte ai lati: altezza nel disegno e tratto fino al tasto. Croce e lettere hanno una graffa sola. */
const SINISTRA: readonly [Pezzo, number, string][] = [
  ['LT', 56, 'M302 56H372L398 78'],
  ['LB', 116, 'M302 116H360L388 130'],
  ['View', 176, 'M302 176L326 164H508L530 200'],
  ['LS', 236, 'M302 236L412 226'],
  ['L3', 296, 'M302 296L420 246'],
  ['Su', 362, 'M302 340V540M302 440L330 420L462 334'],
  ['Sinistra', 414, ''],
  ['Destra', 466, ''],
  ['Giu', 518, ''],
];
const DESTRA: readonly [Pezzo, number, string][] = [
  ['RT', 56, 'M838 56H768L742 78'],
  ['RB', 116, 'M838 116H780L752 130'],
  ['Menu', 176, 'M838 176L814 164H632L610 200'],
  ['Y', 236, 'M838 214V414M838 300L744 234'],
  ['X', 288, ''],
  ['B', 340, ''],
  ['A', 392, ''],
  ['RS', 458, 'M838 458L668 332'],
  ['R3', 518, 'M838 518L655 350'],
];

const nome = (a: IdAzione | undefined): string => (a && esiste(a) ? AZIONI[a].nome : '');
const nomeUso = (u: Uso): string => (u === null ? '' : u === 'saliRuota' ? 'Sali, scendi, ruota' : u === 'inclina' ? 'Inclina: avanti, indietro, lati' : nome(u));

/** Cosa fa un pezzo del controller: funzione principale e, sotto, quella che si ottiene tenendo premuto. */
export function descrivi(s: Schema, p: Pezzo): [string, string] {
  if (p === 'LS' || p === 'RS') {
    const lato: Lato = p === 'LS' ? 'sinistra' : 'destra';
    const uso = s.levette[lato];
    return [nomeUso(uso), uso === 'inclina' && Object.values(s.tasti).some((f) => f.tiene === 'sguardo') ? 'con LB: muove la telecamera' : ''];
  }
  const { breve, lungo, tiene } = s.tasti[p];
  const sotto = lungo === 'zoom' ? 'tieni e muovi la levetta: Zoom' : nome(lungo) && `tieni: ${nome(lungo)}`;
  if (tiene === 'sguardo') return ['Guarda attorno finché tieni', 'con la levetta destra, RT e LT'];
  return [nome(breve ?? tiene), sotto || ''];
}

/** Disegno di un controller. Con lo schema porta scritto accanto a ogni tasto cosa fa; senza, serve a mostrare i tasti premuti. */
export function disegnaController(s: Schema | null): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', s ? '0 0 1140 560' : '310 40 520 446');
  svg.setAttribute('class', 'disegno-controller');
  svg.setAttribute('role', 'img');
  if (!s) {
    svg.setAttribute('aria-label', 'Controller, con i tasti premuti accesi');
    svg.innerHTML = corpo;
    return svg;
  }
  const spiegate: string[] = [];
  const riga = (sinistra: boolean) => ([p, y, tratto]: readonly [Pezzo, number, string]) => {
    const [sopra, sotto] = descrivi(s, p);
    if (sopra || sotto) spiegate.push(`${p}: ${[sopra, sotto].filter(Boolean).join(', ')}`);
    const x = sinistra ? 246 : 894;
    const testo = (t: string, dy: number, classe: string) => (t ? `<text class="${classe}" x="${x}" y="${y + dy}">${t}</text>` : '');
    const due = sopra && sotto;
    return `${tratto && `<path class="tratto" d="${tratto}"/>`}<g class="${sinistra ? 'a-sinistra' : 'a-destra'}">${glifoInDisegno(p, sinistra ? 274 : 866, y, 32)}${testo(sopra, due ? -3 : 6, 'fa')}${testo(sotto, due ? 17 : 6, 'fa tieni')}</g>`;
  };
  svg.innerHTML = corpo + SINISTRA.map(riga(true)).join('') + DESTRA.map(riga(false)).join('');
  svg.setAttribute('aria-label', spiegate.join('. '));
  return svg;
}

/** Accende i tasti premuti e sposta le levette. */
export function animaController(svg: SVGSVGElement, p: Pad | null): void {
  for (const t of TASTI) svg.querySelector<SVGElement>(`[data-t="${t}"]`)?.style.setProperty('--premuto', String(p?.grezzi[t] ?? 0));
  for (const l of ['sinistra', 'destra'] as const) {
    const v = p?.levetteGrezze[l] ?? { x: 0, y: 0 };
    svg.querySelector(`[data-l="${l}"]`)?.setAttribute('transform', `translate(${(v.x * 14).toFixed(1)} ${(-v.y * 14).toFixed(1)})`);
  }
}

/** Riquadro che contiene il disegno e si rifà quando cambia lo schema. */
export function disegnoVivo(ingressi: { schema: Schema; alCambio: Set<(f: never) => void> }): HTMLElement {
  const c = el('div', 'con-disegno', disegnaController(ingressi.schema));
  let vista = false;
  let di = ingressi.schema;
  const rifai = () => {
    if (vista && !c.isConnected) return void ingressi.alCambio.delete(rifai);
    vista ||= c.isConnected;
    if (di !== ingressi.schema) c.replaceChildren(disegnaController((di = ingressi.schema)));
  };
  ingressi.alCambio.add(rifai);
  return c;
}
