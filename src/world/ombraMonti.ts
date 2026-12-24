import * as THREE from 'three/webgpu';
import { float, mix, smoothstep, texture, uniform, vec2 } from 'three/tsl';
import type { Numero, Terna } from '../fx/tipi';
import type { Rilievo } from './rilievo';

const CELLE = 640;

/** Quota sotto cui si è in ombra di un rilievo, per ogni punto di una griglia. `verso` = direzione verso il sole. */
export function quoteInOmbra(altezze: Float32Array, n: number, passo: number, verso: readonly [number, number, number], dove = new Float32Array(n * n)): Float32Array {
  const [x, y, z] = verso;
  const lungoX = Math.abs(x) >= Math.abs(z);
  const grande = Math.max(Math.abs(x), Math.abs(z));
  if (grande < 1e-4) return dove.fill(-1e4);
  // si va dal lato del sole verso quello opposto, una fila alla volta: ogni punto eredita l'ombra della fila prima
  const scarto = (lungoX ? z : x) / grande;
  const scende = (Math.max(y, 0) / grande) * passo;
  const versoSole = Math.sign(lungoX ? x : z);
  const [avanti, fianco] = lungoX ? [1, n] : [n, 1];
  for (let k = 0; k < n; k++) {
    const i = versoSole > 0 ? n - 1 - k : k;
    for (let j = 0; j < n; j++) {
      const qui = i * avanti + j * fianco;
      if (k === 0) {
        dove[qui] = -1e4;
        continue;
      }
      const s = Math.min(n - 1, Math.max(0, j + scarto));
      const j0 = Math.min(n - 2, Math.floor(s));
      const f = s - j0;
      const fila = (i + versoSole) * avanti;
      const [a, b] = [fila + j0 * fianco, fila + (j0 + 1) * fianco];
      const terra = altezze[a]! * (1 - f) + altezze[b]! * f;
      const ombra = dove[a]! * (1 - f) + dove[b]! * f;
      dove[qui] = Math.max(terra, ombra) - scende;
    }
  }
  return dove;
}

/** Ombra che le montagne fanno sul resto della mappa, col sole basso. Si rifà solo quando il sole si è spostato. */
export class OmbraMonti {
  private readonly passo: number;
  private readonly altezze: Float32Array;
  private readonly quote = new Float32Array(CELLE * CELLE);
  private readonly mappa: THREE.DataTexture;
  private readonly fatta = new THREE.Vector3();
  private readonly quanto = uniform(1);

  constructor(rilievo: Rilievo) {
    this.passo = rilievo.lato / CELLE;
    this.altezze = new Float32Array(CELLE * CELLE);
    const da = -rilievo.lato / 2 + this.passo / 2;
    for (let j = 0; j < CELLE; j++) for (let i = 0; i < CELLE; i++) this.altezze[j * CELLE + i] = rilievo.altezza(da + i * this.passo, da + j * this.passo);
    // cime smussate: con il sole raso ogni dosso di mezzo metro farebbe un dito d'ombra lungo trenta
    for (let volta = 0; volta < 2; volta++) for (const salto of [1, CELLE]) {
      const v = Float32Array.from(this.altezze);
      for (let i = salto; i < v.length - salto; i++) this.altezze[i] = v[i]! * 0.5 + (v[i - salto]! + v[i + salto]!) * 0.25;
    }
    this.mappa = new THREE.DataTexture(new Uint16Array(CELLE * CELLE), CELLE, CELLE, THREE.RedFormat, THREE.HalfFloatType);
    this.mappa.magFilter = this.mappa.minFilter = THREE.LinearFilter;
    this.mappa.name = 'ombra-monti';
  }

  aggiorna(verso: THREE.Vector3): void {
    // con il sole alto le montagne si fanno ombra solo da sole, e a quello pensano già le pendenze
    this.quanto.value = 1 - THREE.MathUtils.smoothstep(verso.y, 0.6, 0.75);
    if (this.fatta.distanceTo(verso) < 0.004 || this.quanto.value === 0) return;
    this.fatta.copy(verso);
    quoteInOmbra(this.altezze, CELLE, this.passo, verso.toArray(), this.quote);
    const dati = this.mappa.image.data as unknown as Uint16Array;
    for (let i = 0; i < dati.length; i++) dati[i] = THREE.DataUtils.toHalfFloat(Math.max(-2000, this.quote[i]!));
    this.mappa.needsUpdate = true;
  }

  /** Quanta luce passa verso un punto: 0 = in ombra. */
  luce(p: Terna): Numero {
    const lato = this.passo * CELLE;
    const uv = p.xz.div(lato).add(0.5);
    const fuori = vec2(uv.sub(0.5).abs()).x.max(uv.sub(0.5).abs().y);
    const sopra = smoothstep(-3, 9, p.y.sub(texture(this.mappa, uv).level(float(0)).r));
    return mix(float(1), sopra, this.quanto.mul(smoothstep(0.499, 0.48, fuori))) as unknown as Numero;
  }
}
