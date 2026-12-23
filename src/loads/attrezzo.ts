import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { soffioRotore } from '../physics/carico';
import type { Corda } from '../physics/corda';
import { Filo } from '../physics/filo';
import { gradino, insegui, limita } from '../physics/numeri';
import type { Pezzo } from './cortile';
import { Funi } from './funi';
import type { Modelli } from './modelli';

/** Quanto è alto il corpo del gancio: la corda vi entra dall'alto, e il disegno si ferma lì dentro. */
const CORPO = 0.52;
/** Perno della sicura, visto dal gancio (come in tools/blender/oggetti.py). */
const PERNO = new THREE.Vector3(0.024, 0.152, 0);
const TINTA = new THREE.Color('#b9a679');

/** La corda come si vede, con il suo gancio: segue la corda della fisica. */
export class Attrezzo {
  readonly gruppo = new THREE.Group();
  readonly filo: Filo;
  private readonly funi = new Funi(9000);
  private readonly gancio = new THREE.Group();
  private readonly sicura = new THREE.Group();
  private readonly giro = new THREE.Quaternion();
  private apre = 0;
  private attiva = false;

  constructor(readonly corda: Corda, modelli: Modelli) {
    this.filo = new Filo(corda.mondo, CONFIG.corda.spessore / 2);
    const sicura = modelli.mesh('sicura');
    sicura.position.copy(PERNO).negate();
    this.sicura.position.copy(PERNO);
    this.sicura.add(sicura);
    this.gancio.add(modelli.mesh('gancio'), this.sicura);
    this.gruppo.add(this.funi.mesh, this.gancio);
    this.gruppo.visible = false;
  }

  /** Dove si vede il gancio: con la corda lenta non è sull'apice delle cinghie, ma dove è caduto. */
  get punta(): THREE.Vector3 {
    const x = this.filo.adesso;
    return new THREE.Vector3(x[x.length - 3], x[x.length - 2], x[x.length - 1]);
  }

  /** Punta del gancio nell'ultima immagine, interpolata. */
  readonly vista = new THREE.Vector3();

  /** Dopo un salto (inizio del volo, carico appeso subito): la corda riparte già stesa. */
  stendi(): void {
    if (this.corda.riposto) return;
    this.filo.stendi(this.corda.adesso);
    this.attiva = true;
  }

  /** Dopo il passo della fisica. `legacci` = dove sono legate le cinghie dell'oggetto appeso, e quanto sono lunghe. */
  passo(dt: number, legacci: readonly { p: THREE.Vector3; lunga: number }[] | null): void {
    const c = this.corda;
    if (c.riposto) {
      this.attiva = false;
      return;
    }
    if (!this.attiva) this.stendi();
    const { volo } = c;
    const meta = new THREE.Vector3().lerpVectors(c.adesso.alto, c.adesso.basso, 0.5);
    this.filo.passo(dt, c.prima, c.adesso, { vento: volo.letture.vento, soffio: soffioRotore(volo, meta), tensione: c.tensione, tempo: volo.tempo }, legacci);
    // la sicura si apre un attimo prima di toccare l'anello e si richiude di scatto
    const t = c.presa?.t ?? 1;
    const vuole = c.presa ? gradino(t, 0.45, 0.7) * (1 - gradino(t, 0.93, 0.97)) : 0;
    this.apre = insegui(this.apre, vuole, 0.03, dt);
  }

  /** Apre la sicura di scatto: il carico cade. */
  scatta(): void {
    this.apre = 1;
  }

  /** Disegna corda, gancio e cinghie dell'oggetto appeso o ancora in movimento. */
  anima(k: number, dt: number, vivi: readonly { pezzo: Pezzo; appeso: boolean }[]): void {
    const c = this.corda;
    this.gruppo.visible = !c.riposto || vivi.length > 0;
    if (!this.gruppo.visible) return;
    this.funi.inizia();
    let punta: THREE.Vector3 | undefined;
    if (!c.riposto) {
      const { prima, adesso, n } = this.filo;
      const punti = new Float64Array(n * 3);
      for (let i = 0; i < punti.length; i++) punti[i] = prima[i]! + (adesso[i]! - prima[i]!) * k;
      punta = this.vista.fromArray(punti, (n - 1) * 3).clone();
      // il corpo del gancio segue la corda che gli sta sopra
      let i = n - 2;
      const su = new THREE.Vector3();
      do su.fromArray(punti, i * 3).sub(punta);
      while (su.length() < CORPO && --i >= 0);
      if (su.lengthSq() < 1e-6) su.set(0, 1, 0);
      const asse = su.clone().normalize();
      const prua = c.volo.letture.prua;
      const base = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -prua);
      const meta = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), asse).multiply(base);
      if (dt > 0.2) this.giro.copy(meta);
      else this.giro.slerp(meta, 1 - Math.exp(-dt / 0.04));
      this.gancio.position.copy(punta);
      this.gancio.quaternion.copy(this.giro);
      this.gancio.visible = c.lunghezza > 0.12;
      this.sicura.rotation.z = limita(this.apre, 0, 1) * 0.9;
      const testa = new THREE.Vector3(0, CORPO, 0).applyQuaternion(this.giro).add(punta);
      // l'ultimo tratto punta dentro il corpo del gancio
      const lungo = punti.slice(0, (Math.max(i, 0) + 1) * 3);
      const tutti = new Float64Array(lungo.length + 3);
      tutti.set(lungo);
      testa.toArray(tutti, lungo.length);
      const s = CONFIG.corda.spessore / 2;
      if (tutti.length >= 6 && c.lunghezza > CORPO) this.funi.stendi({ punti: tutti, trama: 'intrecciata', largo: s, spesso: s, colore: TINTA, fitta: 3 });
    }
    for (const v of vivi) for (const l of v.pezzo.linee(k, v.appeso ? punta : undefined)) this.funi.stendi(l);
    this.funi.finisci();
  }
}
