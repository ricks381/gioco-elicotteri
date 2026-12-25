import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { Figura, pezzi, type Segnale } from './figura';
import { LUOGHI } from './luoghi';
import { ALZA } from './isolotto';
import { Mobili } from './mobili';
import type { Muratura } from './muratura';
import type { Rilievo } from './rilievo';

/** Che segnale serve: `avanti` e `destra` = quanto l'elicottero deve muoversi, visto dal pilota; `alto` = metri sopra la piazzola. */
export function scegliSegnale(avanti: number, destra: number, alto: number, vicino: number): Segnale {
  const c = CONFIG.segnalatore;
  if (vicino > c.vede) return 'riposo';
  if (vicino > c.guida) return 'saluta';
  if (alto < 0.35) return vicino < 13 ? 'a terra' : 'riposo';
  const tolto = c.centro + Math.max(0, alto - 6) * 0.12;
  if (Math.hypot(avanti, destra) > tolto) return Math.abs(avanti) > Math.abs(destra) ? (avanti > 0 ? 'avanti' : 'indietro') : destra > 0 ? 'destra' : 'sinistra';
  return 'scendi';
}

/** La persona che guida l'atterraggio sulla piazzola dell'isolotto. */
export class Segnalatore {
  readonly mobili: Mobili;
  segnale: Segnale = 'riposo';
  private readonly figura: Figura;
  private durata = 0;

  constructor(muratura: Muratura, rilievo: Rilievo) {
    this.mobili = new Mobili(muratura, 'segnalatore', pezzi({ lavoro: true, giacca: '#e8641c', calzoni: '#2c3850', testa: '#e9e7df', pelle: '#b98563' }));
    this.figura = new Figura(this.mobili);
    const f = LUOGHI.faro;
    // sul bordo a nord-est, sopravento, fuori dal giro delle pale
    const [x, z] = [f.x + 13.5, f.z - 14.5];
    this.posto.set(x, Math.max(rilievo.altezza(x, z), Math.hypot(x - f.x, z - f.z) < 15 ? f.y + ALZA : 0), z);
    this.figura.giro = Math.atan2(x - f.x, z - f.z);
  }

  get posto(): THREE.Vector3 {
    return this.figura.posto;
  }

  /** `prua` in radianti, `vento` = aria che il rotore gli spinge addosso, in metri al secondo. */
  aggiorna(camera: THREE.Vector3, dt: number, elicottero: { p: THREE.Vector3; prua: number; alto: number; vento: number } | null): void {
    this.mobili.mesh.visible = camera.distanceTo(this.posto) < CONFIG.segnalatore.vista;
    this.durata += dt;
    const f = LUOGHI.faro;
    let nuovo: Segnale = 'riposo';
    let guarda = Math.atan2(this.posto.x - f.x, this.posto.z - f.z);
    if (elicottero) {
      const { p, prua } = elicottero;
      const [dx, dz] = [f.x - p.x, f.z - p.z];
      const vicino = Math.hypot(dx, dz);
      nuovo = scegliSegnale(dx * Math.sin(prua) - dz * Math.cos(prua), dx * Math.cos(prua) + dz * Math.sin(prua), elicottero.alto, vicino);
      if (vicino < CONFIG.segnalatore.vede) guarda = Math.atan2(this.posto.x - p.x, this.posto.z - p.z);
    }
    // un gesto dura almeno un secondo e mezzo, altrimenti non si capisce
    if (nuovo !== this.segnale && this.durata > 1.5) {
      this.segnale = nuovo;
      this.durata = 0;
    }
    if (this.mobili.mesh.visible) this.figura.muovi(dt, this.segnale, guarda, elicottero?.vento ?? 0);
  }
}
