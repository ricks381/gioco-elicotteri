import type { MappaGuidata, Sorgente } from './lettore';
import type { Tasto } from './schemi';

type Voce = Tasto | 'LSx' | 'LSy' | 'RSx' | 'RSy';

/** Cosa chiedere, nell'ordine, a chi ha un controller con una disposizione sconosciuta. */
export const PASSI: readonly { voce: Voce; chiede: string }[] = [
  { voce: 'A', chiede: 'Premi A, il tasto in basso' },
  { voce: 'B', chiede: 'Premi B, il tasto a destra' },
  { voce: 'X', chiede: 'Premi X, il tasto a sinistra' },
  { voce: 'Y', chiede: 'Premi Y, il tasto in alto' },
  { voce: 'LSx', chiede: 'Spingi la levetta sinistra tutta a destra' },
  { voce: 'LSy', chiede: 'Spingi la levetta sinistra tutta in su' },
  { voce: 'RSx', chiede: 'Spingi la levetta destra tutta a destra' },
  { voce: 'RSy', chiede: 'Spingi la levetta destra tutta in su' },
  { voce: 'LB', chiede: 'Premi LB, il dorsale sinistro' },
  { voce: 'RB', chiede: 'Premi RB, il dorsale destro' },
  { voce: 'LT', chiede: 'Premi a fondo LT, il grilletto sinistro' },
  { voce: 'RT', chiede: 'Premi a fondo RT, il grilletto destro' },
  { voce: 'Su', chiede: 'Croce: premi su' },
  { voce: 'Giu', chiede: 'Croce: premi giù' },
  { voce: 'Sinistra', chiede: 'Croce: premi a sinistra' },
  { voce: 'Destra', chiede: 'Croce: premi a destra' },
  { voce: 'View', chiede: 'Premi View, il tastino a sinistra del centro' },
  { voce: 'Menu', chiede: 'Premi Menu, il tastino a destra del centro' },
  { voce: 'L3', chiede: 'Premi la levetta sinistra verso il basso, come un pulsante' },
  { voce: 'R3', chiede: 'Premi la levetta destra verso il basso, come un pulsante' },
];

/** Secondi senza risposta dopo cui si passa alla domanda dopo: quel comando su questo controller non c'è. */
export const ATTESA = 10;

const uguali = (a: Sorgente, b: Sorgente): boolean => JSON.stringify(a) === JSON.stringify(b);

/** Impara un controller sconosciuto: fa una domanda alla volta e guarda quale asse o tasto si muove. */
export class Guidata {
  readonly mappa: MappaGuidata = {};
  indice = 0;
  resta = ATTESA;
  /** Prima della domanda successiva bisogna rilasciare tutto. */
  private aspetta = true;
  private riposo: number[] = [];
  private fermo = 0;

  get finita(): boolean {
    return this.indice >= PASSI.length;
  }

  /** Tutto è stato rilasciato: la prossima pressione vale come risposta. */
  get pronta(): boolean {
    return !this.aspetta;
  }

  get chiede(): string {
    return PASSI[this.indice]?.chiede ?? '';
  }

  salta(): void {
    this.indice++;
    this.resta = ATTESA;
    this.aspetta = true;
    this.fermo = 0;
  }

  /** Restituisce true quando una domanda ha avuto risposta. */
  passo(dt: number, assi: readonly number[], pulsanti: readonly number[]): boolean {
    if (this.finita) return false;
    if (this.aspetta) {
      // la posizione di riposo si prende solo quando non si muove più nulla
      const mosso = this.riposo.length !== assi.length || assi.some((a, i) => Math.abs(a - this.riposo[i]!) > 0.08) || pulsanti.some((p) => p > 0.3);
      this.riposo = [...assi];
      this.fermo = mosso ? 0 : this.fermo + dt;
      if (this.fermo > 0.25) this.aspetta = false;
      return false;
    }
    this.resta -= dt;
    const trovata = this.cerca(PASSI[this.indice]!.voce, assi, pulsanti);
    if (trovata) this.mappa[PASSI[this.indice]!.voce] = trovata;
    if (!trovata && this.resta > 0) return false;
    this.salta();
    return !!trovata;
  }

  private cerca(voce: Voce, assi: readonly number[], pulsanti: readonly number[]): Sorgente | null {
    const usate = Object.values(this.mappa);
    const libera = (s: Sorgente) => !usate.some((u) => uguali(u, s));
    const daTasto = pulsanti.map((p, i) => ({ p, s: { tasto: i } })).find(({ p, s }) => p > 0.6 && libera(s))?.s ?? null;
    let daAsse: Sorgente | null = null;
    assi.forEach((a, i) => {
      const r = this.riposo[i]!;
      if (daAsse || Math.abs(a - r) < 0.6) return;
      // un asse fermo oltre 1 è una croce: ogni direzione ha il suo valore esatto
      const s: Sorgente = Math.abs(r) > 1.05 ? { asse: i, valore: Math.round(a * 100) / 100 } : { asse: i, riposo: Math.abs(r) < 0.2 ? 0 : Math.sign(r), pieno: Math.sign(a - r) };
      if (libera(s)) daAsse = s;
    });
    // levette e grilletti sono proporzionali: se c'è un asse si preferisce
    if (voce === 'LSx' || voce === 'LSy' || voce === 'RSx' || voce === 'RSy') return daAsse;
    return voce === 'LT' || voce === 'RT' ? (daAsse ?? daTasto) : (daTasto ?? daAsse);
  }
}
