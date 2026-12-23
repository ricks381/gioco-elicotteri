import { limita } from '../physics/numeri';

/** Geometria di una leva a schermo: nasce sotto il pollice e lo segue se esce un po'. Assi: destra e su positivi, da -1 a 1. */
export class Leva {
  /** Centro, in punti dello schermo. */
  readonly base = { x: 0, y: 0 };
  readonly valore = { x: 0, y: 0 };
  /** Dito che la tiene, o null. */
  dito: number | null = null;
  /** Corsa in punti: di lato e in verticale. */
  corsa = { x: 70, y: 70 };
  /** In verticale resta dove viene lasciata (collettivo della modalità realistica). */
  resta = false;

  /** Il pollice si appoggia. Se la leva resta dov'è, nasce già alla posizione che aveva: così il comando non salta. */
  appoggia(dito: number, x: number, y: number): void {
    this.dito = dito;
    this.base.x = x;
    this.base.y = y + (this.resta ? this.valore.y * this.corsa.y : 0);
    this.valore.x = 0;
    if (!this.resta) this.valore.y = 0;
  }

  muovi(x: number, y: number): void {
    const { base, corsa } = this;
    // oltre la corsa più un margine la base segue il dito: tornando indietro la risposta è immediata
    const segue = (da: number, a: number, c: number) => (Math.abs(a - da) > c * 1.25 ? a - Math.sign(a - da) * c * 1.25 : da);
    base.x = segue(base.x, x, corsa.x);
    base.y = segue(base.y, y, corsa.y);
    this.valore.x = limita((x - base.x) / corsa.x, -1, 1);
    this.valore.y = limita((base.y - y) / corsa.y, -1, 1);
  }

  lascia(): void {
    this.dito = null;
    this.valore.x = 0;
    if (!this.resta) this.valore.y = 0;
  }
}
