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
  /** Raffiche in più del maltempo, da sommare a quelle di sempre. */
  raffiche = 0;
  /** Direzione da cui soffia, in gradi: 0 = nord, 90 = est. */
  da: number = CONFIG.vento.da;
  /** Quanto si sentono gli scossoni dietro il faro: 1 in Realistica, meno in Assistita. */
  scossoni = 1;
  /** Il faro dell'isolotto, se c'è: base e altezza della torre. */
  faro: { x: number; z: number; base: number; alto: number } | null = null;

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

    // sull'isolotto niente frena il vento: raffiche più forti e più fitte che a terra
    const f = this.faro;
    const largo = f ? Math.exp(-(((p.x - f.x) ** 2 + (p.z - f.z) ** 2) / c.isolotto.raggio ** 2)) : 0;
    const strappi = largo > 0.01 ? c.isolotto.raffiche * largo * (0.6 * raffica + 0.55 * rumore1((s * 5.1) / c.periodoRaffiche, this.seme + 4)) : 0;
    const forza = this.velocita * limita((Math.max(alto, 1) / 10) ** 0.14, 0.7, 1.9) * (1 + (c.raffiche + this.raffiche) * raffica + strappi + crinale);
    const vx = Math.sin(verso + gira) * forza;
    const vz = -Math.cos(verso + gira) * forza;
    const sale = (vx * pendX + vz * pendZ) * Math.exp(-alto / c.altezzaRilievo) * Math.min(1, alto / 12);
    const turbolenza = 0.06 * this.velocita * rumore1((s * 2.1) / c.periodoRaffiche, this.seme + 3) * Math.min(1, alto / 12);
    dove.set(vx, sale + turbolenza, vz);
    if (f && largo > 0.3) this.scia(p, t, f, Math.sin(verso + gira), -Math.cos(verso + gira), dove);
    return dove;
  }

  /** Sottovento alla torre l'aria rallenta e gira su se stessa: vortici che si staccano da una parte e dall'altra. */
  private scia(p: { x: number; y: number; z: number }, t: number, f: { x: number; z: number; base: number; alto: number }, ux: number, uz: number, dove: Vector3): void {
    const [dx, dz] = [p.x - f.x, p.z - f.z];
    const dietro = dx * ux + dz * uz;
    if (dietro < 2) return;
    const fianco = dx * -uz + dz * ux;
    const larga = 7 + dietro * 0.16;
    const k = Math.exp(-((fianco / larga) ** 2)) * Math.exp(-dietro / 75) * limita((f.base + f.alto + 14 - p.y) / 14, 0, 1) * this.scossoni * CONFIG.vento.isolotto.scossoni;
    if (k < 0.01) return;
    const v = this.velocita;
    const giri = (t * 0.2 * v) / 6 - dietro / 26;
    const lato = Math.sin(giri * 2 * Math.PI) * 0.75 + 0.5 * rumore1(t * 1.3, this.seme + 5);
    dove.x += v * k * (-0.55 * ux + lato * -uz + 0.3 * rumore1(t * 1.9, this.seme + 6) * ux);
    dove.z += v * k * (-0.55 * uz + lato * ux + 0.3 * rumore1(t * 1.9, this.seme + 6) * uz);
    dove.y += v * k * 0.5 * rumore1(t * 1.5 - dietro * 0.05, this.seme + 7);
  }
}
