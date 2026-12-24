import { CONFIG } from '../config';
import { avvicina, limita, mescola } from '../physics/numeri';

export interface Coppia {
  /** Destra positiva. */
  x: number;
  /** Su (o avanti) positivo. */
  y: number;
}

/** Curva progressiva: vicino al centro i movimenti sono molto fini, a fondo corsa si arriva sempre a 1. */
export function curva(x: number, sensibilita = 1, morta: number = CONFIG.comandi.zonaMorta): number {
  const m = limita(Math.abs(x) * Math.max(1, sensibilita), 0, 1);
  if (m <= morta) return 0;
  const t = (m - morta) / (1 - morta);
  const cubo = limita(CONFIG.comandi.progressiva + (1 - sensibilita) * 0.6, 0, 0.92);
  return Math.sign(x) * mescola(t, t ** 3, cubo);
}

/** Curva su una levetta intera: agisce sulla distanza dal centro, la direzione resta quella del pollice. */
export function curvaCoppia({ x, y }: Coppia, sensibilita = 1, morta = 0): Coppia {
  const lungo = Math.hypot(x, y);
  const forza = lungo > 0 ? curva(Math.min(1, lungo), sensibilita, morta) / lungo : 0;
  return forza === 0 ? { x: 0, y: 0 } : { x: x * forza, y: y * forza };
}

/** Da corsa grezza a corsa utile: 0 esatto nella zona morta, subito fuori riparte da zero, 1 poco prima del fondo. */
const utile = (m: number, morta: number, fine: number): number => (m <= morta ? 0 : limita((m - morta) / Math.max(0.01, fine - morta), 0, 1));

/** Levetta con zona morta circolare. Un valore non valido vale come fermo. */
export function levetta(x: number, y: number, morta: number = CONFIG.controller.mortaLevette, fine: number = CONFIG.controller.fineCorsa): Coppia {
  const m = Math.hypot(x, y);
  const u = Number.isFinite(m) ? utile(m, morta, fine) : 0;
  return u === 0 ? { x: 0, y: 0 } : { x: (x / m) * u, y: (y / m) * u };
}

export const grilletto = (v: number, morta: number = CONFIG.controller.mortaGrilletti, fine: number = CONFIG.controller.fineCorsa): number => (Number.isFinite(v) ? utile(v, morta, fine) : 0);

/** Un asse solo con il suo corridoio: spingendo dritto, l'altro asse resta a 0 esatto. */
export const corridoio = (v: number, largo: number = CONFIG.controller.corridoio): number => {
  const m = Math.abs(v);
  return m <= largo ? 0 : Math.sign(v) * limita((m - largo) / (1 - largo), 0, 1);
};

/** Un tasto è tutto o niente: qui diventa un comando che cresce e cala in un tempo preciso, e torna a 0 esatto. */
export class Rampa {
  valore = 0;

  passo(dt: number, meta: number, sale: number, cala: number): number {
    // tornando verso il centro, o cambiando verso, vale il tempo di calata
    const cresce = meta !== 0 && this.valore * meta >= 0 && Math.abs(meta) >= Math.abs(this.valore);
    this.valore = avvicina(this.valore, meta, dt / (cresce ? sale : cala));
    return this.valore;
  }
}

/** Corda comandata da un tasto: parte lenta e dopo mezzo secondo accelera fino alla velocità piena. */
export class PartenzaLenta {
  private da = 0;
  private verso = 0;

  passo(dt: number, verso: number): number {
    if (verso !== this.verso) this.da = 0;
    this.verso = verso;
    if (verso === 0) return 0;
    const { lenta, dopo, accelera } = CONFIG.controller.corda;
    this.da += dt;
    return verso * mescola(lenta, 1, limita((this.da - dopo) / accelera, 0, 1));
  }
}
