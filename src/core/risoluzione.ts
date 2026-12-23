import { CONFIG } from '../config';

/**
 * Sceglie da sola la risoluzione guardando i tempi veri dei fotogrammi: scende a piccoli passi se l'iPad fatica
 * (anche per il calore), risale con prudenza se avanza tempo, e non torna subito dove ha già faticato.
 */
export class RisoluzioneAutomatica {
  private somma = 0;
  private lenti = 0;
  private n = 0;
  private calma = 0;
  /** Oltre questo valore ha già faticato di recente. */
  private tetto: number = CONFIG.disegno.risoluzioneMassima;
  private attesaTetto = 0;

  constructor(public valore: number = CONFIG.disegno.risoluzione) {}

  /** Aggiunge la durata di un fotogramma in millisecondi. Restituisce il nuovo valore quando è ora di cambiare. */
  aggiungi(ms: number, msGpu: number | null = null): number | null {
    // un singolo blocco (caricamenti, ritorno da un'altra app) non dice nulla sulla scheda video
    if (ms > 250) return null;
    this.somma += ms;
    this.n++;
    if (ms > 21) this.lenti++;
    if (this.somma < 1500) return null;
    const c = CONFIG.disegno;
    const fatica = this.lenti / this.n;
    const secondi = this.somma / 1000;
    this.somma = this.n = this.lenti = 0;
    if (this.attesaTetto > 0 && (this.attesaTetto -= secondi) <= 0) this.tetto = c.risoluzioneMassima;
    if (fatica > 0.25) {
      this.calma = 0;
      if (this.valore <= c.risoluzioneMinima) return null;
      this.tetto = this.valore - c.passoRisoluzione;
      this.attesaTetto = 60;
      return this.cambia(this.valore - c.passoRisoluzione);
    }
    this.calma = fatica < 0.04 ? this.calma + secondi : 0;
    // senza il tempo della scheda video si sale più di rado, un passo alla volta
    const margine = msGpu === null ? this.calma > 12 : msGpu < 10 && this.calma > 4;
    if (!margine || this.valore >= this.tetto) return null;
    this.calma = 0;
    return this.cambia(this.valore + c.passoRisoluzione);
  }

  private cambia(v: number): number | null {
    const { risoluzioneMinima, risoluzioneMassima } = CONFIG.disegno;
    const nuovo = Math.min(risoluzioneMassima, this.tetto, Math.max(risoluzioneMinima, v));
    if (nuovo === this.valore) return null;
    return (this.valore = nuovo);
  }
}
