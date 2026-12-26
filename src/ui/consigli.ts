import type { Sessione } from '../core/sessione';

/** Suggerimenti del primo volo: ognuno sparisce appena fatto, e tace quando in quel momento non serve. */
interface Consiglio {
  testo: (realistica: boolean) => string;
  fatto: (s: Sessione) => boolean;
  /** Se manca, il consiglio si mostra subito. */
  quando?: (s: Sessione) => boolean;
}
const vicinoAgliOggetti = (s: Sessione) => s.operazioni.oggetti.some((o) => Math.hypot(o.carico.adesso.posizione.x - s.volo.adesso.posizione.x, o.carico.adesso.posizione.z - s.volo.adesso.posizione.z) < 30);
const CONSIGLI: readonly Consiglio[] = [
  { testo: (r) => (r ? '{sali|Alza piano la leva sinistra: è|Tieni @ per alzare} il collettivo' : '{sali|Spingi in su la leva sinistra|Tieni premuto @} per decollare'), fatto: (s) => s.volo.letture.altezza > 4 },
  { testo: () => '{inclina|Spingi avanti la leva destra|Spingi avanti @} per partire', fatto: (s) => s.volo.letture.suolo > 9, quando: (s) => s.operazioni.corda.riposto && !s.volo.comandi.hovering },
  { testo: () => '{hovering|Tocca Hovering} per fermarti sul posto', fatto: (s) => s.volo.comandi.hovering },
  { testo: () => 'Per sollevare un oggetto {gancio|tocca Cala gancio|cala il gancio con @}', fatto: (s) => !s.operazioni.corda.riposto, quando: (s) => s.volo.letture.suolo < 5 && s.volo.letture.altezza > 6 && vicinoAgliOggetti(s) },
  { testo: () => 'Porta il gancio sull’oggetto e {gancio|tocca Aggancia}', fatto: (s) => s.operazioni.corda.carico !== null, quando: (s) => !s.operazioni.corda.riposto },
];
const CHIAVE = 'elicotteri.consigli';

/** A che punto è il primo volo: un consiglio alla volta, e chi l'ha già seguito non lo rivede. */
export class Consigli {
  private fatti = this.leggi();

  private leggi(): number {
    try {
      return Number(localStorage.getItem(CHIAVE)) || 0;
    } catch {
      return 0;
    }
  }

  /** Che cosa suggerire adesso; vuoto se non serve nulla. */
  adesso(s: Sessione): string {
    const c = CONSIGLI[this.fatti];
    if (!c || s.volo.distrutto || s.volo.motore.stato !== 'acceso' || !(c.quando?.(s) ?? true) || s.operazioni.alVerricello) return '';
    if (!c.fatto(s)) return c.testo(s.volo.controllo.modalita === 'realistica');
    this.fatti++;
    try {
      localStorage.setItem(CHIAVE, String(this.fatti));
    } catch {
      // senza memoria i consigli ricompaiono alla prossima partita
    }
    return '';
  }
}
