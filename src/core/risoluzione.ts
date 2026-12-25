import { CONFIG } from '../config';
import { insegui } from '../physics/numeri';

/**
 * Sceglie da sola la qualità guardando i tempi veri dei fotogrammi: scende a piccoli passi se l'iPad fatica
 * (anche per il calore), risale con prudenza se avanza tempo, e non torna subito dove ha già faticato.
 * L'ordine è sempre lo stesso: prima la risoluzione, poi erba e granelli, e solo alla fine 30 fotogrammi costanti.
 * L'ombra dell'elicottero non c'entra e non cambia mai.
 */
export class RisoluzioneAutomatica {
  /** Da 1 a `abbondanzaMinima`: quanta erba e quanti granelli. Ci arriva piano, così non si vedono sparire. */
  abbondanza = 1;
  /** Un fotogramma sì e uno no: 30 costanti sono meglio di 60 che saltano. */
  mezzi = false;
  private somma = 0;
  private lenti = 0;
  private n = 0;
  private calma = 0;
  /** Finestre di fila in cui ha perso qualche fotogramma, e in cui ha faticato con tutto già al minimo. */
  private affanni = 0;
  private strenuo = 0;
  /** Oltre questo valore ha già faticato di recente. Ogni volta che ci ricasca aspetta il doppio. */
  private tetto: number = CONFIG.disegno.risoluzioneMassima;
  private attesaTetto = 0;
  private pausa: number = CONFIG.qualita.attesa;
  private riprova = false;
  private scelta = 1;
  private attesaMezzi = 0;

  constructor(public valore: number = CONFIG.disegno.risoluzione) {}

  /** Aggiunge la durata di un fotogramma in millisecondi. Restituisce la nuova risoluzione quando è ora di cambiare. */
  aggiungi(ms: number, msGpu: number | null = null): number | null {
    const q = CONFIG.qualita;
    // un singolo blocco (caricamenti, ritorno da un'altra app) non dice nulla sulla scheda video
    if (ms > 250) return null;
    this.abbondanza = insegui(this.abbondanza, this.scelta, q.sfuma, ms / 1000);
    this.somma += ms;
    this.n++;
    if (ms > (this.mezzi ? 42 : 21)) this.lenti++;
    if (this.somma < 1500) return null;
    const c = CONFIG.disegno;
    const fatica = this.lenti / this.n;
    const secondi = this.somma / 1000;
    this.somma = this.n = this.lenti = 0;
    if (this.attesaTetto > 0 && (this.attesaTetto -= secondi) <= 0) {
      this.tetto = c.risoluzioneMassima;
      this.riprova = true;
    }
    if (this.mezzi) return this.riprovaIntero(secondi);
    // qualche fotogramma perso ogni tanto capita; se succede di fila la scheda video è al limite, e si scende prima che si noti
    const limite = msGpu === null || msGpu > q.pieno;
    this.affanni = fatica > q.pochi && limite ? this.affanni + 1 : 0;
    if (fatica > q.molti || this.affanni >= 2) {
      this.calma = this.affanni = 0;
      return this.scendi(fatica > q.molti ? c.passoRisoluzione : c.passoRisoluzione / 2, secondi);
    }
    this.strenuo = 0;
    this.calma = fatica < 0.04 ? this.calma + secondi : 0;
    // la risoluzione di partenza si riprende appena tutto è tranquillo; per andare oltre serve che la scheda video abbia tempo libero
    const sotto = this.valore < c.risoluzione || this.scelta < 1;
    const margine = msGpu === null ? this.calma > 12 : msGpu < q.libero ? this.calma > 4 : sotto && msGpu < q.pieno && this.calma > 8;
    if (!margine) return null;
    if (this.scelta < 1) {
      this.scelta = Math.min(1, this.scelta + q.passoAbbondanza);
      this.calma = 0;
      return null;
    }
    if (this.valore >= this.tetto) return null;
    this.calma = 0;
    return this.cambia(this.valore + (sotto ? c.passoRisoluzione / 2 : c.passoRisoluzione));
  }

  private scendi(passo: number, secondi: number): number | null {
    const c = CONFIG.disegno;
    const q = CONFIG.qualita;
    if (this.valore > c.risoluzioneMinima) {
      // aveva riprovato e ha faticato di nuovo: la prossima volta si aspetta di più, altrimenti andrebbe su e giù
      if (this.riprova) this.pausa = Math.min(q.attesaMassima, this.pausa * 2);
      this.riprova = false;
      this.tetto = Math.max(c.risoluzioneMinima, this.valore - passo);
      this.attesaTetto = this.pausa;
      return this.cambia(this.tetto);
    }
    if (this.scelta > q.abbondanzaMinima) this.scelta = Math.max(q.abbondanzaMinima, this.scelta - q.passoAbbondanza);
    else if ((this.strenuo += secondi) > q.primaDeiMezzi) {
      this.mezzi = true;
      this.strenuo = 0;
      this.attesaMezzi = this.pausa;
      this.pausa = Math.min(q.attesaMassima, this.pausa * 2);
    }
    return null;
  }

  /** Dopo un po' a 30 si riprova a 60: se l'iPad si è raffreddato ci resta. */
  private riprovaIntero(secondi: number): null {
    if ((this.attesaMezzi -= secondi) <= 0) this.mezzi = false;
    return null;
  }

  private cambia(v: number): number | null {
    const { risoluzioneMinima, risoluzioneMassima } = CONFIG.disegno;
    const nuovo = Math.min(risoluzioneMassima, this.tetto, Math.max(risoluzioneMinima, v));
    if (nuovo === this.valore) return null;
    return (this.valore = nuovo);
  }

  /** Dopo un'interruzione della scheda video: un po' più leggeri di prima, e si risale con calma. */
  ricomincia(): number {
    const c = CONFIG.disegno;
    this.somma = this.n = this.lenti = this.calma = this.affanni = 0;
    this.valore = Math.max(c.risoluzioneMinima, Math.min(c.risoluzione, this.valore) - c.passoRisoluzione);
    this.tetto = this.valore;
    this.attesaTetto = this.pausa;
    return this.valore;
  }
}
