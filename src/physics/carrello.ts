import { Vector3, type Quaternion } from 'three/webgpu';
import type { DatiRuota } from '../vehicles/dati';
import { GRAVITA, limita } from './numeri';
import type { Appoggio } from './mondo';

/** Attrito delle gomme e quanto il carrello può affondare oltre la posizione di riposo, in metri. */
const ATTRITO = 0.75;
const FONDO = 0.16;

export interface Contatto {
  punto: Vector3;
  forza: Vector3;
  /** Velocità con cui la ruota va contro il suolo, in m/s. */
  impatto: number;
}

/** Una ruota con molla, ammortizzatore, freno e aderenza vera: da ferma non scivola nemmeno in pendenza. */
export class Ruota {
  /** Schiacciamento in metri: 0 = tutta estesa, `corsa` = riposo a terra. */
  schiaccia = 0;
  aTerra = false;
  /** Carico in newton. */
  carico = 0;
  /** Angolo di rotolamento, in radianti. */
  gira = 0;
  /** Spostamento elastico della gomma rispetto al punto in cui ha fatto presa. */
  private readonly presa = new Vector3();
  private readonly molla: number;
  private readonly freno: number;

  constructor(readonly dati: DatiRuota, caricoFermo: number) {
    this.molla = caricoFermo / dati.corsa;
    this.freno = 1.15 * Math.sqrt(this.molla * (caricoFermo / GRAVITA));
  }

  /** Forza del terreno sulla ruota, oppure null se è in aria. */
  passo(dt: number, posizione: Vector3, rotazione: Quaternion, velocitaIn: (p: Vector3) => Vector3, sotto: (p: Vector3) => Appoggio, frenata: boolean): Contatto | null {
    const d = this.dati;
    const su = new Vector3(0, 1, 0).applyQuaternion(rotazione);
    // punto più basso della ruota quando l'elicottero è fermo
    const punto = new Vector3(d.centro[0], d.centro[1] - d.raggio, d.centro[2]).applyQuaternion(rotazione).add(posizione);
    const s = sotto(punto);
    const lungo = Math.max(0.45, su.dot(s.normale));
    const affonda = d.corsa + ((s.quota - punto.y) * s.normale.y) / lungo;
    this.aTerra = affonda > 0 && su.y > 0.2;
    if (!this.aTerra) {
      this.schiaccia = 0;
      this.carico = 0;
      this.presa.set(0, 0, 0);
      return null;
    }
    const v = velocitaIn(punto);
    const vn = v.dot(s.normale);
    // arrivata a fondo corsa, la molla diventa durissima
    const oltre = Math.max(0, affonda - d.corsa - FONDO);
    this.schiaccia = Math.min(affonda, d.corsa + FONDO);
    this.carico = Math.max(0, this.molla * affonda + this.molla * 9 * oltre - this.freno * vn);

    const vt = v.clone().addScaledVector(s.normale, -vn);
    const avanti = new Vector3(0, 0, -1).applyQuaternion(rotazione);
    avanti.addScaledVector(s.normale, -avanti.dot(s.normale)).normalize();
    this.gira += (vt.dot(avanti) / d.raggio) * dt;
    this.presa.addScaledVector(vt, dt);
    this.presa.addScaledVector(s.normale, -this.presa.dot(s.normale));
    const rigida = this.molla * 1.6;
    const tangente = this.presa.clone().multiplyScalar(-rigida).addScaledVector(vt, -this.freno * 0.8);
    if (!frenata) {
      // ruota libera: resta solo l'aderenza laterale e un filo di resistenza
      const lungoRuota = tangente.dot(avanti);
      tangente.addScaledVector(avanti, limita(lungoRuota, -0.03 * this.carico, 0.03 * this.carico) - lungoRuota);
      this.presa.addScaledVector(avanti, -this.presa.dot(avanti));
    }
    const massima = ATTRITO * this.carico;
    const f = tangente.length();
    if (f > massima) {
      tangente.multiplyScalar(massima / f);
      this.presa.copy(tangente).multiplyScalar(-1 / rigida);
    }
    return { punto, forza: tangente.addScaledVector(s.normale, this.carico), impatto: -vn };
  }
}

/** Ruote con il carico da fermo ripartito secondo la distanza dal baricentro. */
export function creaRuote(dati: readonly DatiRuota[], peso: number): Ruota[] {
  const davanti = dati.filter((r) => r.centro[2] < 0);
  const dietro = dati.filter((r) => r.centro[2] >= 0);
  const zd = davanti[0]!.centro[2];
  const zp = dietro[0]!.centro[2];
  const quota = zp / (zp - zd);
  return dati.map((r) => new Ruota(r, (peso * GRAVITA * (r.centro[2] < 0 ? quota / davanti.length : (1 - quota) / dietro.length))));
}
