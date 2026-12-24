import { CONFIG } from '../config';
import { impronta } from './lettore';

/** Perché il gioco si è fermato da solo. `muto` = iPadOS si è preso il controller: serve un tocco. */
export interface Motivo {
  testo: string;
  muto?: boolean;
}

/**
 * Il "focus": quale parte dello schermo riceve i tasti.
 * Da iPadOS 26 il sistema usa il controller anche per conto suo: ogni pulsante può spostare il focus dalla pagina ai pulsanti di Safari.
 * Alla pagina arriva `blur`, come per una notifica, ma chi gioca non ha fatto nulla di strano. Quindi qui il focus non conta: conta se il controller parla ancora.
 * Finché arrivano dati si gioca. Solo se tace è un'interruzione, che finisce da sola appena si fa risentire.
 */
export class Fuoco {
  /** Secondi dal `blur` senza ancora sapere se il controller parla. Null = non c'è nulla da scoprire. */
  private attende: number | null = null;
  private prima = '';
  /** Ha già parlato senza focus: da allora un `blur` non vuol dire più nulla. */
  private parla = false;
  private muto = false;

  constructor(private readonly alSilenzio: () => void, private readonly alRitorno: () => void) {}

  perso(): void {
    if (this.parla || this.muto || this.attende !== null) return;
    this.attende = 0;
    // ciò che cambia da qui in poi è arrivato senza focus
    this.prima = impronta();
  }

  passo(dt: number): void {
    if (this.attende === null && !this.muto) return;
    const ora = impronta();
    const novita = ora !== '' && ora !== this.prima;
    this.prima = ora;
    if (document.hasFocus()) {
      this.attende = null;
      this.muto = false;
      return;
    }
    if (this.muto) {
      if (!novita) return;
      this.muto = false;
      this.parla = true;
      return this.alRitorno();
    }
    this.attende! += dt;
    if (novita) {
      this.parla = true;
      this.attende = null;
    } else if (this.attende! >= CONFIG.controller.silenzio) {
      this.attende = null;
      this.muto = true;
      this.alSilenzio();
    }
  }

  /** App in secondo piano: c'è già la pausa. */
  lascia(): void {
    this.attende = null;
  }
}
