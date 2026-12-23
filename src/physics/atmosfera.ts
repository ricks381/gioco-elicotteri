import { Vector3 } from 'three/webgpu';
import { CONFIG } from '../config';
import { limita, rumore1 } from './numeri';

/** Densità dell'aria rispetto al livello del mare: 1 a quota zero, circa 0,91 a 1.000 m. */
export const densitaRelativa = (quota: number): number => Math.max(0, 1 - 2.25577e-5 * Math.max(0, quota)) ** 4.2559;

/** Quello che al vento serve sapere del terreno. */
export interface Rilievo {
  altezza(x: number, z: number): number;
}

/**
 * Vento medio più raffiche con rumore coerente. Cresce con la quota, accelera sui crinali,
 * sale dal lato esposto e scende dietro le montagne.
 */
export class Vento {
  /** Velocità media a 10 m dal suolo, in m/s. */
  velocita = 0;
  /** Direzione da cui soffia, in gradi: 0 = nord, 90 = est. */
  da = 270;

  constructor(private readonly seme: number) {}

  /** Vento in un punto e in un istante (secondi dall'inizio), in m/s. */
  a(p: { x: number; y: number; z: number }, t: number, rilievo: Rilievo, dove = new Vector3()): Vector3 {
    if (this.velocita <= 0) return dove.set(0, 0, 0);
    const c = CONFIG.vento;
    const suolo = rilievo.altezza(p.x, p.z);
    const alto = Math.max(0, p.y - suolo);
    // la raffica viaggia con il vento: due punti vicini la sentono quasi insieme
    const verso = ((this.da + 180) * Math.PI) / 180;
    const lungo = (Math.sin(verso) * p.x - Math.cos(verso) * p.z) / Math.max(3, this.velocita);
    const s = t - lungo;
    const raffica = 0.65 * rumore1(s / c.periodoRaffiche, this.seme) + 0.35 * rumore1((s * 3.3) / c.periodoRaffiche, this.seme + 1);
    const gira = c.rotazioneRaffiche * (Math.PI / 180) * rumore1(s / (c.periodoRaffiche * 1.7), this.seme + 2);

    const passo = c.scalaRilievo;
    const pendX = (rilievo.altezza(p.x + passo, p.z) - rilievo.altezza(p.x - passo, p.z)) / (2 * passo);
    const pendZ = (rilievo.altezza(p.x, p.z + passo) - rilievo.altezza(p.x, p.z - passo)) / (2 * passo);
    const attorno = (rilievo.altezza(p.x + 4 * passo, p.z) + rilievo.altezza(p.x - 4 * passo, p.z) + rilievo.altezza(p.x, p.z + 4 * passo) + rilievo.altezza(p.x, p.z - 4 * passo)) / 4;
    const crinale = limita((suolo - attorno) / 60, -0.35, 0.5) * Math.exp(-alto / 80);

    const forza = this.velocita * limita((Math.max(alto, 1) / 10) ** 0.14, 0.7, 1.9) * (1 + c.raffiche * raffica + crinale);
    const vx = Math.sin(verso + gira) * forza;
    const vz = -Math.cos(verso + gira) * forza;
    const sale = (vx * pendX + vz * pendZ) * Math.exp(-alto / c.altezzaRilievo) * Math.min(1, alto / 12);
    const turbolenza = 0.06 * this.velocita * rumore1((s * 2.1) / c.periodoRaffiche, this.seme + 3) * Math.min(1, alto / 12);
    return dove.set(vx, sale + turbolenza, vz);
  }
}
