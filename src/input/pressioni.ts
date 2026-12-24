import { CONFIG } from '../config';
import type { IdAzione } from './azioni';
import { TASTI, type Mappa, type Tasto } from './schemi';

export interface Cerchio {
  tasto: Tasto;
  azione: IdAzione;
  /** Da 0 a 1. */
  quanto: number;
}

interface Stato {
  giu: boolean;
  da: number;
  /** Questa pressione ha già fatto il suo lavoro. */
  fatto: boolean;
  lungo: IdAzione | null;
}

const riposo = (): Stato => ({ giu: false, da: 0, fatto: false, lungo: null });
/** Un grilletto usato come tasto scatta a metà corsa. */
export const premuto = (quanto: number): boolean => quanto >= 0.5;

/**
 * Distingue tocco breve e pressione lunga.
 * Un tasto con una funzione sola scatta appena lo si preme; con due, quella breve scatta al rilascio e quella lunga quando il cerchio è pieno.
 */
export class Pressioni {
  /** Azioni che valgono in questo istante perché il loro tasto è giù, con quanto è premuto (da 0 a 1). */
  readonly tenute = new Map<IdAzione, number>();
  cerchio: Cerchio | null = null;
  private readonly stati = new Map<Tasto, Stato>(TASTI.map((t) => [t, riposo()]));

  /** `quanto` = corsa del tasto, 0 = rilasciato. Restituisce le azioni scattate in questo fotogramma. */
  passo(dt: number, quanto: (t: Tasto) => number, mappa: Mappa, tempo: (a: IdAzione) => number): IdAzione[] {
    const scattate: IdAzione[] = [];
    this.tenute.clear();
    this.cerchio = null;
    let ultimo = Infinity;
    for (const t of TASTI) {
      const s = this.stati.get(t)!;
      const { breve, lungo, tiene } = mappa[t];
      const v = quanto(t);
      if (tiene && v > 0) this.tenute.set(tiene, v);
      if (!premuto(v)) {
        if (s.giu && !s.fatto && breve && lungo && s.da < CONFIG.controller.breve) scattate.push(breve);
        if (s.giu) Object.assign(s, riposo());
        continue;
      }
      if (!s.giu) {
        s.giu = true;
        if (breve && !lungo) {
          s.fatto = true;
          scattate.push(breve);
        }
      } else s.da += dt;
      if (lungo && !s.fatto) {
        const serve = tempo(lungo);
        if (s.da >= serve) {
          s.fatto = true;
          s.lungo = lungo;
          scattate.push(lungo);
        } else if (serve > CONFIG.controller.breve && s.da > CONFIG.controller.cerchio && s.da < ultimo) {
          ultimo = s.da;
          this.cerchio = { tasto: t, azione: lungo, quanto: s.da / serve };
        }
      }
      if (s.lungo) this.tenute.set(s.lungo, 1);
    }
    return scattate;
  }

  /** Il tasto è giù, anche se non ha ancora fatto nulla. */
  giu(t: Tasto): boolean {
    return this.stati.get(t)!.giu;
  }

  /** Come se questi tasti non fossero mai stati premuti: il loro rilascio non fa scattare nulla. */
  scorda(tasti: readonly Tasto[] = TASTI): void {
    for (const t of tasti) {
      const s = this.stati.get(t)!;
      if (s.lungo) this.tenute.delete(s.lungo);
      if (this.cerchio?.tasto === t) this.cerchio = null;
      Object.assign(s, riposo());
    }
    if (tasti === TASTI) this.tenute.clear();
  }
}
