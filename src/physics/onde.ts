import { CONFIG } from '../config';
import { limita } from './numeri';

/** Un treno d'onde: direzione, lunghezza, altezza a metà strada tra cresta e cavo. */
export interface Onda {
  /** Numero d'onda per componente, in radianti al metro. */
  kx: number;
  kz: number;
  lunga: number;
  /** Semialtezza con il mare "mosso", in metri. */
  alta: number;
  /** Radianti al secondo. */
  veloce: number;
  fase: number;
  /** Quanto fondale serve perché l'onda sia intera: 1 / metri. */
  fondo: number;
}

/** Quattro scale: onde lunghe dal largo, onde di vento, onde corte, increspature. Direzioni in gradi, 90 = verso est. */
const TRENI: [lunga: number, alta: number, verso: number][] = [
  [118, 0.2, 82], [76, 0.15, 104],
  [47, 0.115, 66], [33, 0.085, 117],
  [21, 0.055, 88], [14.5, 0.04, 48],
  [9.4, 0.026, 128], [6.3, 0.017, 73],
];

export const ONDE: readonly Onda[] = TRENI.map(([lunga, alta, verso], i) => {
  const k = (2 * Math.PI) / lunga;
  const v = (verso * Math.PI) / 180;
  return { kx: Math.sin(v) * k, kz: -Math.cos(v) * k, lunga, alta, veloce: Math.sqrt(9.81 * k), fase: (i * 2.399) % (2 * Math.PI), fondo: 1 / (0.09 * lunga) };
});

/** Creste più strette dei cavi, come nell'acqua vera. */
export const CRESTA = 1.35;

/**
 * Il mare: la quota dell'acqua in ogni punto e istante. La scheda grafica fa lo stesso conto con gli stessi numeri,
 * così ciò che galleggia sta dove si vede l'acqua.
 */
export class Onde {
  /** Secondi trascorsi. */
  tempo = 0;
  /** Quanto è mosso adesso: moltiplica l'altezza delle onde. Ci arriva poco a poco. */
  stato = 1;
  voluto = 1;

  passo(dt: number): void {
    this.tempo += dt;
    this.stato += (this.voluto - this.stato) * (1 - Math.exp(-dt / CONFIG.mare.cambia));
  }

  /** Angolo di ogni onda dovuto al tempo, tra 0 e 2π: la scheda grafica conta con meno cifre. */
  static fase(o: Onda, tempo: number): number {
    return (o.veloce * tempo + o.fase) % (2 * Math.PI);
  }

  /** Quota dell'acqua sopra il livello medio dove il fondale è a `fondo` metri. */
  altezza(x: number, z: number, fondo: number): number {
    let h = 0;
    for (const o of ONDE) {
      const s = Math.sin(o.kx * x + o.kz * z - Onde.fase(o, this.tempo));
      h += o.alta * limita(fondo * o.fondo + CONFIG.mare.riva, 0, 1) * (2 * ((s + 1) / 2) ** CRESTA - 1);
    }
    return h * this.stato * riparo(x, z);
  }

  /** Oltre questa quota l'acqua non arriva mai. */
  get massima(): number {
    return this.stato * 0.75;
  }
}

/** Dentro il porto le onde quasi non entrano: 1 = mare aperto. */
export function riparo(x: number, z: number): number {
  const { x: px, z: pz, raggio, calma } = CONFIG.mare.porto;
  const q = ((x - px) ** 2 + (z - pz) ** 2) / raggio ** 2;
  return 1 - calma * Math.exp(-q * q);
}
