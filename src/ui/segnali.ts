import { AZIONI, type IdAzione } from '../input/azioni';
import type { Ingressi } from '../input/ingressi';
import type { Pilota } from '../input/pilota';
import { gestiOvunque } from '../input/schemi';
import type { Sessione } from '../core/sessione';
import { limita } from '../physics/numeri';
import { el, numero } from './dom';
import { glifo } from './glifi';
import { componi } from './scritte';

const GIRO = 2 * Math.PI * 34;

/**
 * Segnali a schermo che servono quando non ci sono dita, pulsanti o vibrazione:
 * cerchio di "tieni premuto", etichette di stato, lampo ai bordi, leva del collettivo.
 */
export class Segnali {
  private readonly anello = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  private readonly arco: SVGCircleElement;
  private readonly tastoCerchio = el('span');
  private readonly nomeCerchio = el('b');
  private readonly cerchio = el('div', 'cerchio', this.tastoCerchio, this.nomeCerchio);
  private readonly lampo = el('div', 'lampo');
  private readonly stati = el('div', 'stati');
  private readonly livello = el('i');
  private readonly quanto = el('b');
  private readonly leva = el('div', 'collettivo-hud', el('div', 'guida', this.livello), el('div', '', this.quanto, el('span', '', 'collettivo')));
  private disegnato = '';
  private prima = '';
  readonly corpi = [this.lampo, this.cerchio, this.stati, this.leva];

  constructor(private readonly ingressi: Ingressi, private readonly pilota: Pilota) {
    this.anello.setAttribute('viewBox', '0 0 80 80');
    this.anello.innerHTML = '<circle class="pista" cx="40" cy="40" r="34"/><circle class="arco" cx="40" cy="40" r="34" transform="rotate(-90 40 40)"/>';
    this.arco = this.anello.lastElementChild as SVGCircleElement;
    this.arco.style.strokeDasharray = String(GIRO);
    this.cerchio.prepend(this.anello);
    this.cerchio.hidden = this.leva.hidden = true;
    this.stati.setAttribute('role', 'status');
  }

  /** I bordi dello schermo si accendono un attimo. */
  bagliore(tono: 'bene' | 'attenzione' | 'grave'): void {
    this.lampo.dataset.tono = tono;
    this.lampo.getAnimations().forEach((a) => a.cancel());
    this.lampo.animate?.([{ opacity: 1 }, { opacity: 0 }], { duration: tono === 'bene' ? 450 : 700, easing: 'ease-out' });
  }

  /** `invito` = ciò che fa adesso il tasto del gancio, se c'è qualcosa da fare. */
  aggiorna(s: Sessione, invito: string, inFaro: boolean): void {
    const c = this.ingressi.cerchio;
    if (this.cerchio.hidden === !!c) this.cerchio.hidden = !c;
    if (c) {
      if (this.prima !== c.azione) {
        this.prima = c.azione;
        this.tastoCerchio.replaceChildren(glifo(c.tasto));
        this.nomeCerchio.textContent = this.nomeLungo(c.azione, s);
      }
      this.arco.style.strokeDashoffset = (GIRO * (1 - c.quanto)).toFixed(1);
    } else this.prima = '';

    const col = this.ingressi.fonte === 'controller';
    const voci: [string, IdAzione | null, string][] = [];
    if (this.ingressi.fonte !== 'dita' && s.volo.comandi.hovering) voci.push(['Hovering', 'hovering', 'acceso']);
    if (this.pilota.fine) voci.push(['Comandi fini', col && !this.pilota.fini ? 'finiTenuti' : 'fini', 'acceso']);
    if (inFaro) voci.push(['Trascina per orientare il faro', null, 'acceso']);
    if (col && invito) voci.push([invito, 'gancio', 'invito']);
    const descritto = voci.map((v) => v.join()).join('|') + (col ? this.ingressi.schema.tasti.A.breve : '');
    if (descritto !== this.disegnato) {
      this.disegnato = descritto;
      this.stati.replaceChildren(
        ...voci.map(([testo, a, tipo]) => {
          if (inFaro && !a && col) return el('span', tipo, ...componi('{guarda||@} Orienta il faro', this.ingressi), glifo('A'), 'Fatto');
          const g = col && a ? gestiOvunque(this.ingressi.schema, a)[0] : undefined;
          return el('span', tipo, ...(g ? [glifo(g.pezzo)] : []), testo);
        }),
      );
    }
    // la leva sinistra a schermo mostra già il collettivo: qui serve solo quando non si vede
    const mostra = this.ingressi.fonte !== 'dita' && this.pilota.levaResta(s.volo) && !s.volo.distrutto;
    if (this.leva.hidden === mostra) this.leva.hidden = !mostra;
    if (mostra) {
      const k = limita(s.volo.comandi.collettivo, 0, 1);
      this.livello.style.bottom = `${(k * 100).toFixed(1)}%`;
      const t = `${numero(k * 100)}%`;
      if (this.quanto.textContent !== t) this.quanto.textContent = t;
    }
  }

  private nomeLungo(a: IdAzione, s: Sessione): string {
    if (a === 'motore') return s.volo.motore.stato === 'acceso' || s.volo.motore.stato === 'avviamento' ? 'Spegni i motori' : 'Accendi i motori';
    if (a === 'pieghe') return s.elicottero.impianti.pieghe.meta ? 'Apri pale e coda' : 'Ripiega pale e coda';
    if (a === 'faro') return s.elicottero.impianti.faro ? 'Spegni il faro' : 'Accendi il faro';
    return AZIONI[a].nome;
  }
}
