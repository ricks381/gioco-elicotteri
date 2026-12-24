import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { insegui, limita } from '../physics/numeri';
import { Cantiere, pasta, type Pasta, type V3 } from './cantiere';
import { LUOGHI } from './luoghi';
import { ALZA } from './isolotto';
import { Mobili } from './mobili';
import type { Muratura } from './muratura';
import type { Rilievo } from './rilievo';

/** Cosa sta dicendo con le braccia. */
export type Segnale = 'riposo' | 'saluta' | 'avanti' | 'indietro' | 'destra' | 'sinistra' | 'scendi' | 'sali' | 'fermo' | 'a terra';

/** Misure del corpo, in metri. */
const M = { anca: 0.93, coscia: 0.45, stinco: 0.42, spalla: 0.5, larga: 0.205, braccio: 0.29, avambraccio: 0.27 };
const GIU = new THREE.Vector3(0, -1, 0);
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Tubo morbido lungo la verticale: quota, mezza larghezza, mezza profondità, quanto sta avanti. */
function corpo(c: Cantiere, anelli: [number, number, number, number?][], colore: (i: number) => Pasta, n = 14): void {
  const giro = anelli.map(([y, a, b, av = 0]) => Array.from({ length: n }, (_, j): V3 => {
    const t = (j / n) * 2 * Math.PI;
    return [Math.cos(t) * a, y, -Math.sin(t) * b - av];
  }));
  c.loft(giro, (i) => colore(i));
  c.faccia(giro.at(-1)!, colore(anelli.length - 2));
  c.faccia([...giro[0]!].reverse(), colore(0));
}

function pezzi(): Cantiere[] {
  const arancio = pasta('segno', '#e8641c');
  const giallo = pasta('segno', '#d9d43a');
  const riflette = pasta('segno', '#e6e8e6');
  const tuta = pasta('segno', '#2c3850');
  const pelle = pasta('segno', '#b98563');
  const nero = pasta('gomma', '#191a1c');
  const casco = pasta('vernice', '#e9e7df');
  const fatto = (f: (c: Cantiere) => void) => {
    const c = new Cantiere();
    f(c);
    return c;
  };
  const torso = fatto((c) => {
    corpo(c, [[-0.1, 0.15, 0.105], [-0.02, 0.172, 0.115], [0.06, 0.168, 0.115]], () => tuta);
    // gilet ad alta visibilità con due fasce che riflettono
    const h = [0.04, 0.12, 0.17, 0.24, 0.32, 0.37, 0.46, 0.53, 0.575];
    const w = [0.178, 0.176, 0.177, 0.183, 0.193, 0.198, 0.2, 0.175, 0.1];
    corpo(c, h.map((y, i): [number, number, number, number] => [y, w[i]!, [0.125, 0.124, 0.124, 0.126, 0.132, 0.134, 0.128, 0.105, 0.075][i]!, i > 3 && i < 7 ? 0.008 : 0]), (i) => (i === 1 || i === 4 ? riflette : i === 2 || i === 3 ? arancio : arancio));
    corpo(c, [[0.56, 0.062, 0.062], [0.65, 0.055, 0.058]], () => pelle, 10);
    // cintura e radio
    corpo(c, [[0.0, 0.179, 0.122], [0.04, 0.179, 0.122]], () => nero);
    c.scatola(0.055, 0.13, 0.035, nero, { x: 0.1, y: 0.36, z: -0.145 });
    c.tubo([0.12, 0.49, -0.145], [0.12, 0.6, -0.145], 0.005, nero, 4);
  });
  const testa = fatto((c) => {
    corpo(c, [[-0.02, 0.045, 0.05, 0.015], [0.02, 0.063, 0.078, 0.014], [0.07, 0.075, 0.095, 0.006], [0.13, 0.079, 0.1], [0.19, 0.074, 0.093], [0.225, 0.045, 0.06]], () => pelle, 14);
    c.tubo([0, 0.095, -0.095], [0, 0.07, -0.118], 0.012, pelle, 6, 0.015);
    // casco, cuffie antirumore e occhiali
    corpo(c, [[0.125, 0.092, 0.115], [0.165, 0.099, 0.122], [0.215, 0.092, 0.113], [0.25, 0.066, 0.08], [0.268, 0.02, 0.025]], () => casco, 16);
    c.scatola(0.15, 0.012, 0.06, casco, { y: 0.128, z: -0.135, senza: '' });
    for (const k of [-1, 1]) c.tubo([k * 0.07, 0.085, 0.005], [k * 0.115, 0.085, 0.005], 0.038, giallo, 10, 0.034, true);
    c.scatola(0.13, 0.036, 0.03, nero, { y: 0.095, z: -0.098, senza: '' });
  });
  const braccio = fatto((c) => corpo(c, [[-M.braccio - 0.02, 0.043, 0.045], [-0.2, 0.05, 0.052], [-0.06, 0.06, 0.062], [0.02, 0.062, 0.064], [0.05, 0.04, 0.045]], (i) => (i > 1 ? arancio : tuta), 10));
  const avambraccio = fatto((c) => {
    corpo(c, [[-M.avambraccio, 0.031, 0.033], [-0.15, 0.042, 0.044], [0, 0.046, 0.048], [0.025, 0.03, 0.03]], () => tuta, 10);
    corpo(c, [[-M.avambraccio - 0.1, 0.028, 0.03], [-M.avambraccio - 0.05, 0.041, 0.043], [-M.avambraccio + 0.03, 0.038, 0.04]], () => giallo, 9);
    // bacchetta luminosa arancione
    c.tubo([0, -M.avambraccio - 0.06, 0.03], [0, -M.avambraccio - 0.06, -0.09], 0.017, nero, 7, 0.017, true);
    c.tubo([0, -M.avambraccio - 0.06, -0.09], [0, -M.avambraccio - 0.06, -0.42], 0.023, pasta('luce', '#ff5a12'), 8, 0.02, true);
  });
  const coscia = fatto((c) => corpo(c, [[-M.coscia, 0.056, 0.062], [-0.3, 0.064, 0.07], [-0.1, 0.082, 0.09], [0.03, 0.088, 0.1]], () => tuta, 11));
  const stinco = fatto((c) => {
    corpo(c, [[-0.34, 0.05, 0.055], [-0.2, 0.054, 0.062, -0.012], [0, 0.057, 0.063], [0.03, 0.04, 0.045]], () => tuta, 11);
    corpo(c, [[-0.3, 0.056, 0.062], [-0.25, 0.058, 0.066]], () => riflette, 11);
    corpo(c, [[-0.5, 0.05, 0.13, 0.055], [-0.46, 0.053, 0.135, 0.05], [-0.42, 0.048, 0.09, 0.02], [-0.33, 0.052, 0.058]], () => nero, 11);
  });
  return [torso, testa, braccio, braccio, avambraccio, avambraccio, coscia, coscia, stinco, stinco];
}

/** Braccia per ogni segnale: verso del braccio e dell'avambraccio (x = in fuori, y = in su, z = avanti), a sinistra e a destra di chi segnala. `t` = secondi. */
function gesto(s: Segnale, t: number): [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] {
  const onda = (Math.sin(t * 3.4) + 1) / 2;
  const fuori = V(1, 0, 0.1);
  const due = (a: THREE.Vector3, b: THREE.Vector3): ReturnType<typeof gesto> => [a, b, a.clone(), b.clone()];
  switch (s) {
    case 'saluta':
      return [V(0.2, -1, 0.05), V(0.15, -1, 0.15), V(0.75, 0.7, 0.1), V(Math.sin(t * 5) * 0.6, 1, 0.1)];
    case 'avanti':
      return due(V(0.85, 0.35, 0.25), V(0.15, 1, 0.65 - onda * 1.3));
    case 'indietro':
      return due(V(0.25, -1 + onda * 0.75, 0.2 + onda * 0.8), V(0.15, -1 + onda, 0.25 + onda));
    // un braccio indica la direzione, l'altro la accompagna sopra la testa: chi segnala è di fronte, quindi la destra del pilota è la sua sinistra
    case 'sinistra':
      return [V(0.9, 0.3 + onda * 0.4, 0.1), V(0.6 - onda * 1.5, 1, 0.1), fuori, fuori.clone()];
    case 'destra':
      return [fuori, fuori.clone(), V(0.9, 0.3 + onda * 0.4, 0.1), V(0.6 - onda * 1.5, 1, 0.1)];
    case 'scendi':
      return due(V(1, 0.1 - onda * 0.55, 0.15), V(1, 0.1 - onda * 0.75, 0.2));
    case 'sali':
      return due(V(1, onda * 0.55, 0.15), V(0.9, 0.2 + onda * 0.9, 0.2));
    case 'fermo':
      return due(fuori, fuori.clone());
    case 'a terra':
      return due(V(0.1, -1, 0.45), V(-0.75, -1, 0.55));
    default:
      return due(V(0.16, -1, 0), V(0.06, -1, 0.18));
  }
}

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
  readonly posto: THREE.Vector3;
  private giro = 0;
  private piega = 0;
  private tempo = 0;
  private durata = 0;
  private readonly braccia = gesto('riposo', 0);

  constructor(muratura: Muratura, rilievo: Rilievo) {
    this.mobili = new Mobili(muratura, 'segnalatore', pezzi());
    const f = LUOGHI.faro;
    // sul bordo a nord-est, sopravento, fuori dal giro delle pale
    const [x, z] = [f.x + 13.5, f.z - 14.5];
    this.posto = new THREE.Vector3(x, Math.max(rilievo.altezza(x, z), Math.hypot(x - f.x, z - f.z) < 15 ? f.y + ALZA : 0), z);
    this.giro = Math.atan2(x - f.x, z - f.z);
  }

  /** `prua` in radianti, `vento` = aria che il rotore gli spinge addosso, in metri al secondo. */
  aggiorna(camera: THREE.Vector3, dt: number, elicottero: { p: THREE.Vector3; prua: number; alto: number; vento: number } | null): void {
    this.mobili.mesh.visible = camera.distanceTo(this.posto) < CONFIG.segnalatore.vista;
    this.tempo += dt;
    this.durata += dt;
    const f = LUOGHI.faro;
    let nuovo: Segnale = 'riposo';
    let guarda = Math.atan2(this.posto.x - f.x, this.posto.z - f.z);
    let vento = 0;
    if (elicottero) {
      const { p, prua } = elicottero;
      const [dx, dz] = [f.x - p.x, f.z - p.z];
      const vicino = Math.hypot(dx, dz);
      nuovo = scegliSegnale(dx * Math.sin(prua) - dz * Math.cos(prua), dx * Math.cos(prua) + dz * Math.sin(prua), elicottero.alto, vicino);
      if (vicino < CONFIG.segnalatore.vede) guarda = Math.atan2(this.posto.x - p.x, this.posto.z - p.z);
      vento = elicottero.vento;
    }
    // un gesto dura almeno un secondo e mezzo, altrimenti non si capisce
    if (nuovo !== this.segnale && this.durata > 1.5) {
      this.segnale = nuovo;
      this.durata = 0;
    }
    if (!this.mobili.mesh.visible) return;
    const gira = Math.atan2(Math.sin(guarda - this.giro), Math.cos(guarda - this.giro));
    this.giro += limita(gira, -2.2 * dt, 2.2 * dt);
    this.piega = insegui(this.piega, limita((vento - 7) / 11, 0, 1), 0.4, dt);
    this.posa(dt);
  }

  private posa(dt: number): void {
    const [k, t] = [this.piega, this.tempo];
    const passa = 1 - Math.exp(-dt * 7);
    const voluti = gesto(this.segnale, t);
    // piegato si ripara: un braccio sul casco, l'altro continua a segnalare
    voluti[0].lerp(V(0.45, 0.35, 0.9), k * 0.9);
    voluti[1].lerp(V(-0.5, 0.95, 0.1), k * 0.9);
    voluti.forEach((v, i) => this.braccia[i]!.lerp(v.normalize(), passa).normalize());

    const mondo = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), this.giro);
    const poni = (i: number, p: THREE.Vector3, q: THREE.Quaternion) => this.mobili.poni(i, p.clone().applyQuaternion(mondo).add(this.posto), mondo.clone().multiply(q));
    const verso = (v: THREE.Vector3, torce = 0) => new THREE.Quaternion().setFromUnitVectors(GIU, v.clone().normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(GIU, torce));
    const respiro = Math.sin(t * 1.7) * 0.004;
    const trema = Math.sin(t * 17) * 0.012 * k;
    const anca = V(Math.sin(t * 0.8) * 0.012, M.anca - k * 0.36 + respiro, k * 0.2);
    const busto = new THREE.Quaternion().setFromEuler(new THREE.Euler(-k * 0.85 - 0.02 + trema, 0, Math.sin(t * 0.8) * 0.015 + trema));
    poni(0, anca, busto);
    const nel = (p: THREE.Vector3) => p.applyQuaternion(busto).add(anca);
    // la testa resta alzata verso l'elicottero
    poni(1, nel(V(0, 0.645, 0)), new THREE.Quaternion().setFromEuler(new THREE.Euler(-k * 0.15 + 0.12 * (1 - k), 0, 0)));
    for (const [i, lato] of [-1, 1].entries()) {
      const spalla = nel(V(lato * M.larga, M.spalla, 0));
      const v = (d: THREE.Vector3) => V(d.x * lato, d.y, -d.z).normalize();
      const [b, a] = [v(this.braccia[i * 2]!), v(this.braccia[i * 2 + 1]!)];
      poni(2 + i, spalla, verso(b));
      poni(4 + i, spalla.clone().addScaledVector(b, M.braccio), verso(a));
      // gambe: il piede resta dov'è e il ginocchio va avanti
      const inizio = nel(V(lato * 0.095, -0.02, 0));
      const piede = V(lato * (0.13 + k * 0.05), 0.5, lato * 0.03 * (1 + k * 3));
      piede.y = M.stinco + 0.08 - 0.42;
      const caviglia = piede;
      const d = caviglia.clone().sub(inizio);
      const l = Math.min(d.length(), M.coscia + M.stinco - 0.002);
      d.normalize();
      const alfa = Math.acos(limita((M.coscia ** 2 + l * l - M.stinco ** 2) / (2 * M.coscia * l), -1, 1));
      const ginocchio = inizio.clone().addScaledVector(d.applyAxisAngle(V(1, 0, 0), alfa), M.coscia);
      poni(6 + i, inizio, verso(ginocchio.clone().sub(inizio)));
      poni(8 + i, ginocchio, verso(caviglia.clone().sub(ginocchio)));
    }
  }
}
