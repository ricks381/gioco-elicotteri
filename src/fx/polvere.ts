import { Vector2, Vector3 } from 'three/webgpu';
import { CONFIG } from '../config';
import { gradino, insegui, limita } from '../physics/numeri';
import type { VentoRotore } from '../physics/ventoRotore';
import { FONDI, type LeggiSuolo } from './superfici';

/** La nuvola è divisa in celle: quante e quanto grandi (metri). La stessa griglia la legge la scheda video. */
export const GRIGLIA = { nx: 32, ny: 12, nz: 32, largo: 5.5, alto: 3.4, sotto: 2 } as const;
const { nx, ny, nz, largo, alto, sotto } = GRIGLIA;
const CELLE = nx * ny * nz;
/** Impronta a terra: punti per lato e metri per punto. Resta ferma sul terreno e si ripete, così i segni non si spostano con l'elicottero. */
export const IMPRONTA = { lato: 64, passo: 2.5 } as const;

/** Numeri per ogni nuvoletta, in fila nello stesso vettore. */
const CAMPI = 19;
const [X, Y, Z, VX, VY, VZ, R, ETA, VITA, MASSA, GIRO, GIRA, TESSERA, VELO, TR, TG, TB, ALTA, UMIDA] = Array.from({ length: CAMPI }, (_, i) => i) as [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
export const CAMPO = { X, Y, Z, VX, VY, VZ, R, ETA, VITA, MASSA, GIRO, GIRA, TESSERA, VELO, TR, TG, TB, ALTA, UMIDA, quanti: CAMPI } as const;

/** Quanto si vede una nuvoletta nel corso della sua vita: appare piano, svanisce piano. */
export const presenza = (eta: number, vita: number): number => gradino(eta, 0, Math.min(0.7, vita * 0.25)) * (1 - gradino(eta, vita * 0.45, vita));

/**
 * La polvere che il rotore alza, calcolata senza grafica: nuvolette portate dal `VentoRotore`, più una griglia grossolana
 * che dice quanto è fitta e quanta luce del sole arriva in ogni punto.
 */
export class Polvere {
  /** Nuvolette vive: `quante` righe da `CAMPO.quanti` numeri. */
  readonly dati: Float32Array;
  quante = 0;
  /** Fittezza (1/m), luce del sole che arriva (0-1), luce del cielo che arriva (0-1) per ogni cella. */
  readonly fitta = new Float32Array(CELLE);
  readonly sole = new Float32Array(CELLE).fill(1);
  readonly cielo = new Float32Array(CELLE).fill(1);
  /** Angolo della griglia con le coordinate più piccole. */
  readonly origine = new Vector3();
  /** Colore medio di ciò che è sospeso. */
  readonly tinta = new Vector3(0.6, 0.5, 0.4);
  /** Due numeri per punto a terra: luce che la nuvola lascia passare, terreno soffiato via (0-1). */
  readonly impronta = new Float32Array(IMPRONTA.lato ** 2 * 2).fill(0);
  /** Quanta parte è acqua polverizzata, da 0 a 1: solo lei fa l'arcobaleno. */
  umida = 0;
  /** Quanta polvere c'è in tutto: a zero non si disegna nulla. */
  totale = 0;
  /** Griglia e impronta sono state rifatte e vanno ricaricate sulla scheda video. */
  cambiata = true;
  /** C'è ancora qualche segno a terra. */
  segnata = false;
  /** Quanta ne passa attorno all'elicottero: sporca la vernice. */
  addosso = 0;
  /** Da 0 a 1: meno nuvole sui dispositivi in affanno. */
  abbondanza = 1;

  private readonly massime = CONFIG.polvere.nuvole + CONFIG.polvere.veli;
  private readonly fame = { nuvole: 0, veli: 0 };
  private numero = 1;
  private readonly centroImpronta = new Vector2(1e9, 1e9);
  private readonly posto: Int32Array;

  constructor(private readonly leggi: LeggiSuolo) {
    this.dati = new Float32Array(this.massime * CAMPI);
    this.posto = new Int32Array(IMPRONTA.lato ** 2 * 2).fill(0x7fffffff);
    for (let i = 0; i < this.impronta.length; i += 2) this.impronta[i] = 1;
  }

  /** Numeri a caso sempre uguali tra una prova e l'altra. */
  private caso(): number {
    this.numero = (Math.imul(this.numero ^ (this.numero >>> 15), 0x2c1b3c6d) + 0x9e3779b9) | 0;
    const h = Math.imul(this.numero ^ (this.numero >>> 13), 0x297a2d39);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  svuota(): void {
    this.quante = 0;
    this.totale = 0;
    this.addosso = 0;
    this.fame.nuvole = this.fame.veli = 0;
    this.fitta.fill(0);
    this.sole.fill(1);
    this.cielo.fill(1);
    this.posto.fill(0x7fffffff);
    this.centroImpronta.set(1e9, 1e9);
    for (let i = 0; i < this.impronta.length; i += 2) (this.impronta[i] = 1), (this.impronta[i + 1] = 0);
  }

  /** Un passo di tempo. `verso` = direzione del sole (o della luna); `vento` = aria dell'atmosfera qui attorno; `dove` = l'elicottero. */
  passo(dt: number, scia: VentoRotore, vento: Vector3, verso: Vector3, dove: Vector3): void {
    this.nascono(dt, scia);
    this.muove(dt, scia, vento);
    this.raccoglie(scia);
    this.illumina(verso);
    this.segna(dt, scia);
    this.cambiata = true;
    this.addosso = insegui(this.addosso, this.fittezza(dove.x, dove.y, dove.z), 0.4, dt);
  }

  private nascono(dt: number, scia: VentoRotore): void {
    const c = CONFIG.polvere;
    if (scia.forza < 3) return;
    const media = (c.vita[0]! + c.vita[1]!) / 2;
    this.fame.nuvole += (dt * c.nuvole * this.abbondanza) / media;
    this.fame.veli += (dt * c.veli * this.abbondanza) / ((c.vitaVeli[0]! + c.vitaVeli[1]!) / 2);
    for (; this.fame.nuvole >= 1; this.fame.nuvole--) this.nasce(scia, false);
    for (; this.fame.veli >= 1; this.fame.veli--) this.nasce(scia, true);
  }

  private readonly soffio = new Vector2();

  private nasce(scia: VentoRotore, velo: boolean): void {
    const c = CONFIG.polvere;
    if (this.quante >= this.massime) return;
    // attorno alla scia: nasce dove il vento a terra è più forte
    const angolo = this.caso() * 6.28318;
    const lontano = (velo ? 0.5 + 1.5 * this.caso() : 0.55 + 1.15 * this.caso()) * scia.raggio;
    const lungo = this.caso();
    const x = scia.da.x + (scia.a.x - scia.da.x) * lungo + Math.sin(angolo) * lontano;
    const z = scia.da.y + (scia.a.y - scia.da.y) * lungo - Math.cos(angolo) * lontano;
    const v = scia.raso(x, z, this.soffio);
    const quota = this.leggi.quota(x, z);
    const che = this.leggi.che(x, z);
    const f = FONDI[che];
    const forte = gradino(v.length() + Math.hypot(scia.vento.x, scia.vento.z) * 0.4, f.soglia, f.soglia + 15);
    const quanta = f.quanta * forte;
    // dove c'è poca polvere le nuvole sono sia più rare sia più leggere
    if (quanta < 0.004 || this.caso() > Math.sqrt(quanta)) return;
    const vita = velo ? c.vitaVeli : c.vita;
    const k = this.quante++ * CAMPI;
    const d = this.dati;
    const r = (velo ? 0.75 : c.nasce) * (0.7 + 0.6 * this.caso()) * (0.5 + 0.5 * f.alta);
    d[k + X] = x;
    d[k + Y] = quota + r * (velo ? 0.35 : 0.5);
    d[k + Z] = z;
    d[k + VX] = v.x * 0.7;
    d[k + VY] = 0.4;
    d[k + VZ] = v.y * 0.7;
    d[k + R] = r;
    d[k + ETA] = 0;
    d[k + VITA] = (vita[0]! + (vita[1]! - vita[0]!) * this.caso()) * (velo ? 1 : 0.45 + 0.55 * f.alta);
    d[k + MASSA] = Math.sqrt(quanta) * (velo ? 0.35 : 1) * (0.7 + 0.6 * this.caso());
    d[k + GIRO] = this.caso() * 6.28318;
    d[k + GIRA] = (this.caso() - 0.5) * 0.9;
    d[k + TESSERA] = Math.floor(this.caso() * 16);
    d[k + VELO] = velo ? 1 : 0;
    const chiaro = 0.93 + 0.14 * this.caso();
    d[k + TR] = f.tinta[0] * chiaro;
    d[k + TG] = f.tinta[1] * chiaro;
    d[k + TB] = f.tinta[2] * chiaro;
    d[k + ALTA] = f.alta;
    d[k + UMIDA] = che === 'acqua' ? 1 : 0;
  }

  /** Uno sbuffo di fumo in un punto qualsiasi: poi si muove con l'aria come tutto il resto. */
  sbuffo(p: Vector3, v: Vector3, raggio: number, quanto: number, vita: number): void {
    if (this.quante >= this.massime) return;
    const grigio = 0.3 + 0.1 * this.caso();
    // posizione, velocità, raggio, età, vita, massa, giro, quanto gira, disegno, velo, colore, quanto sale, acqua (sotto zero = fumo)
    this.dati.set(
      [p.x, p.y, p.z, v.x, v.y, v.z, raggio * (0.8 + 0.4 * this.caso()), 0, vita * (0.7 + 0.6 * this.caso()), quanto, this.caso() * 6.28318, this.caso() - 0.5, Math.floor(this.caso() * 16), 0, grigio, grigio, grigio * 1.04, 0.8, -1],
      this.quante++ * CAMPI,
    );
  }

  private readonly aria = new Vector3();
  private readonly qui = new Vector3();
  private tempo = 0;

  private muove(dt: number, scia: VentoRotore, vento: Vector3): void {
    const c = CONFIG.polvere;
    const d = this.dati;
    this.tempo += dt;
    const t = this.tempo;
    for (let i = 0; i < this.quante; i++) {
      const k = i * CAMPI;
      d[k + ETA]! += dt;
      if (d[k + ETA]! >= d[k + VITA]!) {
        // il posto libero lo prende l'ultima
        this.quante--;
        d.copyWithin(k, this.quante * CAMPI, (this.quante + 1) * CAMPI);
        i--;
        continue;
      }
      const velo = d[k + VELO] === 1;
      const [x, y, z] = [d[k + X]!, d[k + Y]!, d[k + Z]!];
      const quota = this.leggi.quota(x, z);
      const su = Math.max(0, y - quota);
      // la scia conosce un solo livello: sulle dune conta l'altezza dal terreno lì sotto
      scia.aria(this.qui.set(x, scia.suolo + su, z), this.aria);
      const basso = velo ? 0.75 : gradino(su, 0, 12) * 0.4 + 0.6;
      const [ax, ay, az] = [this.aria.x + vento.x * basso, velo ? 0 : this.aria.y * d[k + ALTA]! + vento.y, this.aria.z + vento.z * basso];
      const forte = Math.hypot(ax, ay, az);
      // vortici: tre onde sfasate bastano, tanto le nuvole sono grandi
      const agita = (0.5 + forte * c.turbina) * (velo ? 0.35 : 1);
      const seme = d[k + GIRO]!;
      const tx = Math.sin(t * 1.3 + y * 0.31 + z * 0.23 + seme) + 0.6 * Math.sin(t * 2.9 + z * 0.52 - y * 0.4);
      const ty = Math.sin(t * 1.1 + x * 0.27 + z * 0.19 + seme * 2) + 0.6 * Math.sin(t * 2.3 + x * 0.47 + z * 0.33);
      const tz = Math.sin(t * 1.5 + x * 0.25 - y * 0.29 + seme * 3) + 0.6 * Math.sin(t * 2.6 - x * 0.41 + y * 0.37);
      const segue = 1 - Math.exp(-dt / (velo ? 0.12 : 0.3));
      const sale = velo ? 0 : c.sale * d[k + ALTA]!;
      d[k + VX]! += (ax + tx * agita - d[k + VX]!) * segue;
      d[k + VY]! += (ay + ty * agita * 0.7 + sale - d[k + VY]!) * segue;
      d[k + VZ]! += (az + tz * agita - d[k + VZ]!) * segue;
      d[k + X]! += d[k + VX]! * dt;
      d[k + Y]! += d[k + VY]! * dt;
      d[k + Z]! += d[k + VZ]! * dt;
      // si allarga in fretta dove l'aria è mossa, poi sempre più piano
      const r = d[k + R]!;
      d[k + R] = r + dt * (velo ? 0.5 : (c.cresce * (0.6 + 0.6 * d[k + ALTA]!) * (1 + Math.min(1.2, forte * 0.05))) / (1 + r * 0.09));
      d[k + GIRO]! += d[k + GIRA]! * dt * (0.4 + Math.min(1.4, forte * 0.08));
      const minima = this.leggi.quota(d[k + X]!, d[k + Z]!) + d[k + R]! * (velo ? 0.3 : 0.42);
      if (d[k + Y]! < minima) {
        d[k + Y] = minima;
        if (d[k + VY]! < 0) d[k + VY]! *= 0.2;
      }
    }
  }

  private readonly pesi = [new Float32Array(16), new Float32Array(16), new Float32Array(16)] as const;

  /** Versa la massa di ogni nuvoletta nelle celle vicine: diventa la foschia continua. */
  private raccoglie(scia: VentoRotore): void {
    const d = this.dati;
    this.fitta.fill(0);
    this.totale = 0;
    if (!this.quante) return;
    // la griglia segue il centro della polvere, a scatti di una cella
    let [mx, mz, my, m] = [0, 0, 0, 0];
    for (let k = 0; k < this.quante * CAMPI; k += CAMPI) {
      const p = d[k + MASSA]! * presenza(d[k + ETA]!, d[k + VITA]!) + 1e-6;
      mx += d[k + X]! * p;
      mz += d[k + Z]! * p;
      my += p;
      m += p;
    }
    this.totale = m;
    const cx = mx / my;
    const cz = mz / my;
    this.origine.set((Math.round(cx / largo) - nx / 2) * largo, Math.min(scia.suolo, this.leggi.quota(cx, cz)) - sotto, (Math.round(cz / largo) - nz / 2) * largo);
    const o = this.origine;
    const { foschia } = CONFIG.polvere;
    const tinta = [0, 0, 0];
    let umida = 0;
    let polvere = 0;
    const [px, py, pz] = this.pesi;
    for (let k = 0; k < this.quante * CAMPI; k += CAMPI) {
      const p = d[k + MASSA]! * presenza(d[k + ETA]!, d[k + VITA]!);
      // il fumo degli scarichi è solo sbuffi: non diventa foschia
      if (p < 1e-4 || d[k + UMIDA]! < 0) continue;
      polvere += p;
      for (let i = 0; i < 3; i++) tinta[i]! += d[k + TR + i]! * p;
      umida += d[k + UMIDA]! * p;
      const r = d[k + R]!;
      const fuzzi = [Math.max(r * 0.75, largo * 0.55), Math.max(r * 0.75, alto * 0.55)] as const;
      const centro = [(d[k + X]! - o.x) / largo - 0.5, (d[k + Y]! - o.y) / alto - 0.5, (d[k + Z]! - o.z) / largo - 0.5] as const;
      const mezzo = [Math.min(4, Math.ceil((fuzzi[0] * 2) / largo)), Math.min(5, Math.ceil((fuzzi[1] * 2) / alto)), 0] as const;
      const da = [Math.round(centro[0]) - mezzo[0], Math.round(centro[1]) - mezzo[1], Math.round(centro[2]) - mezzo[0]] as const;
      const [n0, n1] = [mezzo[0] * 2 + 1, mezzo[1] * 2 + 1];
      let [sx, sy, sz] = [0, 0, 0];
      for (let i = 0; i < n0; i++) {
        sx += px[i] = Math.exp(-0.5 * (((da[0] + i - centro[0]) * largo) / fuzzi[0]) ** 2);
        sz += pz[i] = Math.exp(-0.5 * (((da[2] + i - centro[2]) * largo) / fuzzi[0]) ** 2);
      }
      for (let i = 0; i < n1; i++) sy += py[i] = Math.exp(-0.5 * (((da[1] + i - centro[1]) * alto) / fuzzi[1]) ** 2);
      // massa in "metri quadri che coprono": divisa per il volume di una cella diventa fittezza
      const tutto = (p * foschia) / (sx * sy * sz * largo * largo * alto);
      for (let j = 0; j < n1; j++) {
        // ciò che finirebbe sotto terra resta nel primo strato
        const jj = Math.max(0, da[1] + j);
        if (jj >= ny) continue;
        for (let q = 0; q < n0; q++) {
          const qq = da[2] + q;
          if (qq < 0 || qq >= nz) continue;
          const riga = (qq * ny + jj) * nx;
          const w = tutto * py[j]! * pz[q]!;
          for (let i = 0; i < n0; i++) {
            const ii = da[0] + i;
            if (ii >= 0 && ii < nx) this.fitta[riga + ii]! += w * px[i]!;
          }
        }
      }
    }
    if (!polvere) return;
    this.sfuma();
    const s = 1 / polvere;
    this.umida = umida * s;
    this.tinta.lerp(new Vector3(tinta[0]! * s, tinta[1]! * s, tinta[2]! * s), 0.2);
  }

  /** Ai bordi della griglia la foschia va a zero: finendo di colpo si vedrebbe una parete. */
  private sfuma(): void {
    const orlo = (i: number, n: number) => Math.min(1, Math.min(i, n - 1 - i) / 4);
    for (let k = 0, q = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++, q++) this.fitta[q]! *= orlo(i, nx) * orlo(k, nz) * Math.min(1, (ny - 1 - j) / 3);
  }

  /** Quanta luce arriva in ogni cella: dal sole camminando verso di lui, dal cielo guardando in su. */
  private illumina(verso: Vector3): void {
    if (this.totale < 1e-3) return;
    const passi = [0.9, 1.9, 3.2, 5, 7.6, 11];
    const salti = passi.map((p, i) => {
      const l = p * 3.4;
      const lungo = (p - (passi[i - 1] ?? 0)) * 3.4;
      return { i: Math.round((verso.x * l) / largo), j: Math.round((verso.y * l) / alto), k: Math.round((verso.z * l) / largo), lungo };
    });
    // neve e spruzzi rimbalzano quasi tutta la luce: restano chiari anche dentro
    const forte = CONFIG.polvere.ombra * (1 - 0.65 * this.chiara);
    const f = this.fitta;
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
      let sopra = 0;
      for (let j = ny - 1; j >= 0; j--) {
        const qui = (k * ny + j) * nx + i;
        sopra += f[qui]! * alto;
        this.cielo[qui] = 0.22 + 0.78 * Math.exp(-0.42 * (sopra - f[qui]! * alto * 0.5));
        let t = f[qui]! * 1.5;
        for (const s of salti) {
          const [a, b, c] = [i + s.i, j + s.j, k + s.k];
          if (a < 0 || a >= nx || b < 0 || b >= ny || c < 0 || c >= nz) break;
          t += f[(c * ny + b) * nx + a]! * s.lungo;
        }
        // una parte della luce rimbalza dentro la nuvola e arriva più in fondo
        this.sole[qui] = 0.78 * Math.exp(-forte * t) + 0.22 * Math.exp(-forte * 0.25 * t);
      }
    }
  }

  /** Ombra della nuvola sul terreno e segni che il soffio lascia per un po'. */
  private segna(dt: number, scia: VentoRotore): void {
    const { lato, passo } = IMPRONTA;
    const c = CONFIG.polvere;
    const centro = this.totale > 0.05 && scia.forza < 1 ? new Vector2(this.origine.x + (nx * largo) / 2, this.origine.z + (nz * largo) / 2) : new Vector2((scia.da.x + scia.a.x) / 2, (scia.da.y + scia.a.y) / 2);
    const [cx, cz] = [Math.floor(centro.x / passo), Math.floor(centro.y / passo)];
    const cala = dt / c.segni;
    this.segnata = false;
    for (let b = -lato / 2; b < lato / 2; b++) for (let a = -lato / 2; a < lato / 2; a++) {
      const [gx, gz] = [cx + a, cz + b];
      const k = ((gz & (lato - 1)) * lato + (gx & (lato - 1))) * 2;
      // un punto nuovo che entra nell'impronta comincia pulito
      if (this.posto[k] !== gx || this.posto[k + 1] !== gz) {
        this.posto[k] = gx;
        this.posto[k + 1] = gz;
        this.impronta[k] = 1;
        this.impronta[k + 1] = 0;
      }
      const [x, z] = [(gx + 0.5) * passo, (gz + 0.5) * passo];
      this.impronta[k]! += ((this.totale > 0.02 ? this.luceIn(x, z) : 1) - this.impronta[k]!) * Math.min(1, dt * 8);
      let segno = this.impronta[k + 1]! - cala;
      if (scia.forza > 4 && Math.abs(a) < 18 && Math.abs(b) < 18) {
        const v = scia.soffia(x, z);
        if (v > 7) segno += dt * 0.55 * gradino(v, 7, 20);
      }
      this.impronta[k + 1] = limita(segno, 0, 1);
      if (segno > 0.004) this.segnata = true;
    }
  }

  /** Luce del sole che resta a terra sotto la nuvola. */
  private luceIn(x: number, z: number): number {
    const o = this.origine;
    const [u, v] = [(x - o.x) / largo - 0.5, (z - o.z) / largo - 0.5];
    const [i, k] = [Math.floor(u), Math.floor(v)];
    if (i < 0 || i >= nx - 1 || k < 0 || k >= nz - 1) return 1;
    const [a, b] = [u - i, v - k];
    const l = (di: number, dk: number) => this.sole[(k + dk) * ny * nx + i + di]!;
    return (l(0, 0) * (1 - a) + l(1, 0) * a) * (1 - b) + (l(0, 1) * (1 - a) + l(1, 1) * a) * b;
  }

  /** Da 0 a 1: sabbia o neve. */
  get chiara(): number {
    return gradino((this.tinta.x + this.tinta.y + this.tinta.z) / 3, 0.55, 0.88);
  }

  /** Quanto è fitta la polvere in un punto, in 1/m. */
  fittezza(x: number, y: number, z: number): number {
    const o = this.origine;
    const [i, j, k] = [Math.floor((x - o.x) / largo), Math.floor((y - o.y) / alto), Math.floor((z - o.z) / largo)];
    if (i < 0 || i >= nx || j < 0 || j >= ny || k < 0 || k >= nz) return 0;
    return this.fitta[(k * ny + j) * nx + i]!;
  }
}
