import { CONFIG } from '../config';
import { insegui, limita } from '../physics/numeri';
import { LUOGHI } from './luoghi';

export const METEO = ['sereno', 'nuvoloso', 'pioggia', 'vento', 'nebbia', 'sabbia'] as const;
export type IdMeteo = (typeof METEO)[number];
export const NOMI_METEO: Record<IdMeteo, string> = { sereno: 'Sereno', nuvoloso: 'Nuvoloso', pioggia: 'Pioggia', vento: 'Vento forte', nebbia: 'Nebbia', sabbia: 'Tempesta di sabbia' };

/** Che tempo fa, in numeri: è ciò che leggono cielo, foschia, vento, mare e pioggia. */
export interface Tempo {
  /** Quanto cielo è coperto e quanto sono dense le nuvole, da 0 a 1. */
  copertura: number;
  densita: number;
  /** Quanto sole arriva a terra quando non ci sono nuvole davanti. */
  sole: number;
  /** Metri a cui la foschia copre circa due terzi del paesaggio. */
  vista: number;
  /** Nebbia bassa: densità (1/m) al suolo e altezza in metri in cui si dirada. */
  nebbia: number;
  spessa: number;
  /** Quanto la foschia è grigia invece che del colore del cielo, e quanto è color sabbia. */
  grigio: number;
  polvere: number;
  /** Pioggia da 0 a 1. */
  pioggia: number;
  /** Vento minimo in m/s, qualunque sia la scelta nel menu, e raffiche in più. */
  vento: number;
  raffiche: number;
}

const SERENO: Tempo = { copertura: 0.36, densita: 0.45, sole: 1, vista: 9500, nebbia: 0, spessa: 60, grigio: 0, polvere: 0, pioggia: 0, vento: 0, raffiche: 0 };

export const TEMPI: Record<IdMeteo, Tempo> = {
  sereno: SERENO,
  nuvoloso: { ...SERENO, copertura: 0.86, densita: 0.75, sole: 0.55, vista: 7000, grigio: 0.35 },
  pioggia: { ...SERENO, copertura: 1, densita: 1, sole: 0.16, vista: 2600, nebbia: 0.00025, spessa: 260, grigio: 0.85, pioggia: 1, vento: 5, raffiche: 0.15 },
  vento: { ...SERENO, copertura: 0.55, densita: 0.55, vista: 12_000, vento: 15, raffiche: 0.3 },
  nebbia: { ...SERENO, copertura: 0.5, densita: 0.35, sole: 0.62, vista: 3200, nebbia: 0.011, spessa: 46, grigio: 0.5 },
  sabbia: { ...SERENO, copertura: 0.3, densita: 0.3, sole: 0.42, vista: 900, nebbia: 0.011, spessa: 110, grigio: 0.2, polvere: 1, vento: 14, raffiche: 0.35 },
};

/** Fuori dal deserto la tempesta di sabbia è solo un gran vento con l'aria velata. */
const LONTANO_DALLA_SABBIA: Tempo = { ...SERENO, copertura: 0.42, sole: 0.75, vista: 2600, grigio: 0.45, polvere: 0.6, vento: 10, raffiche: 0.25 };

/** Quanto si è dentro la tempesta di sabbia, da 0 a 1. */
export function nelDeserto(x: number, z: number): number {
  const [piena, finisce] = CONFIG.cielo.tempesta;
  const t = limita((finisce! - Math.hypot(x - LUOGHI.deserto.x, z - LUOGHI.deserto.z)) / (finisce! - piena!), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Il tempo che fa, e quello verso cui sta cambiando. */
export class Meteo {
  readonly adesso: Tempo = { ...SERENO };
  quale: IdMeteo = 'sereno';
  /** Quanto siamo dentro il deserto (`nelDeserto`): conta solo con la tempesta di sabbia. */
  sabbia = 1;
  /** Terra e strade bagnate, da 0 a 1: ci mettono un po' ad asciugarsi. */
  bagnato = 0;

  constructor(quale: IdMeteo = 'sereno') {
    this.scegli(quale, true);
  }

  scegli(quale: IdMeteo, subito = false): void {
    this.quale = quale;
    if (!subito) return;
    Object.assign(this.adesso, this.verso);
    this.bagnato = this.adesso.pioggia;
  }

  /** Il tempo a cui si sta andando, qui. */
  private get verso(): Tempo {
    const t = TEMPI[this.quale];
    if (this.quale !== 'sabbia' || this.sabbia >= 1) return t;
    const esce = { ...t };
    for (const k of Object.keys(t) as (keyof Tempo)[]) {
      const [a, b] = [LONTANO_DALLA_SABBIA[k], t[k]];
      esce[k] = k === 'vista' || k === 'spessa' ? a * (b / a) ** this.sabbia : a + (b - a) * this.sabbia;
    }
    return esce;
  }

  /** Cambia poco a poco; `secondi` = tempo per arrivare quasi in fondo. Vero se qualcosa si è mosso. */
  passo(dt: number, secondi: number): boolean {
    const a = this.adesso;
    const b = this.verso;
    let mosso = false;
    for (const k of Object.keys(a) as (keyof Tempo)[]) {
      // la vista si allunga e si accorcia in proporzione, altrimenti la nebbia arriverebbe tutta alla fine
      const lunga = k === 'vista' || k === 'spessa';
      const v = lunga ? Math.exp(insegui(Math.log(a[k]), Math.log(b[k]), secondi / 3, dt)) : insegui(a[k], b[k], secondi / 3, dt);
      const vicino = Math.abs(v - b[k]) < 1e-3 * Math.max(1e-3, Math.abs(b[k]));
      const nuovo = vicino ? b[k] : v;
      if (nuovo !== a[k]) mosso = true;
      a[k] = nuovo;
    }
    this.bagnato = insegui(this.bagnato, a.pioggia, a.pioggia > this.bagnato ? 9 : 40, dt);
    return mosso;
  }
}

/** Quanto è notte, da 0 a 1, dall'altezza del sole (seno dell'angolo). */
export const buio = (sole: number): number => {
  const t = Math.min(1, Math.max(0, (0.03 - sole) / 0.19));
  return t * t * (3 - 2 * t);
};
