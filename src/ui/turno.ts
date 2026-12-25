import { CONFIG } from '../config';

export type Voce = 'allarme' | 'messaggio' | 'radio' | 'consiglio';

/**
 * Le scritte del volo si leggono una alla volta: questo decide a chi tocca. Senza grafica.
 * Ordine: pericolo, risposta a ciò che si è appena fatto, radio, stati tranquilli (rifornimento), consigli.
 */
export class Turno {
  voce: Voce | null = null;
  /** Secondi che il messaggio deve ancora restare in vista, e da quanto aspetta il suo turno. */
  private resta = 0;
  private attesa = 0;

  /** Un messaggio nuovo prende il posto di quello di prima. */
  messaggio(dura: number): void {
    this.resta = dura;
    this.attesa = 0;
  }

  /** Nessun messaggio in corso né in attesa. */
  get libero(): boolean {
    return this.resta <= 0;
  }

  /** La radio può cominciare a parlare? */
  puoParlare(allarme: 'grave' | 'altro' | null): boolean {
    return allarme !== 'grave' && this.libero;
  }

  passo(dt: number, allarme: 'grave' | 'altro' | null, radio: boolean, consiglio: boolean): Voce | null {
    this.voce = allarme === 'grave' ? 'allarme' : this.resta > 0 ? 'messaggio' : radio ? 'radio' : allarme ? 'allarme' : consiglio ? 'consiglio' : null;
    if (this.voce === 'messaggio') this.resta -= dt;
    // coperto da un pericolo: se dura troppo non è più una notizia
    else if (this.resta > 0 && (this.attesa += dt) > CONFIG.scritte.attesa) this.resta = 0;
    return this.voce;
  }

  azzera(): void {
    this.resta = this.attesa = 0;
    this.voce = null;
  }
}
