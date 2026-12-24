import { CONFIG } from '../config';

/** Perché il gioco si è fermato da solo. `rubato` = iPadOS si è preso il controller: serve un tocco. */
export interface Motivo {
  testo: string;
  rubato?: boolean;
}

/**
 * Il "focus": quale parte dello schermo riceve tasti e controller.
 * Da iPadOS 26 il sistema usa il controller anche per conto suo, e un tasto (per esempio un grilletto) può spostare il focus dalla pagina ai pulsanti di Safari.
 * Alla pagina arriva `blur`, come per una notifica, e finché il focus non torna Safari non le dice più nulla del controller: i valori restano congelati.
 * Qui lo si richiede subito, più volte. Solo se non torna è un'interruzione vera.
 */
export class Fuoco {
  /** Secondi da quando manca. Null = c'è, oppure si è già rinunciato. */
  private manca: number | null = null;
  private chieste = 0;

  constructor(private readonly persoDavvero: () => void) {}

  get aspetta(): boolean {
    return this.manca !== null;
  }

  perso(): void {
    if (this.aspetta) return;
    this.manca = 0;
    this.chieste = 0;
    this.chiedi();
  }

  passo(dt: number): void {
    if (this.manca === null) return;
    if (document.hasFocus()) {
      this.manca = null;
      return;
    }
    this.manca += dt;
    const { ogni, attesa } = CONFIG.controller.fuoco;
    if (this.manca >= attesa) {
      this.manca = null;
      this.persoDavvero();
    } else if (this.manca >= this.chieste * ogni) this.chiedi();
  }

  /** App in secondo piano: non è più il caso di aspettare. */
  lascia(): void {
    this.manca = null;
  }

  private chiedi(): void {
    this.chieste++;
    window.focus();
  }
}
