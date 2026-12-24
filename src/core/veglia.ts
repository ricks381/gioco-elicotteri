import { CONFIG } from '../config';

interface Blocco {
  release(): Promise<void>;
  addEventListener(tipo: 'release', f: () => void): void;
}

/** Tiene acceso lo schermo mentre si vola: con il controller nessun dito tocca l'iPad. In pausa lunga lo lascia spegnere. */
export class Veglia {
  private blocco: Blocco | null = null;
  private chiede = false;
  private riprova = 0;
  private fermo = 0;

  /** `serve` = si sta volando, non in pausa. Da chiamare a ogni fotogramma. */
  passo(dt: number, serve: boolean): void {
    this.riprova -= dt;
    this.fermo = serve ? 0 : this.fermo + dt;
    if (serve && !this.blocco && !this.chiede && this.riprova <= 0 && !document.hidden) void this.prendi();
    if (this.blocco && this.fermo > CONFIG.controller.pausaLunga) this.lascia();
  }

  get attiva(): boolean {
    return this.blocco !== null;
  }

  private async prendi(): Promise<void> {
    const w = (navigator as { wakeLock?: { request(t: 'screen'): Promise<Blocco> } }).wakeLock;
    if (!w) return void (this.riprova = Infinity);
    this.chiede = true;
    try {
      const b = await w.request('screen');
      this.blocco = b;
      // iPadOS lo toglie da solo quando si esce dal gioco: al ritorno si richiede
      b.addEventListener('release', () => this.blocco === b && (this.blocco = null));
    } catch {
      // risparmio energetico attivo: si continua lo stesso e si ritenta più tardi
      this.riprova = 20;
    } finally {
      this.chiede = false;
    }
  }

  lascia(): void {
    void this.blocco?.release().catch(() => {});
    this.blocco = null;
  }
}
