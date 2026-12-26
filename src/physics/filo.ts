import { Vector3 } from 'three/webgpu';
import { CONFIG } from '../config';
import type { MondoFisico } from './mondo';
import type { PosaCorda } from './corda';
import { GRAVITA, gradino, limita, mescola, rumore1 } from './numeri';

/** Cosa sente la corda oltre ai suoi due capi. */
export interface AriaFilo {
  vento: Vector3;
  /** Soffio dei rotori, verso il basso, in m/s. */
  soffio: number;
  /** Tiro in newton. */
  tensione: number;
  tempo: number;
}

interface Piano {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  attivo: boolean;
}

/**
 * Come si vede la corda: una catena di nodi tra i due capi decisi dalla fisica.
 * Lenta: pende, si affloscia, si appoggia su terreno, tetti e carichi. Tesa: segue la retta, incurvata un filo dall'aria, e vibra come una corda vera.
 * Il passaggio tra i due modi è graduale. Non dà forze a nessuno, quindi non può disturbare il volo.
 */
export class Filo {
  readonly n: number;
  /** Posizioni dei nodi: passo precedente e attuale, tre numeri per nodo. */
  prima: Float64Array;
  adesso: Float64Array;
  /** 0 = lenta, 1 = tesa. */
  tesa = 0;
  private readonly v: Float64Array;
  private readonly piani: Piano[];
  private readonly modi = [0, 1, 2].map((i) => ({ x: 0, y: 0, vx: 0, vy: 0, n: i + 1 }));
  private tiroPrima = 0;
  /** Tiro addolcito: la forma non salta quando il carico tocca terra. */
  private tiro = 0;
  /** Velocità della corda nel suo insieme, addolcita. */
  private readonly viaggia = new Vector3();
  private passi = 0;
  private fermi = 0;

  constructor(private readonly mondo: MondoFisico, private readonly raggio: number, private readonly pesoMetro: number = CONFIG.corda.pesoMetro, n: number = CONFIG.corda.nodi) {
    this.n = n;
    this.prima = new Float64Array(n * 3);
    this.adesso = new Float64Array(n * 3);
    this.v = new Float64Array(n * 3);
    this.piani = Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, attivo: false }));
  }

  /** Mette la corda tra i due capi, ferma: dritta se è tesa, altrimenti con una pancia lunga quanto serve. */
  stendi(p: PosaCorda): void {
    const { alto: a, basso: b } = p;
    const d = a.distanceTo(b);
    const asse = b.clone().sub(a).divideScalar(Math.max(d, 1e-3));
    const giu = new Vector3(0.15, -1, 0.05).addScaledVector(asse, -new Vector3(0.15, -1, 0.05).dot(asse)).normalize();
    const curva = (pancia: number) => Array.from({ length: 129 }, (_, i) => new Vector3().lerpVectors(a, b, i / 128).addScaledVector(giu, (pancia * i * (128 - i)) / 4096));
    const lunga = (q: Vector3[]) => q.reduce((t, v, i) => t + (i ? v.distanceTo(q[i - 1]!) : 0), 0);
    let [meno, piu] = [0, p.lunghezza];
    for (let i = 0; i < 24; i++) {
      const m = (meno + piu) / 2;
      if (lunga(curva(m)) < p.lunghezza) meno = m;
      else piu = m;
    }
    const pancia = p.lunghezza - d > 0.005 * d ? meno : 0;
    // nodi alla stessa distanza uno dall'altro lungo la curva
    const punti = curva(pancia);
    const passo = lunga(punti) / (this.n - 1);
    let [k, fatto] = [1, 0];
    for (let i = 0; i < this.n; i++) {
      const voglio = Math.min(i * passo, passo * (this.n - 1) - 1e-6);
      while (k < 128 && fatto + punti[k]!.distanceTo(punti[k - 1]!) < voglio) fatto += punti[k]!.distanceTo(punti[k++ - 1]!);
      const q = punti[k - 1]!.clone().lerp(punti[k]!, limita((voglio - fatto) / Math.max(punti[k]!.distanceTo(punti[k - 1]!), 1e-9), 0, 1));
      q.y = Math.max(q.y, this.mondo.superficie(q.x, q.z) + this.raggio);
      this.adesso.set([q.x, q.y, q.z], i * 3);
    }
    this.prima.set(this.adesso);
    this.v.fill(0);
    // le superfici trovate dov'era prima non valgono più: spingerebbero i nodi a centinaia di metri
    for (const q of this.piani) q.attivo = false;
    this.viaggia.set(0, 0, 0);
    this.tiroPrima = 0;
    this.tesa = pancia > 0 ? 0 : 1;
    this.tiro = 0;
    for (const m of this.modi) m.x = m.y = m.vx = m.vy = 0;
  }

  /**
   * Un passo. `legacci` = punti del carico a cui arrivano le cinghie, con la loro lunghezza: quando la corda è lenta
   * il gancio non sta più sull'apice, cade e resta appeso alle cinghie o si posa sul tetto del carico.
   */
  passo(dt: number, prima: PosaCorda, p: PosaCorda, aria: AriaFilo, legacci: readonly { p: Vector3; lunga: number }[] | null): void {
    const { n, v, adesso: x } = this;
    this.passi++;
    this.prima.set(x);
    const d = p.perno ? p.alto.distanceTo(p.perno) + p.perno.distanceTo(p.basso) : p.alto.distanceTo(p.basso);
    const L = Math.max(p.lunghezza, 0.05);
    const lasca = 1 - d / L;
    // lo stato "tesa" segue il gioco che resta nella corda
    const vuole = gradino(lasca, 0.004, 0.0003);
    this.tesa = vuole > this.tesa ? Math.min(vuole, this.tesa + dt / 0.12) : Math.max(vuole, this.tesa - dt / 0.05);
    const tesa = this.tesa;
    const libero = legacci !== null && tesa < 0.999;

    this.cercaPiani(p);

    // --- da lenta: catena di masse con vincoli di distanza, tanti piccoli passi
    const passi = 8;
    const h = dt / passi;
    const l = Math.max(L, d) / (n - 1);
    const r = this.raggio;
    const vecchio = new Float64Array(x.length);
    const w = aria.vento;
    // peso del gancio rispetto a un nodo di corda: un capo libero cade e tira giù la corda
    const wFine = libero ? 0.03 : 0;
    const wn = (i: number) => (i === 0 ? 0 : i === n - 1 ? wFine : 1);
    for (let s = 1; s <= passi; s++) {
      const t = s / passi;
      vecchio.set(x);
      for (let i = 1; i < n; i++) {
        if (i === n - 1 && !libero) break;
        const k = i * 3;
        // resistenza dell'aria: le raffiche e il soffio la fanno sventolare, ogni tratto a modo suo
        const f = aria.tempo * 2.3 + i * 0.35;
        const agita = 0.25 + 0.05 * Math.hypot(w.x, w.z) + 0.12 * aria.soffio;
        const ax = w.x + agita * 3 * rumore1(f, 611) - v[k]!;
        const ay = -aria.soffio + agita * rumore1(f, 612) - v[k + 1]!;
        const az = w.z + agita * 3 * rumore1(f, 613) - v[k + 2]!;
        // l'aria può al massimo portare il nodo alla sua velocità, mai oltre
        const c = Math.min((i === n - 1 ? 0.01 : 0.026) * Math.hypot(ax, ay, az), 1 / h);
        v[k]! += ax * c * h;
        v[k + 1]! += (ay * c - GRAVITA) * h;
        v[k + 2]! += az * c * h;
        x[k]! += v[k]! * h;
        x[k + 1]! += v[k + 1]! * h;
        x[k + 2]! += v[k + 2]! * h;
      }
      this.capo(0, prima.alto, p.alto, t);
      if (!libero) this.capo(n - 1, prima.basso, p.basso, t);
      // la catena si risolve due volte, dai due capi verso il centro e ritorno: così nessun verso è privilegiato
      for (let giro = 0; giro < 2; giro++) {
        for (let j = 0; j < n - 1; j++) this.lega(giro ? n - 2 - j : j, giro ? n - 1 - j : j + 1, l, wn);
        // una corda spessa non fa spigoli: due nodi distanti due posti non si avvicinano troppo
        for (let j = 0; j < n - 2; j++) this.allarga(j, j + 2, l * 1.6, wn);
      }
      if (libero) for (const g of legacci) this.trattieni(n - 1, g.p, g.lunga);
      for (let i = 1; i < n; i++) {
        if (i === n - 1 && !libero) break;
        const k = i * 3;
        const q = this.piani[i]!;
        let tocca = false;
        if (q.attivo) {
          const fuori = (x[k]! - q.x) * q.nx + (x[k + 1]! - q.y) * q.ny + (x[k + 2]! - q.z) * q.nz - (i === n - 1 ? 0.13 : r);
          if (fuori < 0) {
            x[k]! -= q.nx * fuori;
            x[k + 1]! -= q.ny * fuori;
            x[k + 2]! -= q.nz * fuori;
            tocca = true;
          }
        }
        v[k] = (x[k]! - vecchio[k]!) / h;
        v[k + 1] = (x[k + 1]! - vecchio[k + 1]!) / h;
        v[k + 2] = (x[k + 2]! - vecchio[k + 2]!) / h;
        const e = tocca ? 1 - h * 45 : 1 - h * 0.35;
        v[k]! *= e;
        v[k + 1]! *= e;
        v[k + 2]! *= e;
      }
      // attrito interno: tratti vicini si trascinano, le onde corte si spengono
      for (let i = 1; i < n - 1; i++) {
        for (let a = 0; a < 3; a++) {
          const k = i * 3 + a;
          v[k]! += ((v[k - 3]! + v[k + 3]!) / 2 - v[k]!) * Math.min(0.5, h * 14);
        }
      }
    }
    // la corda viaggia con i suoi due capi: l'aria che sente è quella del volo, non solo il vento
    this.viaggia.lerp(p.alto.clone().add(p.basso).sub(prima.alto).sub(prima.basso).divideScalar(2 * dt).clampLength(0, 110), Math.min(1, dt / 0.25));
    if (tesa > 0) this.tendi(dt, p, aria, d);
    this.assesta(dt);
  }

  /** Tesa: retta tra i due capi, freccia data dall'aria, e le prime tre vibrazioni proprie. */
  private tendi(dt: number, p: PosaCorda, aria: AriaFilo, d: number): void {
    const { n, v, adesso: x, tesa } = this;
    const c = CONFIG.corda;
    const asse = p.basso.clone().sub(p.alto).divideScalar(Math.max(d, 1e-3));
    const lato = new Vector3(1, 0, 0).addScaledVector(asse, -asse.x).normalize();
    const altro = asse.clone().cross(lato);
    this.tiro += (aria.tensione - this.tiro) * Math.min(1, dt / 0.15);
    const tiro = Math.max(this.tiro, 150);
    const soffia = aria.vento.clone().setY(-aria.soffio * 0.5).sub(this.viaggia);
    const forte = soffia.length();
    soffia.addScaledVector(asse, -soffia.dot(asse));
    // freccia: peso del tratto e spinta dell'aria contro il tiro
    const carica = soffia.multiplyScalar(0.6 * 1.2 * 0.04 * soffia.length());
    const pesa = new Vector3(0, -this.pesoMetro * GRAVITA, 0);
    carica.add(pesa.addScaledVector(asse, -pesa.dot(asse)));
    // un gancio leggero in velocità la lascia sventolare, un carico pesante no
    const sventola = Math.min(1.5, (carica.length() * d) / tiro) * c.sventola;
    const freccia = carica.multiplyScalar((d * d) / (8 * tiro)).clampLength(0, d * 0.07);
    // vibrazioni: frequenza vera, limitata a ciò che si può vedere
    const onda = Math.sqrt(tiro / this.pesoMetro);
    const strappo = limita(Math.abs(aria.tensione - this.tiroPrima) / dt / 40_000, 0, 9);
    this.tiroPrima = aria.tensione;
    for (const m of this.modi) {
      const w = Math.min((m.n * Math.PI * onda) / Math.max(d, 0.5), 26 + 14 * m.n);
      const eccita = (c.vibra * (0.35 + forte * 0.055 + aria.soffio * 0.05 + strappo * 0.35 + sventola) * w * w * 0.009 * Math.min(1, d / 6)) / m.n;
      const f = aria.tempo * (5 + 3 * m.n);
      for (const [q, vq, seme] of [['x', 'vx', 620], ['y', 'vy', 630]] as const) {
        const a = eccita * rumore1(f, seme + m.n) - 2 * 0.045 * w * m[vq] - w * w * m[q];
        m[vq] += a * dt;
        m[q] += m[vq] * dt;
      }
    }
    const meta = new Vector3();
    // lo scarto dalla retta si riassorbe in un decimo di secondo: abbastanza svelto da sembrare uno strappo, senza salti
    const presa = 0.3 * tesa * tesa;
    // piegata su uno spigolo sono due rette: il nodo più vicino sta proprio lì, e ogni tratto vibra per conto suo
    const { perno } = p;
    const nodo = perno ? limita(Math.round((p.alto.distanceTo(perno) / Math.max(d, 1e-3)) * (n - 1)), 1, n - 2) : n - 1;
    for (let i = 1; i < n - 1; i++) {
      const prima = i <= nodo;
      const t = prima ? i / nodo : (i - nodo) / (n - 1 - nodo);
      meta.lerpVectors(prima ? p.alto : perno!, prima && perno ? perno : p.basso, t).addScaledVector(freccia, 4 * t * (1 - t) * (perno ? 0.3 : 1));
      for (const m of this.modi) {
        const s = Math.sin(m.n * Math.PI * t);
        meta.addScaledVector(lato, m.x * s).addScaledVector(altro, m.y * s);
      }
      const k = i * 3;
      const q = [meta.x, meta.y, meta.z] as const;
      for (let a = 0; a < 3; a++) {
        const nuovo = mescola(x[k + a]!, q[a]!, presa);
        x[k + a] = nuovo;
        v[k + a] = mescola(v[k + a]!, (nuovo - this.prima[k + a]!) / dt, tesa);
      }
    }
    if (tesa > 0.5) {
      const k = (n - 1) * 3;
      const q = [p.basso.x, p.basso.y, p.basso.z] as const;
      for (let a = 0; a < 3; a++) {
        const nuovo = tesa === 1 ? q[a]! : mescola(x[k + a]!, q[a]!, presa * 1.5);
        v[k + a] = (nuovo - this.prima[k + a]!) / dt;
        x[k + a] = nuovo;
      }
    }
  }

  /** Quando ogni nodo è quasi fermo, si ferma davvero: a terra la corda non deve formicolare. */
  private assesta(dt: number): void {
    const { v, n } = this;
    let massima = 0;
    for (let i = 3; i < (n - 1) * 3; i++) massima = Math.max(massima, Math.abs(v[i]!));
    this.fermi = this.tesa === 0 && massima < 0.05 ? this.fermi + dt : 0;
    if (this.fermi > 0.4) for (let i = 0; i < v.length; i++) v[i]! *= 0.6;
  }

  private capo(i: number, a: Vector3, b: Vector3, t: number): void {
    const k = i * 3;
    this.adesso[k] = mescola(a.x, b.x, t);
    this.adesso[k + 1] = mescola(a.y, b.y, t);
    this.adesso[k + 2] = mescola(a.z, b.z, t);
  }

  private lega(i: number, j: number, l: number, peso: (i: number) => number): void {
    const x = this.adesso;
    const [a, b] = [i * 3 < j * 3 ? i : j, i < j ? j : i];
    const [ka, kb] = [a * 3, b * 3];
    const dx = x[kb]! - x[ka]!;
    const dy = x[kb + 1]! - x[ka + 1]!;
    const dz = x[kb + 2]! - x[ka + 2]!;
    const d = Math.hypot(dx, dy, dz);
    const [pa, pb] = [peso(a), peso(b)];
    if (d < 1e-6 || pa + pb === 0) return;
    // la corda non spinge: un tratto più corto del suo posto si corregge appena, quel che basta a non ammucchiarsi
    const e = ((d - l) / d / (pa + pb)) * (d > l ? 1 : 0.15);
    x[ka]! += dx * e * pa;
    x[ka + 1]! += dy * e * pa;
    x[ka + 2]! += dz * e * pa;
    x[kb]! -= dx * e * pb;
    x[kb + 1]! -= dy * e * pb;
    x[kb + 2]! -= dz * e * pb;
  }

  private allarga(a: number, b: number, minimo: number, peso: (i: number) => number): void {
    const x = this.adesso;
    const [ka, kb] = [a * 3, b * 3];
    const dx = x[kb]! - x[ka]!;
    const dy = x[kb + 1]! - x[ka + 1]!;
    const dz = x[kb + 2]! - x[ka + 2]!;
    const d = Math.hypot(dx, dy, dz);
    const [pa, pb] = [peso(a), peso(b)];
    if (d >= minimo || d < 1e-6 || pa + pb === 0) return;
    const e = ((d - minimo) / d / (pa + pb)) * 0.25;
    x[ka]! += dx * e * pa;
    x[ka + 1]! += dy * e * pa;
    x[ka + 2]! += dz * e * pa;
    x[kb]! -= dx * e * pb;
    x[kb + 1]! -= dy * e * pb;
    x[kb + 2]! -= dz * e * pb;
  }

  private trattieni(i: number, p: Vector3, lunga: number): void {
    const x = this.adesso;
    const k = i * 3;
    const dx = x[k]! - p.x;
    const dy = x[k + 1]! - p.y;
    const dz = x[k + 2]! - p.z;
    const d = Math.hypot(dx, dy, dz);
    if (d <= lunga) return;
    const e = lunga / d;
    x[k] = p.x + dx * e;
    x[k + 1] = p.y + dy * e;
    x[k + 2] = p.z + dz * e;
  }

  /** Superficie più vicina a ogni nodo: terreno sempre, oggetti ed elicotteri a turno, otto nodi per passo. */
  private cercaPiani(p: PosaCorda): void {
    const { adesso: x, piani, n } = this;
    if (this.tesa > 0.98) {
      for (const q of piani) q.attivo = false;
      return;
    }
    const { rapier, rilievo } = this.mondo;
    for (let i = 1; i < n; i++) {
      if ((i + this.passi) % 4 !== 0) continue;
      const k = i * 3;
      const q = piani[i]!;
      const [px, py, pz] = [x[k]!, x[k + 1]!, x[k + 2]!];
      const suolo = rilievo.altezza(px, pz);
      let meglio = py - suolo;
      q.attivo = meglio < 1.5;
      if (q.attivo) {
        const [nx, ny, nz] = rilievo.normale(px, pz, 0.5);
        Object.assign(q, { x: px, y: suolo, z: pz, nx, ny, nz });
        meglio *= ny;
      }
      // i primi nodi escono dalla pancia dell'elicottero
      if (i < 2 && p.lunghezza < 3) continue;
      const t = rapier.projectPoint({ x: px, y: py, z: pz }, false, undefined, OGGETTI_FILO);
      if (!t) continue;
      const [dx, dy, dz] = [px - t.point.x, py - t.point.y, pz - t.point.z];
      const d = Math.hypot(dx, dy, dz);
      if (d > 1.2 || (!t.isInside && d > meglio)) continue;
      const segno = t.isInside ? -1 : 1;
      if (d < 1e-4) {
        Object.assign(q, { x: t.point.x, y: t.point.y, z: t.point.z, nx: 0, ny: 1, nz: 0, attivo: true });
        continue;
      }
      Object.assign(q, { x: t.point.x, y: t.point.y, z: t.point.z, nx: (segno * dx) / d, ny: (segno * dy) / d, nz: (segno * dz) / d, attivo: true });
    }
  }
}

/** Edifici, elicotteri, oggetti posati e appesi; non il terreno, che ha la sua formula. */
const OGGETTI_FILO = 0xffff_000e;
