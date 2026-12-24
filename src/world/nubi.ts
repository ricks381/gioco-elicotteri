import * as THREE from 'three/webgpu';
import { abs, clamp, exp, float, If, log2, max, min, mix, smoothstep, sqrt, texture, uniform, vec2 } from 'three/tsl';
import type { Coppia, Numero, Terna } from '../fx/tipi';

/** Quota della base delle nuvole e larghezza di una massa, in metri. */
export const NUBI = { base: 1700, massa: 3300, spesse: 0.26 };
/** Il rumore è un'immagine che si ripete ogni 32 caselle. */
const LATO = 512;
const CASELLE = 32;
/** Di quanti livelli rimpicciolire a ogni ottava: log2(2,08). */
const OTTAVA = 1.0566;

/** Rumore morbido tra −1 e 1, ripetibile senza giunture. */
function creaRumore(): THREE.DataTexture {
  let s = 11;
  const caso = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const frecce = Array.from({ length: CASELLE * CASELLE }, () => {
    const a = caso() * 2 * Math.PI;
    return [Math.cos(a) * 1.35, Math.sin(a) * 1.35] as const;
  });
  const dati = new Uint16Array(LATO * LATO);
  const curva = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  for (let y = 0; y < LATO; y++) {
    for (let x = 0; x < LATO; x++) {
      const [u, v] = [((x + 0.5) * CASELLE) / LATO, ((y + 0.5) * CASELLE) / LATO];
      const [i, j] = [Math.floor(u), Math.floor(v)];
      const [a, b] = [u - i, v - j];
      const g = (di: number, dj: number) => {
        const f = frecce[((j + dj) % CASELLE) * CASELLE + ((i + di) % CASELLE)]!;
        return f[0] * (a - di) + f[1] * (b - dj);
      };
      const [cu, cv] = [curva(a), curva(b)];
      dati[y * LATO + x] = THREE.DataUtils.toHalfFloat((g(0, 0) * (1 - cu) + g(1, 0) * cu) * (1 - cv) + (g(0, 1) * (1 - cu) + g(1, 1) * cu) * cv);
    }
  }
  const t = new THREE.DataTexture(dati, LATO, LATO, THREE.RedFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  t.name = 'rumore-nuvole';
  return t;
}

/**
 * Le nuvole: lo stesso disegno per il cielo e per la loro ombra sul terreno.
 * Il modo di scolpirle viene da `SkyMesh` di Three.js (licenza MIT): si legge il rumore alla base e in cima allo strato e in mezzo si riempie.
 */
export class Nubi {
  readonly rumore = creaRumore();
  /** Quanto cielo coprono e quanto sono dense, da 0 a 1. */
  readonly copertura = uniform(0.4);
  readonly densita = uniform(0.4);
  /** Quanto le ha portate il vento, in caselle di rumore: si riparte ogni 32 per non perdere precisione. */
  private readonly deriva = uniform(new THREE.Vector2());
  private readonly muta = uniform(0);

  /** Valore del rumore in un punto (in caselle), tra −1 e 1. */
  leggi(p: Coppia, livello: Numero): Numero {
    return texture(this.rumore, p.div(CASELLE)).level(livello).r as Numero;
  }

  /** Ottava seguente: più piccola, girata, e scivola piano sull'altra così le nuvole cambiano forma. */
  private poi(p: Coppia): Coppia {
    return vec2(p.x.mul(0.8).add(p.y.mul(0.6)), p.y.mul(0.8).sub(p.x.mul(0.6))).mul(2.08).add(this.muta) as unknown as Coppia;
  }

  private caselle(xz: Coppia): Coppia {
    return xz.div(NUBI.massa).sub(this.deriva) as unknown as Coppia;
  }

  /** Da qui in su c'è nuvola. Zone più e meno coperte, larghe una decina di chilometri. */
  private soglia(p: Coppia): Numero {
    const c = this.copertura;
    const a = this.leggi(p.mul(0.23).add(vec2(2.1, 1.3)) as unknown as Coppia, float(0) as Numero);
    return clamp(c.add(a.mul(c.mul(c.oneMinus())).mul(1.1)), 0, 1).oneMinus() as unknown as Numero;
  }

  /** Quanta luce passa verso un punto del terreno. `verso` = direzione del sole. */
  ombra(p: Terna, verso: Terna): Numero {
    const alza = float(NUBI.base * (1 + NUBI.spesse * 0.3)).sub(p.y).max(0).div(verso.y.max(0.09));
    const q = this.caselle(p.xz.add(verso.xz.mul(alza)) as unknown as Coppia).toVar() as unknown as Coppia;
    const l = float(1.5) as Numero;
    const campo = this.leggi(q, l).mul(0.55).add(this.leggi(this.poi(q), l).mul(0.275)).mul(0.72).add(0.5);
    const s = this.soglia(q);
    return smoothstep(s.sub(0.03), s.add(0.2), campo).mul(this.densita.mul(0.5).add(0.5)).mul(0.9).oneMinus() as unknown as Numero;
  }

  /**
   * Nuvole lungo uno sguardo: scrive in `tinta` la loro luce e in `passa` quanto si vede dietro.
   * `verso` = coseno dell'angolo tra sguardo e luce; `diretta` e `cielo` = luce del sole (o della luna) e di tutto il resto.
   */
  guarda(d: Terna, occhio: Terna, verso: Numero, sole: Terna, diretta: Terna, cielo: Terna, tinta: THREE.VarNode<'vec3', Terna>, passa: THREE.VarNode<'float', Numero>): void {
    const y = d.y;
    // la Terra è curva: vicino all'orizzonte la distanza resta finita
    const giu = float(NUBI.base).sub(occhio.y).max(300).toVar();
    const guscio = sqrt(y.mul(y).add(0.015)).toVar();
    const lontana = (alza: number) => giu.mul(2 * alza).div(sqrt(y.mul(y).add(0.015 * alza)).add(y));
    const pb = this.caselle(occhio.xz.add(d.xz.mul(lontana(1))) as unknown as Coppia).toVar();
    const spesse = mix(0.45, 1, smoothstep(0.02, 0.2, y)).mul(NUBI.spesse).toVar();
    const pt = pb.add(d.xz.mul(lontana(1)).mul(spesse).div(NUBI.massa)).add(vec2(0.09, 0.036)).toVar();
    // quanto è grande un puntino sulle nuvole: più è lontano, più si legge la versione sfocata
    const gira = giu.div(guscio.add(y)).toVar();
    const lungo = y.mul(gira).add(y.mul(y).oneMinus().mul(gira).mul(y.div(guscio).add(1)));
    const l = log2(max(gira, lungo).mul(0.00085 * LATO / CASELLE / NUBI.massa).add(1e-6)).toVar() as unknown as Numero;
    const piu = (n: number) => l.add(n * OTTAVA) as unknown as Numero;
    const leggi = (p: THREE.Node, n: number) => this.leggi(p as Coppia, piu(n));
    const poi = (p: THREE.Node) => this.poi(p as Coppia);

    const s = this.soglia(mix(pb, pt, 0.5) as unknown as Coppia).toVar();
    const pb2 = poi(pb).toVar();
    const pt2 = poi(pt).toVar();
    const base = leggi(pb, 0).mul(0.55).add(leggi(pb2, 1).mul(0.275)).mul(0.72).add(0.5).toVar();
    const cima = leggi(pt, 0).mul(0.55).add(leggi(pt2, 1).mul(0.275)).mul(0.72).add(0.5).toVar();
    If(max(base, cima).add(0.24).greaterThan(s), () => {
      // dove lo sguardo entra nella nuvola: lì si scolpiscono sbuffi e ciuffi
      const entra = smoothstep(s.sub(0.12), s.add(0.18), base);
      const pende = cima.sub(base).toVar();
      // il passaggio dalla base alla cima dev'essere dolce: se è brusco stira il disegno e i bordi sembrano pettinati
      const punta = pende.mul(0.3).div(abs(pende).add(0.5)).add(0.5);
      const p3 = poi(mix(pb2, pt2, mix(punta, 0.4, entra.mul(0.8)))).toVar();
      const n3 = leggi(p3, 2).toVar();
      const p4 = poi(p3).toVar();
      const n4 = leggi(p4, 3).toVar();
      const p5 = poi(p4).toVar();
      const n5 = leggi(p5, 4).toVar();
      const n6 = leggi(poi(p5), 5).toVar();
      const fine = smoothstep(0.025, 0.24, y).toVar();
      const mezzo = max(base, cima).add(n3.mul(0.12)).add(n4.mul(0.06).mul(fine));
      const ciuffi = n5.mul(0.65).add(n6.mul(0.35)).mul(0.09);
      const sbuffi = abs(n5).mul(0.66).add(abs(n6).mul(0.34)).sub(0.3).mul(0.2);
      const scolpito = n3.mul(0.12).add(n4.mul(0.06).add(mix(ciuffi, sbuffi, smoothstep(s.sub(0.01), s.add(0.15), mezzo))).mul(fine)).toVar();
      const b = clamp(base.add(scolpito.mul(mix(0.9, 0.6, clamp(base, 0, 1)))), 0, 1).toVar();
      const t = clamp(cima.add(scolpito.mul(mix(1.2, 0.8, clamp(cima, 0, 1)))), 0, 1).toVar();

      const norma = max(float(0.18), float(0.88).sub(s.mul(0.88))).toVar();
      const sigma = this.densita.mul(5.5).mul(mix(1, float(1).div(max(y, 0.28)), 0.55)).toVar();
      const vede = float(1).toVar();
      const somma = float(0).toVar();
      const inAlto = float(0).toVar();
      const torre = float(0).toVar();
      const campo = float(0).toVar();
      for (const h of [0.125, 0.375, 0.625, 0.875]) {
        const c = mix(b, t, h).toVar();
        const q = clamp(c.sub(s).div(norma), 0, 1).toVar();
        const alta = q.mul(2.25).div(q.mul(1.25).add(1)).toVar();
        const densa = q.mul(Math.min(1, h / 0.13) ** 2 * (3 - 2 * Math.min(1, h / 0.13)) * 0.75 + 0.45).mul(smoothstep(0, 0.32, alta.sub(h - 0.07))).toVar();
        const x = densa.mul(sigma).toVar();
        const resta = float(1).div(x.add(x.mul(x).mul(0.5)).add(1)).toVar();
        const w = vede.mul(resta.oneMinus()).toVar();
        inAlto.addAssign(w.mul(h));
        torre.addAssign(w.mul(alta));
        campo.addAssign(w.mul(c));
        vede.mulAssign(resta);
        somma.addAssign(densa);
      }
      const spessore = somma.mul(sigma).toVar();
      const alfa = exp(spessore.negate()).oneMinus().mul(smoothstep(0.004, 0.036, y)).toVar();
      If(alfa.greaterThan(0.001), () => {
        const inv = float(1).div(max(vede.oneMinus(), 1e-4)).toVar();
        const h = inAlto.mul(inv).toVar();
        const su = torre.mul(inv).toVar();
        // un'occhiata verso il sole: quanta nuvola c'è in mezzo
        const dista = mix(0.95, 0.5, max(sole.y, 0)).mul(h.mul(-0.5).add(1.15)).mul(0.55);
        const ps = mix(pb, pt, h).add(sole.xz.mul(dista)).toVar();
        const ombra = leggi(ps, 1).mul(0.58).add(leggi(poi(ps), 2).mul(0.32)).mul(0.72).add(0.5).toVar();
        const colonna = clamp(ombra.sub(s).div(norma), 0, 1).toVar();
        const torreSole = colonna.mul(2.25).div(colonna.mul(1.25).add(1));
        const tre = max(torreSole.sub(h.add(max(sole.y, 0).mul(0.26))), 0);
        const pendio = max(ombra.sub(campo.mul(inv)), 0);
        const sopra = max(su.sub(h), 0).toVar();
        const tau = this.densita.mul(this.densita.mul(1.3).add(0.7)).mul(tre.mul(3.8).add(pendio.mul(6)).add(sopra.mul(mix(0.8, 3, max(sole.y, 0)))).add(colonna.mul(0.8))).toVar();
        // davanti al sole i bordi si accendono, dietro resta la luce che rimbalza dentro
        const a = float(1).div(sqrt(float(1.5184).sub(verso.mul(1.44))));
        const c = float(1).div(sqrt(verso.mul(0.5).add(1.0625)));
        const fase = mix(c.mul(c).mul(c).mul(0.9375), min(a.mul(a).mul(a).mul(0.4816), 4.5), 0.6).toVar();
        const polvere = mix(exp(spessore.mul(-1.3)).mul(0.36).oneMinus(), 1, max(verso, 0));
        const luce = exp(tau.negate()).mul(fase).mul(polvere).add(float(0.48).div(tau.mul(0.32).add(1)).mul(mix(1, min(fase, 1.3), 0.28)));
        const chiaro = mix(0.42, 0.2, this.densita).toVar();
        const alCielo = exp(sopra.mul(this.densita.mul(1.65).add(0.65)).negate());
        const rimbalzo = chiaro.add(float(1.08).sub(chiaro).mul(alCielo).mul(mix(0.72, 1, h)));
        tinta.assign(cielo.mul(rimbalzo).add(diretta.mul(luce)).mul(alfa));
        passa.assign(alfa.oneMinus());
      });
    });
  }

  /** Vento in quota: le nuvole scorrono anche quando a terra c'è calma. */
  passo(vento: THREE.Vector3, dt: number): void {
    const d = this.deriva.value;
    d.x = (d.x + ((vento.x * 1.6 + 3) * dt) / NUBI.massa) % (CASELLE * 100);
    d.y = (d.y + ((vento.z * 1.6 + 1.2) * dt) / NUBI.massa) % (CASELLE * 100);
    this.muta.value = (this.muta.value + dt * 0.0011) % CASELLE;
  }
}
