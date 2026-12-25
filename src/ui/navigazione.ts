import { CONFIG } from '../config';
import type { IdAzione } from '../input/azioni';
import type { Ingressi } from '../input/ingressi';
import type { Pezzo } from '../input/schemi';
import { avviso } from './avviso';
import { el } from './dom';
import { glifo } from './glifi';
import { schermata } from './schermate';
import { suona } from '../audio/motore';

export type Verso = 'su' | 'giu' | 'sinistra' | 'destra';
export interface Rettangolo {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const FRECCE: readonly [IdAzione, Verso][] = [['menuSu', 'su'], ['menuGiu', 'giu'], ['menuSinistra', 'sinistra'], ['menuDestra', 'destra']];
const VOCI = 'button, input[type=range], a[href], .maniglia';

/** Voce più vicina nel verso indicato: prima quelle in linea, poi quelle spostate di lato. -1 = di là non c'è nulla. */
export function piuVicina(da: Rettangolo, voci: readonly Rettangolo[], verso: Verso): number {
  const verticale = verso === 'su' || verso === 'giu';
  const segno = verso === 'giu' || verso === 'destra' ? 1 : -1;
  const [a, b, c, d] = verticale ? (['top', 'bottom', 'left', 'right'] as const) : (['left', 'right', 'top', 'bottom'] as const);
  let scelta = -1;
  let minimo = Infinity;
  voci.forEach((r, i) => {
    const centro = (r[a] + r[b] - da[a] - da[b]) / 2;
    if (centro * segno < 4) return;
    const salto = segno > 0 ? r[a] - da[b] : da[a] - r[b];
    // chi sta quasi alla stessa altezza non è "sotto": è di fianco
    if (salto < -Math.min(r[b] - r[a], da[b] - da[a]) / 2) return;
    const fuori = Math.max(0, Math.max(r[c], da[c]) - Math.min(r[d], da[d]));
    const costo = Math.max(0, salto) + fuori * 2.5 + Math.abs((r[c] + r[d] - da[c] - da[d]) / 2) * 0.15;
    if (costo < minimo) (minimo = costo), (scelta = i);
  });
  return scelta;
}

interface Ricordo {
  nome: string;
  indice: number;
}

/**
 * Muove la selezione in tutte le schermate con controller e tastiera, e scrive in basso cosa fanno i tasti.
 * Le schermate non sanno nulla di lei. Possono dare indicazioni con attributi: `data-primo` = da qui si comincia
 * la prima volta (`data-primo="sempre"` = anche le altre, invece che dall'ultima voce scelta),
 * `data-indietro` = lo tocca B, `data-schede` = gruppo che cambia con LB e RB.
 */
export class Navigazione {
  private strato: HTMLElement | null = null;
  private scelto: HTMLElement | null = null;
  private readonly memoria = new Map<string, Ricordo>();
  private verso: Verso | null = null;
  private attesa = 0;
  private readonly legenda = el('div', 'legenda');
  private scritta = '';

  constructor(private readonly ingressi: Ingressi, private readonly orbita: (destra: number, su: number, avvicina: number) => void) {
    this.legenda.setAttribute('aria-hidden', 'true');
    document.body.append(this.legenda);
    // chi tocca con un dito e poi riprende il controller riparte da lì
    document.addEventListener('click', (e) => e.isTrusted && this.ricorda((e.target as Element).closest?.<HTMLElement>(VOCI) ?? null), true);
    // il tasto Tab della tastiera sposta la stessa selezione
    document.addEventListener('focusin', (e) => {
      if (ingressi.fonte === 'tastiera' && this.voci().includes(e.target as HTMLElement)) this.seleziona(e.target as HTMLElement, false);
    });
  }

  /** Da chiamare a ogni fotogramma, dopo aver letto i comandi. */
  passo(dt: number): void {
    const c = this.ingressi;
    const inMenu = c.situazione === 'menu' || c.situazione === 'vetrina';
    const ora = inMenu ? (schermata() ?? document.querySelector<HTMLElement>('.interfaccia')) : null;
    if (ora !== this.strato) {
      this.strato = ora;
      this.verso = null;
      // ciò che è premuto apparteneva alla schermata di prima
      if (ora) c.blocca();
      this.seleziona(null);
    }
    this.scriviLegenda();
    if (!ora) return;
    if (c.fonte === 'dita') return this.scelto ? this.seleziona(null) : undefined;
    if (!this.scelto || !this.viva(this.scelto) || !this.contiene(this.scelto)) this.ritrova();

    const l = c.levetta('naviga');
    const { soglia, attesa, ripeti, scorre } = CONFIG.controller.menu;
    const verso =
      FRECCE.find(([a]) => c.quanto(a) > 0)?.[1] ??
      (Math.max(Math.abs(l.x), Math.abs(l.y)) < soglia ? null : Math.abs(l.x) > Math.abs(l.y) ? (l.x > 0 ? 'destra' : 'sinistra') : l.y > 0 ? 'su' : 'giu');
    if (verso !== this.verso) {
      this.verso = verso;
      this.attesa = attesa;
      if (verso) this.muovi(verso);
    } else if (verso && (this.attesa -= dt) <= 0) {
      this.attesa = ripeti;
      this.muovi(verso);
    }

    if (c.situazione === 'vetrina') {
      const g = c.levetta('giraVetrina');
      const { giro, alto, zoom } = CONFIG.controller.vetrina;
      this.orbita(-g.x * giro * dt, g.y * alto * dt, (c.quanto('avvicinaVetrina') - c.quanto('allontanaVetrina')) * zoom * dt);
      return;
    }
    const s = c.levetta('scorri');
    if (s.x === 0 && s.y === 0) return;
    if (this.scelto?.classList.contains('maniglia')) this.scelto.dispatchEvent(new CustomEvent('trascina', { detail: { dx: s.x * 520 * dt, dy: -s.y * 520 * dt } }));
    else ora.scrollTop -= s.y * scorre * dt;
  }

  /** Un'azione dei menu scattata da controller o tastiera. */
  fai(a: IdAzione): void {
    if (a === 'conferma') this.conferma();
    else if (a === 'indietro' || a === 'chiudi') this.indietro();
    else if (a === 'schedaPrima') this.scheda(-1);
    else if (a === 'schedaDopo') this.scheda(1);
  }

  private conferma(): void {
    const e = this.scelto;
    if (!e || !this.viva(e)) return;
    if (e instanceof HTMLAnchorElement) {
      const f = window.open(e.href, '_blank');
      if (f) f.opener = null;
      else avviso([`Safari apre le altre pagine solo se tocchi lo schermo: tocca il nome, oppure cerca ${e.href.replace(/^https:\/\/(www\.)?/, '')}`], 7);
    } else if (e instanceof HTMLButtonElement) e.click();
  }

  private indietro(): void {
    const s = this.strato;
    if (!s) return;
    // la schermata può avere qualcosa di suo da chiudere prima
    if (!s.dispatchEvent(new CustomEvent('indietro', { cancelable: true }))) return suona('tocco');
    const b = this.uscita(s);
    if (!b) return;
    suona('tocco');
    b.click();
  }

  /** Il pulsante che chiude ciò che si vede adesso. */
  private uscita(s: HTMLElement): HTMLButtonElement | undefined {
    return [...s.querySelectorAll<HTMLButtonElement>('[data-indietro]')].find((b) => this.viva(b));
  }

  private scheda(passo: 1 | -1): void {
    const tasti = [...(this.strato?.querySelectorAll<HTMLButtonElement>('[data-schede] button') ?? [])].filter((b) => this.viva(b));
    const ora = tasti.findIndex((b) => b.getAttribute('aria-pressed') === 'true');
    const nuova = tasti[ora + passo];
    if (!nuova) return;
    const dalleSchede = !!this.scelto?.closest('[data-schede]');
    suona('tocco');
    nuova.click();
    if (dalleSchede && this.viva(nuova)) this.seleziona(nuova);
  }

  private viva(e: HTMLElement): boolean {
    return e.isConnected && !(e as HTMLButtonElement).disabled && e.getClientRects().length > 0;
  }

  private contiene(e: HTMLElement): boolean {
    return !!this.strato?.contains(e) || (this.strato?.classList.contains('interfaccia') === true && e.classList.contains('nuova-versione'));
  }

  private voci(): HTMLElement[] {
    if (!this.strato) return [];
    const tutte = [...this.strato.querySelectorAll<HTMLElement>(VOCI)];
    // l'avviso di versione nuova sta fuori dalla vetrina, ma si vede insieme a lei
    if (this.strato.classList.contains('interfaccia')) tutte.push(...document.querySelectorAll<HTMLElement>('.nuova-versione'));
    return tutte.filter((e) => this.viva(e));
  }

  private get chiave(): string {
    return `${this.strato?.className} ${this.strato?.querySelector('h1')?.textContent ?? ''}`;
  }

  private nome(e: HTMLElement): string {
    return e.getAttribute('aria-label') ?? e.textContent ?? '';
  }

  private ricorda(e: HTMLElement | null): void {
    if (e && this.contiene(e)) this.memoria.set(this.chiave, { nome: this.nome(e), indice: this.voci().indexOf(e) });
  }

  /** Riaprendo una schermata si riparte da dove si era; se quella voce non c'è più, da una vicina. */
  private ritrova(): void {
    const voci = this.voci();
    const r = this.memoria.get(this.chiave);
    const stesse = r ? voci.filter((v) => this.nome(v) === r.nome) : [];
    const ricordata = r && (voci[r.indice] && stesse.includes(voci[r.indice]!) ? voci[r.indice] : (stesse[0] ?? voci[Math.min(r.indice, voci.length - 1)]));
    this.seleziona(voci.find((v) => v.dataset.primo === 'sempre') ?? ricordata ?? voci.find((v) => v.dataset.primo !== undefined) ?? voci.find((v) => !v.closest('header')) ?? voci[0] ?? null);
  }

  private seleziona(e: HTMLElement | null, ricorda = true): void {
    if (this.scelto === e) return;
    this.scelto?.classList.remove('scelto');
    this.scelto = e;
    if (!e) return;
    e.classList.add('scelto');
    e.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    if (ricorda) this.ricorda(e);
  }

  private muovi(verso: Verso): void {
    const da = this.scelto;
    if (da instanceof HTMLInputElement && (verso === 'sinistra' || verso === 'destra')) {
      if (verso === 'destra') da.stepUp();
      else da.stepDown();
      da.dispatchEvent(new Event('input'));
      da.dispatchEvent(new Event('change'));
      return;
    }
    const altre = this.voci().filter((v) => v !== da);
    const i = da ? piuVicina(da.getBoundingClientRect(), altre.map((v) => v.getBoundingClientRect()), verso) : 0;
    const nuova = altre[i];
    if (nuova) {
      this.seleziona(nuova);
      suona('passo');
    } else if (this.strato && (verso === 'su' || verso === 'giu')) this.strato.scrollTop += verso === 'giu' ? 150 : -150;
  }

  /** Cosa fanno i tasti in questa schermata: solo con il controller, e solo ciò che adesso serve. */
  private scriviLegenda(): void {
    const c = this.ingressi;
    const righe: [Pezzo[], string][] = [];
    if (c.fonte === 'controller') {
      const s = this.strato;
      if (c.situazione === 'vetrina') righe.push([['A'], 'Conferma'], [['LB', 'RB'], 'Elicottero'], [['RS'], 'Gira'], [['LT', 'RT'], 'Zoom']);
      else if (c.situazione === 'foto') righe.push([['LS'], 'Muovi'], [['RS'], 'Guarda'], [['LT', 'RT'], 'Scendi e sali'], [['LB', 'RB'], 'Inclina'], [['Su', 'Giu'], 'Zoom'], [['X'], 'Nascondi'], [['A'], 'Scatta'], [['B'], 'Esci']);
      else if (c.situazione === 'mappa') {
        // i pulsanti della mappa dicono cosa si può fare con ciò che sta sotto il cursore
        const puo = (a: IdAzione) => document.querySelector(`.mappa [data-azione='${a}']:not([hidden])`)?.textContent;
        const [meta, parti] = [puo('mappaDestinazione'), puo('mappaParti')];
        righe.push([['LS'], 'Muovi'], [['LT', 'RT'], 'Zoom']);
        if (meta) righe.push([['A'], meta]);
        if (parti) righe.push([['X'], parti]);
        righe.push([['B'], 'Chiudi']);
      }
      else if (c.situazione === 'menu' && s) {
        const maniglia = this.scelto?.classList.contains('maniglia');
        if (maniglia) righe.push([['RS'], 'Sposta']);
        else if (this.scelto instanceof HTMLInputElement) righe.push([['Sinistra', 'Destra'], 'Regola']);
        else if (this.scelto) righe.push([['A'], 'Conferma']);
        if (this.uscita(s)) righe.push([['B'], 'Indietro']);
        if (s.querySelector('[data-schede]')) righe.push([['LB', 'RB'], 'Cambia scheda']);
        if (!maniglia && s.classList.contains('pagina') && s.scrollHeight > s.clientHeight + 2) righe.push([['RS'], 'Scorri']);
      }
    }
    const nuova = righe.map(([p, t]) => p.join() + t).join();
    if (nuova === this.scritta) return;
    this.scritta = nuova;
    this.legenda.dataset.dove = c.situazione;
    this.legenda.hidden = !righe.length;
    this.legenda.replaceChildren(...righe.map(([p, t]) => el('span', '', ...p.map((x) => glifo(x)), t)));
  }
}
