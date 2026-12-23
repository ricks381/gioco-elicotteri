import * as THREE from 'three/webgpu';
import { float, texture, uniform, uv, vec4 } from 'three/tsl';
import { CONFIG } from '../config';
import { limita, mescola } from '../physics/numeri';
import type { IdElicottero } from './dati';

/** Ciò che gli strumenti mostrano. Angoli in radianti, velocità in km/h, quote in metri. */
export interface Lettura {
  velocita: number;
  quota: number;
  altezza: number;
  verticale: number;
  prua: number;
  beccheggio: number;
  rollio: number;
  /** 1 = regime. */
  giri: number;
  /** Potenza erogata: 1 = massima. */
  coppia: number;
  carburante: number;
  pieno: number;
  gancio: number;
  acceso: boolean;
  avaria: boolean;
  portellone: boolean;
  porta: boolean;
  luci: boolean;
  faro: boolean;
  ripiegato: boolean;
  hovering: boolean;
  tempo: number;
}

const LATO = 1024;
/** Di quanto gli strumenti sporgono dal cruscotto, in metri. */
const SPORGE = 0.005;

interface Quadro {
  /** Riquadro nell'immagine: x, y, larghezza, altezza. */
  r: [number, number, number, number];
  tondo: boolean;
}

const QUADRI = {
  orizzonte: { r: [0, 0, 300, 340], tondo: false },
  bussola: { r: [300, 0, 300, 320], tondo: false },
  velocita: { r: [600, 0, 212, 212], tondo: true },
  quota: { r: [812, 0, 212, 212], tondo: true },
  altezza: { r: [600, 212, 212, 212], tondo: true },
  verticale: { r: [812, 212, 212, 212], tondo: true },
  rotore: { r: [0, 340, 200, 370], tondo: false },
  orologio: { r: [300, 424, 150, 150], tondo: true },
  motori: { r: [600, 424, 424, 330], tondo: false },
  spie: { r: [200, 574, 400, 450], tondo: false },
} satisfies Record<string, Quadro>;
type Nome = keyof typeof QUADRI;

interface Plancia {
  /** Il cruscotto del modello è un piano inclinato: a questa altezza y sta a questa z, e arretra di `pendenza` metri per metro. */
  piano: { y: number; z: number; pendenza: number };
  /** Larghezza di ogni strumento e centri sul cruscotto (posto di destra, poi di sinistra), in metri: misurati sul modello, sopra quelli disegnati in modo sfocato nella texture. */
  posti: Record<Nome, { l: number; centri: [number, number][] }>;
  /** Carico massimo al gancio, in kg. */
  gancio: number;
  /** Nome delle due spie delle parti mobili. */
  spie: [string, string];
}

const specchio = (x: number, y: number): [number, number][] => [[x, y], [-x, y]];
const PLANCE: Record<IdElicottero, Plancia> = {
  seahawk: {
    piano: { y: -0.3, z: -3.158, pendenza: -0.35 },
    posti: {
      orizzonte: { l: 0.09, centri: specchio(0.666, -0.258) },
      bussola: { l: 0.086, centri: specchio(0.666, -0.393) },
      velocita: { l: 0.064, centri: specchio(0.748, -0.316) },
      quota: { l: 0.064, centri: specchio(0.748, -0.397) },
      altezza: { l: 0.062, centri: specchio(0.577, -0.229) },
      verticale: { l: 0.05, centri: specchio(0.735, -0.246) },
      rotore: { l: 0.07, centri: specchio(0.511, -0.284) },
      orologio: { l: 0.048, centri: specchio(0.516, -0.381) },
      motori: { l: 0.165, centri: [[0.064, -0.206]] },
      spie: { l: 0.092, centri: [[-0.0875, -0.269]] },
    },
    gancio: 2700,
    spie: ['PORTELLONE', 'PALE E CODA'],
  },
  ch47: {
    piano: { y: 0.2, z: -6.705, pendenza: -0.2725 },
    posti: {
      orizzonte: { l: 0.138, centri: [[0.733, 0.288], [-0.625, 0.288]] },
      bussola: { l: 0.138, centri: [[0.733, 0.123], [-0.625, 0.123]] },
      velocita: { l: 0.104, centri: [[0.565, 0.29], [-0.782, 0.285]] },
      quota: { l: 0.1, centri: [[0.872, 0.255], [-0.492, 0.285]] },
      altezza: { l: 0.1, centri: [[0.565, 0.165], [-0.782, 0.165]] },
      verticale: { l: 0.1, centri: [[0.88, 0.14], [-0.492, 0.17]] },
      rotore: { l: 0.104, centri: [[0.454, 0.262], [-0.37, 0.252]] },
      orologio: { l: 0.096, centri: [[0.451, 0.1], [-0.37, 0.08]] },
      motori: { l: 0.345, centri: [[0.146, 0.17]] },
      spie: { l: 0.155, centri: [[-0.13, 0.075]] },
    },
    gancio: 11800,
    spie: ['RAMPA', 'PORTA'],
  },
};

const BIANCO = '#e9ece6';
const VERDE = '#4fe07a';
const GIALLO = '#ffc53d';
const ROSSO = '#ff4a35';
const FONDO = '#0b0c0d';
const TAU = Math.PI * 2;

/** Strumenti dell'abitacolo con dati veri: un'immagine sola, ridisegnata poche volte al secondo e solo da vicino. */
export class Cruscotto {
  readonly mesh: THREE.Mesh;
  private readonly g: CanvasRenderingContext2D;
  private readonly fondo: HTMLCanvasElement;
  private readonly immagine: THREE.CanvasTexture;
  private readonly luce = uniform(0);
  private attesa = 0;
  private acceso = 0;

  private readonly plancia: Plancia;

  constructor(id: IdElicottero) {
    this.plancia = PLANCE[id];
    const { piano, posti } = this.plancia;
    const tela = document.createElement('canvas');
    tela.width = tela.height = LATO;
    this.g = tela.getContext('2d')!;
    this.fondo = this.quadranti();
    this.g.drawImage(this.fondo, 0, 0);
    this.immagine = new THREE.CanvasTexture(tela);
    this.immagine.colorSpace = THREE.SRGBColorSpace;
    this.immagine.anisotropy = 8;
    this.immagine.flipY = false;

    const pos: number[] = [];
    const uvs: number[] = [];
    const nor: number[] = [];
    const n = new THREE.Vector3(0, -piano.pendenza, 1).normalize();
    const su = new THREE.Vector3(0, 1, piano.pendenza).normalize();
    for (const [nome, q] of Object.entries(QUADRI) as [Nome, Quadro][]) {
      const [rx, ry, rl, ra] = q.r;
      const { l, centri } = posti[nome];
      for (const [x, y] of centri) {
        const c = new THREE.Vector3(x, y, piano.z + (y - piano.y) * piano.pendenza).addScaledVector(n, SPORGE);
        const angoli = [[-1, 1], [-1, -1], [1, -1], [-1, 1], [1, -1], [1, 1]] as const;
        for (const [a, b] of angoli) {
          const p = c.clone().addScaledVector(su, (b * l * ra) / rl / 2);
          pos.push(p.x + (a * l) / 2, p.y, p.z);
          nor.push(n.x, n.y, n.z);
          uvs.push((rx + ((a + 1) / 2) * rl) / LATO, (ry + ((1 - b) / 2) * ra) / LATO);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    const m = new THREE.MeshStandardNodeMaterial({ name: 'strumenti', roughness: 0.32 });
    const t = texture(this.immagine, uv());
    m.colorNode = vec4(t.rgb.mul(0.5), t.a);
    m.emissiveNode = t.rgb.mul(this.luce);
    m.metalnessNode = float(0);
    m.alphaTest = 0.5;
    this.mesh = new THREE.Mesh(geo, m);
    this.mesh.name = 'strumenti';
    this.mesh.receiveShadow = true;
  }

  /** Parti fisse: cornici, tacche e numeri. */
  private quadranti(): HTMLCanvasElement {
    const tela = document.createElement('canvas');
    tela.width = tela.height = LATO;
    const g = tela.getContext('2d')!;
    for (const [nome, q] of Object.entries(QUADRI) as [Nome, Quadro][]) {
      const [x, y, l, a] = q.r;
      g.save();
      g.translate(x, y);
      g.fillStyle = '#1d1f20';
      g.beginPath();
      if (q.tondo) g.arc(l / 2, a / 2, l / 2 - 2, 0, TAU);
      else g.roundRect(3, 3, l - 6, a - 6, 16);
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = '#3a3d3e';
      g.stroke();
      if (!q.tondo)
        for (const [vx, vy] of [[14, 14], [l - 14, 14], [14, a - 14], [l - 14, a - 14]] as const) {
          g.fillStyle = '#4a4d4d';
          g.beginPath();
          g.arc(vx, vy, 5, 0, TAU);
          g.fill();
        }
      g.fillStyle = FONDO;
      g.beginPath();
      if (q.tondo) g.arc(l / 2, a / 2, l / 2 - 11, 0, TAU);
      else if (nome !== 'orizzonte' && nome !== 'bussola') g.roundRect(18, 24, l - 36, a - 48, 6);
      g.fill();
      if (nome === 'velocita') this.scala(g, l, 0, 350, 50, 10, 'km/h', (v) => String(v));
      if (nome === 'quota') this.scala(g, l, 0, 10, 1, 0.2, 'm × 100', (v) => (v === 10 ? '' : String(v)), 1);
      if (nome === 'altezza') this.scala(g, l, 0, 100, 20, 5, 'm dal suolo', (v) => String(v));
      if (nome === 'verticale') this.scala(g, l, -10, 10, 5, 1, 'm/s', (v) => String(Math.abs(v)), 0.86, Math.PI);
      if (nome === 'orologio') this.scala(g, l, 0, 12, 3, 1, '', (v) => (v === 0 ? '' : String(v)), 1);
      g.restore();
    }
    return tela;
  }

  private angolo(v: number, min: number, max: number, giro = 0.8, inizio = -giro * Math.PI): number {
    return inizio + ((v - min) / (max - min)) * giro * TAU;
  }

  private inizio(giro: number, da?: number): number {
    return giro === 1 ? 0 : da !== undefined ? -Math.PI / 2 - giro * Math.PI : -giro * Math.PI;
  }

  private scala(g: CanvasRenderingContext2D, l: number, min: number, max: number, grande: number, piccola: number, nome: string, testo: (v: number) => string, giro = 0.8, da?: number): void {
    const c = l / 2;
    const r = c - 15;
    g.strokeStyle = g.fillStyle = BIANCO;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const inizio = this.inizio(giro, da);
    for (let i = 0; i <= Math.round((max - min) / piccola); i++) {
      const v = min + i * piccola;
      const lunga = Math.abs(v / grande - Math.round(v / grande)) < 1e-6;
      const a = this.angolo(v, min, max, giro, inizio);
      g.lineWidth = lunga ? 3.4 : 1.8;
      g.beginPath();
      g.moveTo(c + Math.sin(a) * r, c - Math.cos(a) * r);
      g.lineTo(c + Math.sin(a) * (r - (lunga ? 16 : 9)), c - Math.cos(a) * (r - (lunga ? 16 : 9)));
      g.stroke();
      if (lunga) {
        g.font = `600 ${Math.round(l * 0.098)}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
        g.fillText(testo(Math.round(v)), c + Math.sin(a) * (r - 32), c - Math.cos(a) * (r - 32));
      }
    }
    g.font = `500 ${Math.round(l * 0.07)}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
    g.fillStyle = '#aab0ab';
    // il nome sta nella metà alta: in basso c'è il numero esatto
    g.fillText(nome, c, c - l * 0.15);
  }

  private lancetta(q: Quadro, a: number, lunga: number, larga: number, colore = BIANCO): void {
    const g = this.g;
    const [x, y, l, h] = q.r;
    g.save();
    g.translate(x + l / 2, y + h / 2);
    g.rotate(a);
    g.fillStyle = colore;
    g.beginPath();
    g.moveTo(-larga, l * 0.1);
    g.lineTo(-larga * 0.8, -l * lunga * 0.8);
    g.lineTo(0, -l * lunga);
    g.lineTo(larga * 0.8, -l * lunga * 0.8);
    g.lineTo(larga, l * 0.1);
    g.fill();
    g.fillStyle = '#26292a';
    g.beginPath();
    g.arc(0, 0, l * 0.055, 0, TAU);
    g.fill();
    g.restore();
  }

  private numero(q: Quadro, testo: string, dx: number, dy: number, alto: number, colore = BIANCO, lato: CanvasTextAlign = 'center'): void {
    const g = this.g;
    g.font = `600 ${alto}px "SF Mono", Menlo, Consolas, monospace`;
    g.textAlign = lato;
    g.textBaseline = 'middle';
    g.fillStyle = colore;
    g.fillText(testo, q.r[0] + dx, q.r[1] + dy);
  }

  /** Va chiamato a ogni fotogramma; ridisegna solo quando serve. */
  aggiorna(dt: number, d: Lettura, vicino: boolean): void {
    this.mesh.visible = vicino;
    this.acceso = limita(this.acceso + (d.acceso ? dt : -dt) / 0.7, 0, 1);
    this.luce.value = this.acceso * CONFIG.luci.strumenti;
    this.attesa -= dt;
    if (!vicino || this.attesa > 0) return;
    this.attesa = 1 / 24;
    this.disegna(d);
    this.immagine.needsUpdate = true;
  }

  private disegna(d: Lettura): void {
    const g = this.g;
    g.clearRect(0, 0, LATO, LATO);
    g.drawImage(this.fondo, 0, 0);
    const vivo = this.acceso > 0.5;
    this.orizzonte(d, vivo);
    this.bussola(d);
    const Q = QUADRI;
    this.lancetta(Q.velocita, this.angolo(limita(d.velocita, 0, 350), 0, 350), 0.37, 4);
    if (vivo) this.numero(Q.velocita, d.velocita.toFixed(0), 106, 150, 24, VERDE);
    // quota: lancetta lunga = metri dentro il centinaio di mille, corta = migliaia
    const q = Math.max(0, d.quota);
    this.lancetta(Q.quota, (q / 10_000) * TAU, 0.22, 6);
    this.lancetta(Q.quota, ((q % 1000) / 1000) * TAU, 0.38, 3.6);
    if (vivo) this.numero(Q.quota, q.toFixed(0), 106, 150, 24, VERDE);
    this.lancetta(Q.altezza, this.angolo(limita(d.altezza, 0, 104), 0, 100), 0.37, 4, d.altezza > 100 ? '#6d726e' : BIANCO);
    if (vivo) this.numero(Q.altezza, d.altezza > 999 ? '---' : d.altezza.toFixed(d.altezza < 9.5 ? 1 : 0), 106, 150, 24, d.altezza < 10 ? GIALLO : VERDE);
    this.lancetta(Q.verticale, this.angolo(limita(d.verticale, -10.5, 10.5), -10, 10, 0.86, this.inizio(0.86, Math.PI)), 0.37, 4);
    const ore = new Date();
    this.lancetta(Q.orologio, ((ore.getHours() % 12) / 12 + ore.getMinutes() / 720) * TAU, 0.24, 4);
    this.lancetta(Q.orologio, (ore.getMinutes() / 60) * TAU, 0.36, 3);

    this.colonne(Q.rotore, [
      { nome: 'GIRI', v: d.giri * 100, max: 120, verde: [95, 101], giallo: 91 },
      { nome: 'MOT 1', v: d.coppia * 100, max: 120, verde: [0, 100], giallo: 0 },
      { nome: 'MOT 2', v: d.coppia * 100 * (d.coppia > 0.02 ? 0.985 : 1), max: 120, verde: [0, 100], giallo: 0 },
    ], vivo, '%');
    this.motori(d, vivo);
    this.spie(d, vivo);
  }

  private colonne(q: Quadro, voci: { nome: string; v: number; max: number; verde: [number, number]; giallo: number }[], vivo: boolean, unita: string): void {
    const g = this.g;
    const [x, y, l, h] = q.r;
    const largo = (l - 44) / voci.length;
    voci.forEach((c, i) => {
      const cx = x + 22 + largo * (i + 0.5);
      const [basso, alto] = [y + h - 78, y + 62];
      const su = (v: number) => mescola(basso, alto, limita(v / c.max, 0, 1));
      g.fillStyle = '#1c2021';
      g.fillRect(cx - 9, alto, 18, basso - alto);
      if (vivo) {
        g.fillStyle = c.v > c.verde[1] + 0.5 ? ROSSO : c.v < c.giallo ? GIALLO : VERDE;
        // segmenti luminosi, come nelle colonne vere
        for (let v = 0; v < c.v; v += 3) g.fillRect(cx - 7, su(v) - 5, 14, 4);
      }
      g.strokeStyle = BIANCO;
      g.lineWidth = 1.6;
      for (let v = 0; v <= c.max; v += 20) {
        g.beginPath();
        g.moveTo(cx + 11, su(v));
        g.lineTo(cx + 18, su(v));
        g.stroke();
      }
      this.numero(q, c.nome, cx - x, 42, 15);
      this.numero(q, vivo ? c.v.toFixed(0) : '', cx - x, h - 54, 22, VERDE);
    });
    this.numero(q, unita, l / 2, h - 34, 15, '#aab0ab');
  }

  private motori(d: Lettura, vivo: boolean): void {
    const g = this.g;
    const q = QUADRI.motori;
    const [x, y, l] = q.r;
    const riga = (n: number, nome: string, valore: string, frazione: number, colore: string) => {
      const yy = 62 + n * 78;
      this.numero(q, nome, 40, yy, 22, '#c9cec9', 'left');
      if (!vivo) return;
      this.numero(q, valore, l - 40, yy, 32, colore, 'right');
      g.fillStyle = '#1c2021';
      g.fillRect(x + 40, y + yy + 22, l - 80, 14);
      g.fillStyle = colore;
      g.fillRect(x + 40, y + yy + 22, (l - 80) * limita(frazione, 0, 1), 14);
    };
    const f = d.carburante / d.pieno;
    riga(0, 'CARBURANTE', `${Math.round(d.carburante)} kg`, f, f < 0.08 ? ROSSO : f < 0.2 ? GIALLO : VERDE);
    riga(1, 'POTENZA', `${Math.round(d.coppia * 100)} %`, d.coppia, d.coppia > 1 ? ROSSO : VERDE);
    riga(2, 'GANCIO', `${Math.round(d.gancio)} kg`, d.gancio / this.plancia.gancio, d.gancio > this.plancia.gancio ? ROSSO : VERDE);
  }

  private spie(d: Lettura, vivo: boolean): void {
    const g = this.g;
    const q = QUADRI.spie;
    const [x, y, l, h] = q.r;
    const lampeggia = d.tempo % 1 < 0.55;
    const righe: [string, boolean, string][] = [
      ['MOTORE 1', !d.acceso, GIALLO], ['MOTORE 2', !d.acceso, GIALLO],
      ['GIRI BASSI', d.giri < CONFIG.volo.giriBassi && lampeggia, ROSSO], ['AVARIA', d.avaria && lampeggia, ROSSO],
      ['CARBUR.', d.carburante < d.pieno * 0.15 && lampeggia, GIALLO], [this.plancia.spie[0], d.portellone, GIALLO],
      [this.plancia.spie[1], d.porta || d.ripiegato, d.ripiegato ? ROSSO : GIALLO], ['HOVERING', d.hovering, VERDE],
      ['LUCI', d.luci, VERDE], ['FARO', d.faro, VERDE],
    ];
    const largo = (l - 48) / 2;
    const alto = (h - 60) / 5;
    righe.forEach(([nome, acceso, colore], i) => {
      const cx = x + 24 + (i % 2) * largo;
      const cy = y + 30 + Math.floor(i / 2) * alto;
      const si = acceso && vivo;
      g.fillStyle = si ? colore : '#191c1d';
      g.fillRect(cx + 4, cy + 4, largo - 8, alto - 8);
      this.numero(q, nome, cx - x + largo / 2, cy - y + alto / 2, 24, si ? '#0b0c0d' : '#4d524f');
    });
  }

  private orizzonte(d: Lettura, vivo: boolean): void {
    const g = this.g;
    const [x, y, l, h] = QUADRI.orizzonte.r;
    const [cx, cy] = [x + l / 2, y + h / 2];
    const r = l / 2 - 26;
    const grado = r / 28;
    // da spento la sfera si corica
    const rollio = vivo ? d.rollio : 0.5;
    const becch = vivo ? THREE.MathUtils.radToDeg(d.beccheggio) : -9;
    g.save();
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
    g.clip();
    g.translate(cx, cy);
    g.rotate(-rollio);
    g.translate(0, becch * grado);
    const cielo = g.createLinearGradient(0, -r * 1.4, 0, 0);
    cielo.addColorStop(0, '#2c5f94');
    cielo.addColorStop(1, '#6fa5cf');
    g.fillStyle = cielo;
    g.fillRect(-r * 2, -r * 5, r * 4, r * 5);
    const terra = g.createLinearGradient(0, 0, 0, r * 1.4);
    terra.addColorStop(0, '#6a4a2e');
    terra.addColorStop(1, '#2c2018');
    g.fillStyle = terra;
    g.fillRect(-r * 2, 0, r * 4, r * 5);
    g.strokeStyle = g.fillStyle = BIANCO;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-r * 2, 0);
    g.lineTo(r * 2, 0);
    g.stroke();
    g.font = '600 17px -apple-system, "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let k = -60; k <= 60; k += 5) {
      if (!k) continue;
      const largo = k % 10 ? 16 : 38;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(-largo, -k * grado);
      g.lineTo(largo, -k * grado);
      g.stroke();
      if (k % 10 === 0) for (const s of [-1, 1]) g.fillText(String(Math.abs(k)), s * (largo + 16), -k * grado);
    }
    g.restore();
    g.save();
    g.translate(cx, cy);
    // scala del rollio e sagoma fissa dell'elicottero
    g.strokeStyle = g.fillStyle = BIANCO;
    for (const a of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
      const t = THREE.MathUtils.degToRad(a);
      g.lineWidth = a % 30 ? 2 : 4;
      g.beginPath();
      g.moveTo(Math.sin(t) * r, -Math.cos(t) * r);
      g.lineTo(Math.sin(t) * (r + 13), -Math.cos(t) * (r + 13));
      g.stroke();
    }
    g.rotate(-rollio);
    g.beginPath();
    g.moveTo(0, -r + 2);
    g.lineTo(-9, -r + 19);
    g.lineTo(9, -r + 19);
    g.fill();
    g.rotate(rollio);
    g.strokeStyle = '#ffb21e';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(-72, 0);
    g.lineTo(-28, 0);
    g.lineTo(-14, 14);
    g.lineTo(0, 0);
    g.lineTo(14, 14);
    g.lineTo(28, 0);
    g.lineTo(72, 0);
    g.stroke();
    g.restore();
    if (!vivo) {
      g.fillStyle = ROSSO;
      g.fillRect(cx + 44, cy - 74, 48, 22);
      this.numero(QUADRI.orizzonte, 'OFF', l / 2 + 68, h / 2 - 63, 17, FONDO);
    }
  }

  private bussola(d: Lettura): void {
    const g = this.g;
    const [x, y, l, h] = QUADRI.bussola.r;
    const [cx, cy] = [x + l / 2, y + h / 2 + 8];
    const r = l / 2 - 24;
    g.save();
    g.translate(cx, cy);
    g.fillStyle = FONDO;
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.fill();
    g.rotate(-d.prua);
    g.strokeStyle = g.fillStyle = BIANCO;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let k = 0; k < 360; k += 5) {
      g.save();
      g.rotate(THREE.MathUtils.degToRad(k));
      g.lineWidth = k % 10 ? 1.6 : 2.6;
      g.beginPath();
      g.moveTo(0, -r + 3);
      g.lineTo(0, -r + (k % 10 ? 10 : 17));
      g.stroke();
      if (k % 30 === 0) {
        const cardine = ({ 0: 'N', 90: 'E', 180: 'S', 270: 'O' } as Record<number, string>)[k];
        g.fillStyle = cardine ? GIALLO : BIANCO;
        g.font = `600 ${cardine ? 32 : 24}px -apple-system, "Helvetica Neue", Arial, sans-serif`;
        g.fillText(cardine ?? String(k / 10), 0, -r + 36);
      }
      g.restore();
    }
    g.restore();
    g.fillStyle = '#ffb21e';
    g.beginPath();
    g.moveTo(cx, cy - r + 14);
    g.lineTo(cx - 10, cy - r - 6);
    g.lineTo(cx + 10, cy - r - 6);
    g.fill();
    g.strokeStyle = '#ffb21e';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(cx, cy - 34);
    g.lineTo(cx, cy + 34);
    g.moveTo(cx - 26, cy - 4);
    g.lineTo(cx + 26, cy - 4);
    g.moveTo(cx - 12, cy + 28);
    g.lineTo(cx + 12, cy + 28);
    g.stroke();
  }
}
