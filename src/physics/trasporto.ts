import { Vector3 } from 'three/webgpu';
import type { Agganciabile } from './carico';
import type { Corda } from './corda';
import type { MondoFisico } from './mondo';
import type { Volo } from './volo';

/** Un elicottero parcheggiato visto come carico: l'altro può appenderlo al gancio. */
export class Trasporto implements Agganciabile {
  readonly apice: Vector3;
  corda: Corda | null = null;
  altezza = 0;
  /** Perché adesso non si può agganciare. */
  motivo: () => string | null = () => null;
  private quieto = 0;

  /** `alto` = altezza, rispetto all'elicottero, a cui le cinghie si riuniscono sul gancio; `anello` = dove il gancio va a prenderle. */
  constructor(private readonly mondo: MondoFisico, readonly volo: Volo, alto: number, readonly anello: Vector3) {
    this.apice = new Vector3(0, alto, 0);
    mondo.carichi.add(this);
  }

  get nome(): string {
    return this.volo.dati.nome;
  }

  /** Si trasporta vuoto: senza equipaggio e senza carburante. */
  get massa(): number {
    return this.volo.dati.reale.pesoVuoto;
  }

  get corpo() {
    return this.volo.corpo;
  }

  get impedimento(): string | null {
    return this.motivo();
  }

  distanza(p: Vector3): number {
    return this.volo.distanza(p);
  }

  inversa(p: Vector3, n: Vector3): number {
    return this.volo.inversa(p, n);
  }

  tira(f: Vector3, p: Vector3): void {
    this.volo.tira(f, p);
  }

  /** Lo appende subito, dritto e fermo sotto l'altro, con il muso dalla stessa parte. */
  appendi(c: Corda): void {
    const p = c.alto.clone().sub(new Vector3(0, c.lunghezza, 0)).sub(this.apice);
    this.volo.sospeso(p, c.volo.letture.prua);
    c.appendi(this);
  }

  sospendi(c: Corda | null): void {
    this.corda = c;
    this.quieto = 0;
    if (c) this.volo.trasporta(true);
    this.volo.appeso(c !== null);
  }

  /** Dopo il passo del mondo. Posato e fermo torna parcheggiato. */
  dopo(dt: number): void {
    if (!this.volo.trasportato) return;
    const { posizione } = this.volo.adesso;
    this.altezza = Math.max(0, this.volo.letture.altezza);
    if (this.corda) return;
    const v = this.volo.corpo.linvel();
    const w = this.volo.corpo.angvel();
    this.quieto = Math.hypot(v.x, v.y, v.z) < 0.06 && Math.hypot(w.x, w.y, w.z) < 0.04 ? this.quieto + dt : 0;
    if (this.quieto > 1 || posizione.y < this.mondo.rilievo.altezza(posizione.x, posizione.z) - 6) this.volo.trasporta(false);
  }

  libera(): void {
    this.mondo.carichi.delete(this);
  }
}
