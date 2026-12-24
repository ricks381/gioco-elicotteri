import { CONFIG } from '../config';
import type { IdAzione } from '../input/azioni';
import type { Coppia } from '../input/curve';
import { el } from './dom';
import { componi } from './scritte';
import type { Ingressi } from '../input/ingressi';

export interface VoceRuota {
  id: IdAzione;
  nome: string;
  /** Com'è adesso, se ha senso dirlo. */
  stato?: string;
  /** Perché ora non si può fare. */
  perche: string | null;
}

/** Ruota delle azioni: si apre tenendo premuto View, si sceglie con la levetta destra, si conferma rilasciando. */
export class Ruota {
  readonly corpo = el('div', 'ruota-azioni');
  aperta = false;
  scelta: VoceRuota | null = null;
  private voci: VoceRuota[] = [];
  private tasti: HTMLElement[] = [];
  private readonly titolo = el('b');
  private readonly nota = el('span');
  private readonly ago = el('i', 'lancetta');

  constructor(private readonly ingressi: Ingressi) {
    this.corpo.hidden = true;
    this.corpo.setAttribute('role', 'menu');
    this.corpo.setAttribute('aria-label', 'Ruota delle azioni');
  }

  apri(voci: VoceRuota[]): void {
    this.aperta = true;
    this.voci = voci;
    this.scelta = null;
    this.tasti = voci.map((v, i) => {
      const t = el('div', 'spicchio', v.nome);
      t.setAttribute('role', 'menuitem');
      t.setAttribute('aria-disabled', String(!!v.perche));
      const giro = (i / voci.length) * 2 * Math.PI;
      // un'ellisse: ai lati c'è più posto per le scritte
      t.style.left = `calc(50% + ${(Math.sin(giro) * 100).toFixed(2)} * var(--rx) / 100)`;
      t.style.top = `calc(50% - ${(Math.cos(giro) * 100).toFixed(2)} * var(--ry) / 100)`;
      return t;
    });
    this.corpo.replaceChildren(el('div', 'mozzo', this.ago, this.titolo, this.nota), ...this.tasti);
    this.corpo.hidden = false;
    this.mostra();
  }

  /** Restituisce true se la scelta è cambiata. */
  punta({ x, y }: Coppia): boolean {
    if (Math.hypot(x, y) < CONFIG.controller.ruota.soglia) return false;
    const giro = Math.atan2(x, y);
    // segue il bordo ovale del mozzo, così non tocca il testo
    this.ago.style.transform = `translate(${(Math.sin(giro) * 146).toFixed(1)}px, ${(-Math.cos(giro) * 70).toFixed(1)}px) rotate(${giro.toFixed(3)}rad)`;
    const n = this.voci.length;
    const v = this.voci[((Math.round((giro / (2 * Math.PI)) * n) % n) + n) % n]!;
    if (v === this.scelta) return false;
    this.scelta = v;
    this.mostra();
    return true;
  }

  private mostra(): void {
    const v = this.scelta;
    this.ago.hidden = !v;
    this.tasti.forEach((t, i) => t.classList.toggle('puntato', this.voci[i] === v));
    this.titolo.textContent = v?.nome ?? 'Scegli';
    this.nota.replaceChildren(...componi(v ? (v.perche ?? v.stato ?? 'Rilascia per confermare') : 'con la levetta destra. B annulla', this.ingressi));
    this.nota.classList.toggle('no', !!v?.perche);
  }

  chiudi(): void {
    this.aperta = false;
    this.corpo.hidden = true;
  }
}
