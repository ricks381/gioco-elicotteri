import { Vector2, Vector3 } from 'three/webgpu';
import { CONFIG } from '../config';
import type { Volo } from './volo';
import { gradino, GRAVITA, limita } from './numeri';
import { ARIA } from './rotore';

/** Velocità a raso terra a una certa distanza dal centro, misurata in raggi: cresce fino a 1 raggio, poi cala. La stessa curva sta in `src/fx/scia.ts`. */
export const ventaglio = (s: number): number => (s < 1 ? s * (1.5 - 0.5 * s * s) : s ** -1.1) * (1 - gradino(s, 6, 9));

/**
 * L'aria che il rotore spinge in basso e che al suolo si apre ad anello.
 * È l'unico posto in cui si calcola: lo leggono polvere, erba, acqua, persone, bandiere e carichi.
 */
export class VentoRotore {
  /** Velocità dell'aria nel disco (m/s): la scia sotto arriva al doppio. */
  indotta = 0;
  /** Velocità massima a raso terra, a un raggio dal centro. */
  forza = 0;
  /** Quanto la scia tocca il suolo, da 0 a 1. */
  tocca = 0;
  raggio = 8;
  /** Quota della superficie sotto, e altezza del disco sopra di essa. */
  suolo = 0;
  alto = 100;
  /** Dove la scia arriva a terra (x, z): un punto per il Seahawk, un tratto lungo la fusoliera per il Chinook. */
  readonly da = new Vector2();
  readonly a = new Vector2();
  /** Direzione della fusoliera e quanto l'aria esce più forte dai lati che da davanti e dietro. */
  readonly asse = new Vector2(0, -1);
  lati = 0;
  /** Vento dell'atmosfera qui sotto. */
  readonly vento = new Vector3();

  aggiorna(volo: Volo): void {
    const { rotori } = volo.dati.volo;
    const { posizione, rotazione, dischi } = volo.adesso;
    const r0 = rotori[0]!;
    this.raggio = r0.raggio;
    this.vento.copy(volo.letture.vento);
    if (volo.parcheggiato || volo.giri < 0.12) {
      this.indotta = this.forza = this.tocca = 0;
      return;
    }
    const carico = dischi.reduce((s, d) => s + Math.max(0, d.carico), 0) / dischi.length;
    const spinta = (carico * volo.carattere.reggeKg * GRAVITA) / rotori.length;
    this.indotta = Math.sqrt(spinta / (2 * ARIA * Math.PI * r0.raggio * r0.raggio)) * Math.min(1, volo.giri);
    this.suolo = posizione.y + volo.dati.suolo - volo.letture.altezza;
    this.alto = Math.max(1, posizione.y + r0.centro[1] - this.suolo);

    const diametro = 2 * r0.raggio;
    const veloce = volo.letture.aria;
    this.tocca = (1 - gradino(this.alto, diametro * 0.5, diametro * CONFIG.scia.tocca)) * (1 - gradino(veloce, 9, 21));
    this.forza = 2 * this.indotta * this.tocca;

    // la colonna d'aria scende lungo l'albero del rotore, e intanto vento e movimento la lasciano indietro
    const su = new Vector3(0, 1, 0).applyQuaternion(rotazione);
    const cade = Math.min(4, this.alto / Math.max(4, 1.5 * this.indotta));
    const v = volo.letture.velocita;
    const via = new Vector2(this.vento.x - v.x, this.vento.z - v.z).multiplyScalar(cade).add(new Vector2(-su.x, -su.z).multiplyScalar(this.alto / Math.max(0.5, su.y)));
    via.clampLength(0, diametro * 1.6);
    const punta = new Vector3(0, 0, -1).applyQuaternion(rotazione);
    this.asse.set(punta.x, punta.z).normalize();
    const posa = (z: number, dove: Vector2) => dove.set(posizione.x, posizione.z).addScaledVector(this.asse, -z).add(via);
    const zeta = rotori.map((r) => r.centro[2] * 0.85);
    posa(Math.min(...zeta), this.da);
    posa(Math.max(...zeta), this.a);
    this.lati = rotori.length > 1 ? CONFIG.scia.lati : 0;
  }

  /** Vettore dal punto più vicino della scia a terra fino a (x, z). */
  dalCentro(x: number, z: number, dove = new Vector2()): Vector2 {
    const [lx, lz] = [this.a.x - this.da.x, this.a.y - this.da.y];
    const l2 = lx * lx + lz * lz;
    const t = l2 < 1e-6 ? 0 : limita(((x - this.da.x) * lx + (z - this.da.y) * lz) / l2, 0, 1);
    return dove.set(x - this.da.x - t * lx, z - this.da.y - t * lz);
  }

  /** Aria a raso terra in un punto: velocità orizzontale (x, z) in m/s, senza il vento dell'atmosfera. */
  raso(x: number, z: number, dove = new Vector2()): Vector2 {
    if (this.forza < 0.05) return dove.set(0, 0);
    this.dalCentro(x, z, dove);
    const d = dove.length();
    if (d < 1e-3) return dove.set(0, 0);
    dove.divideScalar(d);
    const lungo = dove.x * this.asse.x + dove.y * this.asse.y;
    return dove.multiplyScalar(this.forza * ventaglio(d / this.raggio) * (1 + this.lati * (1 - 2 * lungo * lungo)));
  }

  /** Quanto soffia a raso terra, in m/s. */
  soffia(x: number, z: number): number {
    return this.raso(x, z).length();
  }

  /** Tutta l'aria mossa dal rotore in un punto qualsiasi: scia che scende, ventaglio a terra, bordo che si arrotola verso l'alto e torna. */
  aria(p: Vector3, dove: Vector3): Vector3 {
    dove.set(0, 0, 0);
    if (this.indotta < 0.1) return dove;
    const r = this.raggio;
    const via = this.dalCentro(p.x, p.z);
    const d = via.length();
    if (d > 1e-4) via.divideScalar(d);
    else via.set(1, 0);
    const s = d / r;
    const z = Math.max(0, p.y - this.suolo);
    const lungo = via.x * this.asse.x + via.y * this.asse.y;
    const verso = 1 + this.lati * (1 - 2 * lungo * lungo);
    // ventaglio: sottile al centro, più spesso allontanandosi
    const spesso = r * (0.1 + 0.075 * s);
    let fuori = this.forza * ventaglio(s) * verso * Math.exp(-((z / spesso) ** 2));
    // sotto il disco l'aria scende e frena arrivando a terra
    const colonna = 1 - gradino(s, 0.75, 1.15);
    let su = 0;
    if (z < this.alto) su -= 2 * this.indotta * colonna * (1 - gradino(this.alto - z, r * 1.5, r * 4)) * gradino(z, 0, r * 0.55) * (0.5 + 0.5 * gradino(this.alto - z, 0, r));
    else su -= this.indotta * colonna * Math.exp(-(z - this.alto) / (r * 0.7));
    // rotolo: a terra va verso l'esterno, fuori sale, in alto torna indietro
    const { rotolo } = CONFIG.scia;
    const [dx, dz] = [s - rotolo.dove, z / r - rotolo.alto];
    const q = Math.hypot(dx, dz) / rotolo.largo;
    const gira = this.forza * verso * rotolo.forza * Math.exp(0.5 - q * q * 0.5);
    fuori += gira * (-dz / rotolo.largo);
    su += gira * (dx / rotolo.largo) * (z > 0.05 ? 1 : 0);
    // davanti al ventaglio l'aria ferma lo fa staccare da terra: lì la polvere sale come un muro
    const alza = gradino(s, 1.1, 1.9) * (1 - gradino(s, 2.6, 4.2)) * gradino(z, 0, r * 0.12) * (1 - gradino(z, r * 0.4, r * 1.3));
    su += this.forza * verso * rotolo.alza * alza;
    fuori *= 1 - 0.45 * alza;
    return dove.set(via.x * fuori, su, via.y * fuori);
  }
}

/** Velocità verso il basso dell'aria spinta dai rotori in un punto sotto l'elicottero, in m/s: è quella che preme sui carichi appesi. */
export function soffioRotore(volo: Volo, p: Vector3): number {
  if (volo.parcheggiato || volo.giri < 0.3) return 0;
  const { posizione, dischi } = volo.adesso;
  const v = volo.dati.volo;
  let w = 0;
  v.rotori.forEach((r, i) => {
    const spinta = Math.max(0, dischi[i]!.carico * ((volo.carattere.reggeKg * GRAVITA) / v.rotori.length));
    const vi = Math.sqrt(spinta / (2 * ARIA * Math.PI * r.raggio * r.raggio));
    const giu = posizione.y + r.centro[1] - p.y;
    const largo = Math.hypot(p.x - posizione.x, p.z - posizione.z);
    // la colonna d'aria accelera fino a un raggio sotto il disco, poi si allarga e si spegne; in velocità resta indietro
    w += vi * (1 + gradino(giu, 0, r.raggio)) * (1 - gradino(giu, r.raggio * 1.2, r.raggio * 5)) * (1 - gradino(largo, r.raggio * 0.8, r.raggio * 1.5)) * (giu > 0 ? 1 : 0) * (1 - gradino(volo.letture.aria, 8, 20));
  });
  return w / v.rotori.length + (v.rotori.length > 1 ? w * 0.15 : 0);
}
