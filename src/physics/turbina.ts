import { CONFIG } from '../config';
import { avvicina, insegui, limita } from './numeri';

export type StatoMotore = 'spento' | 'avviamento' | 'acceso' | 'spegnimento';

/** Turbine, trasmissione e giri del rotore. `giri` = 1 a regime. */
export class Turbina {
  stato: StatoMotore = 'spento';
  giri = 0;
  /** Potenza erogata, in watt. */
  erogata = 0;
  /** 1 = integro. Un atterraggio violento lo abbassa. */
  salute = 1;
  /** Durata dell'avviamento in secondi. */
  durataAvvio: number = CONFIG.volo.avvioRapido;

  constructor(
    readonly massima: number,
    /** Energia del rotore a regime, in joule. */
    private readonly energia: number,
  ) {}

  accendi(): void {
    if (this.stato === 'spento' || this.stato === 'spegnimento') this.stato = 'avviamento';
  }

  spegni(): void {
    if (this.stato !== 'spento') this.stato = 'spegnimento';
  }

  /** Porta subito tutto a regime (partenza in volo e test). */
  pronto(): void {
    this.stato = 'acceso';
    this.giri = 1;
  }

  /** Frazione della potenza massima richiesta in questo momento. */
  passo(dt: number, richiesta: number, aTerra: boolean): void {
    const c = CONFIG.volo;
    if (this.stato === 'avviamento') {
      // le pale partono lentissime, poi prendono giri, poi si assestano
      const g = this.giri;
      const ritmo = (0.12 + 3.1 * g * (1.08 - g)) / this.durataAvvio;
      this.giri = Math.min(1, g + 1.55 * ritmo * dt);
      this.erogata = insegui(this.erogata, this.massima * 0.25 * this.giri, 1, dt);
      if (this.giri >= 0.995) this.stato = 'acceso';
      return;
    }
    if (this.stato === 'acceso') {
      const piena = this.massima * this.salute;
      const voluta = limita(richiesta + (1 - this.giri) * 9 * this.massima, 0, piena);
      this.erogata = insegui(this.erogata, voluta, c.rispostaMotore, dt);
    } else {
      this.erogata = insegui(this.erogata, 0, 0.4, dt);
    }
    const g = Math.max(this.giri, 0.08);
    this.giri += ((this.erogata - richiesta) / (2 * this.energia * g)) * dt;
    if (this.stato !== 'acceso' && aTerra) this.giri = avvicina(this.giri, 0, dt * (0.025 + 0.05 * this.giri));
    this.giri = limita(this.giri, 0, 1.12);
    if (this.stato === 'spegnimento' && this.giri < 0.004) {
      this.giri = 0;
      this.stato = 'spento';
    }
  }
}
