import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, Fn, positionLocal, positionWorld, smoothstep, uniform, vec3 } from 'three/tsl';
import { Cantiere, dado, pasta, type V3 } from './cantiere';
import { facciata, finestra, lampione, P, piazzolaH, porta, serbatoio } from './edifici';
import { LUOGHI } from './luoghi';
import type { Luce } from './luci';
import type { Rilievo } from './rilievo';
import { fitta } from './strade';

const F = LUOGHI.faro;
/** Quanto il cemento della piazzola sta sopra la roccia. */
export const ALZA = 0.35;
/** Base del faro e altezza della lanterna, dove nasce il fascio. */
export const FARO = { x: F.x - 62, z: F.z + 4, base: F.y + 1.5, lanterna: 22.6 };
const PIETRA = pasta('pietra', '#a79e8d');
const CALCE = pasta('intonaco', '#d9d3c4');

/** L'isolotto: piazzola, faro, casa del guardiano, molo, serbatoio, sentieri e scogli. */
export function isolotto(luci: Luce[], rilievo: Rilievo): { muri: Cantiere; terra: Cantiere; maniche: V3[] } {
  const caso = dado(77);
  const quota = (x: number, z: number) => rilievo.altezza(x, z);
  const c = new Cantiere();
  const terra = new Cantiere();

  // --- piazzola da 30 metri, spessa abbastanza da pareggiare la roccia
  c.in({ x: F.x, y: F.y, z: F.z }, () => {
    c.tornito([[15.3, -1.2], [15.3, ALZA - 0.05], [15.1, ALZA]], P.cemento, 48);
    c.corona(0, 15.1, ALZA, P.piazzola, 48);
    piazzolaH(c, luci, 15, ALZA + 0.004, null, 16);
    c.urtoTondo(15.2, 1.2, { y: ALZA - 1.2 });
    // numero di carico massimo, come sulle piazzole vere: due tratti gialli e i rinforzi del bordo
    for (let i = 0; i < 16; i++) c.scatola(0.5, 0.25, 0.35, P.cementoScuro, { x: Math.cos((i / 16) * 6.283) * 15.4, y: 0, z: Math.sin((i / 16) * 6.283) * 15.4, giro: (-i / 16) * 6.283 });
  });

  // --- faro in pietra di 25 metri
  c.in({ x: FARO.x, y: FARO.base, z: FARO.z }, () => {
    c.tornito([[5.2, -1.5], [5.2, 0.6], [4.6, 0.7]], PIETRA, 28);
    c.tornito([[3.55, 0.6], [3.3, 4], [2.95, 9], [2.65, 14], [2.42, 18.6], [2.4, 19.3], [2.9, 19.8], [3.55, 20.1], [3.55, 20.45]], (i) => (i > 4 ? CALCE : PIETRA), 28);
    c.corona(0, 3.55, 20.45, P.cementoScuro, 28);
    // fascia bianca e finestrelle a spirale
    c.tornito([[3.14, 6.5], [2.98, 9.1]], pasta('intonaco', '#e8e4da'), 28);
    c.tornito([[2.73, 13], [2.56, 16]], pasta('intonaco', '#e8e4da'), 28);
    for (let i = 0; i < 5; i++) {
      const y = 3.2 + i * 3.3;
      const a = 0.5 + i * 1.25;
      const r = 3.55 - y * 0.058 + 0.02;
      c.in({ x: Math.sin(a) * r, y, z: Math.cos(a) * r, giro: a }, () => finestra(c, 0, 0, 0.55, 1, P.scuro, 0.7));
    }
    c.in({ x: 3.6, giro: Math.PI / 2, y: 0.6 }, () => porta(c, 0, 1.1, 2.1, pasta('legno', '#5b3a26')));
    // ringhiera del ballatoio
    for (let i = 0; i < 20; i++) {
      const [a, b] = [(i / 20) * 6.2832, ((i + 1) / 20) * 6.2832];
      const q = (t: number, y: number): V3 => [Math.cos(t) * 3.4, y, Math.sin(t) * 3.4];
      c.tubo(q(a, 20.45), q(a, 21.5), 0.03, P.scuro, 4);
      for (const y of [20.95, 21.5]) c.tubo(q(a, y), q(b, y), 0.025, P.scuro, 4);
    }
    // lanterna: basamento, vetri con i montanti, cupola rossa
    c.tornito([[1.9, 20.45], [1.9, 21.4]], CALCE, 16);
    c.tornito([[1.75, 21.4], [1.75, 23.8]], P.vetro, 16);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.2832;
      c.tubo([Math.cos(a) * 1.78, 21.4, Math.sin(a) * 1.78], [Math.cos(a) * 1.78, 23.8, Math.sin(a) * 1.78], 0.045, P.scuro, 4);
    }
    c.tornito([[2.2, 23.75], [2.1, 23.95], [1.5, 24.7], [0.6, 25.2], [0.16, 25.35], [0.16, 25.9], [0.01, 26]], P.rosso, 16);
    c.tubo([0, 25.9, 0], [0, 27.4, 0], 0.03, P.scuro, 4);
    c.urtoTondo(3.4, 9, { y: 0 });
    c.urtoTondo(2.8, 11.5, { y: 9 });
    c.urtoTondo(3.5, 5.5, { y: 20 });
    luci.push({ x: FARO.x, y: FARO.base + 27.4, z: FARO.z, colore: '#ff2a1a', grande: 1.2, lampeggia: 1.6, giorno: true });
  }, true);
  // muretto attorno al faro
  for (let i = 0; i < 30; i++) {
    const [a, b] = [0.45 + (i / 30) * 5.4, 0.45 + ((i + 1) / 30) * 5.4];
    const [x, z] = [FARO.x + Math.cos((a + b) / 2) * 10, FARO.z + Math.sin((a + b) / 2) * 10];
    c.scatola(1.95, 1.6, 0.42, PIETRA, { x, y: quota(x, z) - 0.7, z, giro: Math.PI / 2 - (a + b) / 2 });
  }

  // --- casa del guardiano sul ripiano a est, con il tetto di tegole
  c.in({ x: F.x + 42, y: 12, z: F.z + 18, giro: 0.08 }, () => {
    const [l, p, a] = [11, 7.2, 5.9];
    c.scatola(l, a + 1.5, p, CALCE, { y: -1.5, senza: 'sa', urto: true });
    c.scatola(l + 0.12, 2.1, p + 0.12, PIETRA, { y: -1.5, senza: 's' });
    c.in({ y: a }, () => c.capanna(l, p, 1.9, 0.45, pasta('tegole', '#b9694a'), CALCE));
    c.urto(l, 1.6, p * 0.6, { y: a });
    c.scatola(0.8, 1.7, 0.8, PIETRA, { x: 3.4, y: a + 0.9, z: -1.2 });
    for (const lato of ['s', 'n', 'e', 'o'] as const) facciata(c, l, p, lato, (largo) => {
      const persiane = pasta('legno', '#4c6b72');
      if (lato === 's') porta(c, -0.4, 1.05, 2.15, persiane);
      const file = lato === 's' ? [[-3.7, 1], [3, 1], [-3.7, 3.8], [-0.4, 3.8], [3, 3.8]] : largo > 8 ? [[-3, 1], [2.6, 1], [0, 3.8]] : [[0, 3.8], [0, 1]];
      for (const [x, y] of file) finestra(c, x!, y!, 0.95, 1.3, P.bianco, caso() < 0.6 ? 0.8 : 0, persiane);
    });
    // panca, legnaia e barile per l'acqua
    c.scatola(2, 0.08, 0.45, P.legno, { x: 3, y: 0.45, z: 4.1, senza: '' });
    for (const x of [2.2, 3.8]) c.scatola(0.1, 0.45, 0.4, P.legno, { x, z: 4.1 });
    for (let i = 0; i < 14; i++) c.tubo([-5.4 + (i % 7) * 0.32, 0.18 + Math.floor(i / 7) * 0.3, -4.7], [-5.4 + (i % 7) * 0.32, 0.18 + Math.floor(i / 7) * 0.3, -3.75], 0.15, P.legnoScuro, 6, 0.15, true);
    c.tornito([[0.32, 0], [0.38, 0.45], [0.32, 0.9]], pasta('vernice', '#33586b'), 12, { x: 5.95, z: 3 });
  }, true);

  // --- molo sulla lingua bassa, verso est
  const [mx, mz, my] = [F.x + 74, F.z + 1, 2.3];
  c.in({ x: mx, y: my, z: mz }, () => {
    c.scatola(16, 5, 5.5, PIETRA, { x: 2, y: -5, z: 0, urto: true });
    for (let i = 0; i < 13; i++) c.scatola(1.78, 0.12, 3, P.legno, { x: 11 + i * 1.84, y: -0.35, senza: '' });
    c.urto(24, 0.2, 3, { x: 22, y: -0.42 });
    for (let i = 0; i < 6; i++) for (const k of [-1.35, 1.35]) c.tubo([10.6 + i * 4.6, -14, k], [10.6 + i * 4.6, i % 2 ? 0.6 : -0.3, k], 0.16, P.legnoScuro, 7, 0.15, true);
    for (const x of [12, 19, 27]) c.tornito([[0.14, 0], [0.12, 0.3], [0.22, 0.36], [0.01, 0.42]], P.scuro, 8, { x, y: -0.24, z: 1.1 });
    lampione(c, luci, 9, -2, 0, 4.2);
    // casse e reti pronte sul molo di pietra
    c.scatola(1.1, 0.8, 0.9, P.legno, { x: 1.5, z: -1.8, giro: 0.2 });
    c.scatola(0.9, 0.7, 0.9, P.legnoScuro, { x: 2.8, z: -1.6, giro: -0.3 });
    c.tornito([[0.7, 0], [0.75, 0.25], [0.4, 0.5], [0.01, 0.55]], pasta('vernice', '#2c6b6a'), 9, { x: 5, z: 1.7 });
  }, true);
  luci.push({ x: mx + 34, y: my + 1, z: mz, colore: '#4dff7a', grande: 0.8, giorno: true });

  // --- deposito carburante e pompa accanto alla piazzola
  c.in({ x: F.x + 8, y: quota(F.x + 8, F.z + 29) - 0.1, z: F.z + 29 }, () => {
    c.scatola(11, 0.3, 6, P.cementoScuro, { urto: true });
    c.in({ y: 0.25 }, () => serbatoio(c, 7, 1.15, P.bianco, P.rosso));
    c.scatola(1, 1.6, 0.7, P.rosso, { x: -4.4, y: 0.3, z: 2 });
    c.tubo([-4.4, 1.5, 2.2], [-3.6, 0.5, 2.7], 0.04, P.gomma, 5);
  }, true);
  lampione(c, luci, F.x + 1, F.z + 27, Math.PI, 5, quota(F.x + 1, F.z + 27));
  // generatore e antenna radio
  c.in({ x: F.x - 24, y: quota(F.x - 24, F.z + 24), z: F.z + 24, giro: 0.6 }, () => {
    c.scatola(4.2, 2.6, 3, CALCE, { y: -0.3, urto: true });
    c.scatola(4.7, 0.18, 3.5, P.cementoScuro, { y: 2.3, senza: '' });
    facciata(c, 4.2, 3, 's', () => porta(c, 0, 1, 2, P.verde));
    c.tubo([3, 0, 0], [3, 9, 0], 0.07, P.bianco, 5, 0.03);
    for (const [x, z] of [[1.2, 1.4], [5, 1], [3, -2.2]] as const) c.tubo([3, 8, 0], [x, 0, z], 0.012, P.scuro, 3);
  }, true);

  // --- sentieri di lastre
  const passi = pasta('pietra', '#b7ad98');
  const sentiero = (punti: [number, number][]) => terra.nastro(fitta(punti, 2.5), 1.9, quota, 0.05, passi, 0, 2);
  sentiero([[F.x - 15, F.z + 1], [F.x - 34, F.z + 6], [F.x - 50, F.z + 2], [F.x - 57, F.z + 3]]);
  sentiero([[F.x + 5, F.z + 15], [F.x + 6, F.z + 22], [F.x + 5, F.z + 26]]);
  sentiero([[F.x + 14, F.z + 6], [F.x + 24, F.z + 12], [F.x + 34, F.z + 24], [F.x + 40, F.z + 24]]);
  sentiero([[F.x + 48, F.z + 20], [F.x + 56, F.z + 10], [F.x + 66, F.z + 3], [F.x + 74, F.z + 1]]);
  sentiero([[F.x - 14, F.z + 8], [F.x - 20, F.z + 18], [F.x - 22, F.z + 21]]);

  // --- scogli che spuntano attorno alla riva, scuri e verdi d'alghe vicino all'acqua
  for (let i = 0; i < 300; i++) {
    const a = (i / 300) * 6.2832;
    let r = 40;
    while (r < 170 && quota(F.x + Math.cos(a) * r, F.z + Math.sin(a) * r) > 0) r += 1.5;
    const quanti = 1 + Math.floor(caso() ** 1.6 * 4);
    for (let k = 0; k < quanti; k++) {
      const q = r + (caso() - 0.35) * 9;
      const [x, z] = [F.x + Math.cos(a) * q + (caso() - 0.5) * 4, F.z + Math.sin(a) * q + (caso() - 0.5) * 4];
      const y = Math.max(-2.6, quota(x, z));
      if (y > 1.5 || Math.hypot(x - mx - 18, z - mz) < 22) continue;
      const g = 0.7 + caso() ** 2.2 * 3.6;
      c.masso([x, y + g * 0.12, z], g, caso() * 6.28);
      if (g > 2) c.urtoTondo(g * 0.8, g * 0.9, { x, y: y - g * 0.1, z });
    }
  }
  return { muri: c, terra, maniche: [[F.x - 27, quota(F.x - 27, F.z - 12), F.z - 12]] };
}

/** Lanterna del faro: due fasci che girano e si vedono nella foschia, solo di notte. */
export class Fascio {
  readonly gruppo = new THREE.Group();

  constructor(notte: THREE.UniformNode<'float', number>) {
    const lungo = 420;
    const g = new THREE.CylinderGeometry(1, 0.012, 1, 24, 12, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
    const forza = uniform(0.11);
    const m = new THREE.MeshBasicNodeMaterial({ name: 'fascio', transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false });
    m.colorNode = Fn(() => {
      // più denso lungo l'asse e vicino alla lampada; da dentro il fascio non abbaglia
      const t = positionLocal.z;
      const v = positionWorld.sub(cameraPosition).normalize();
      const n = attribute<'vec3'>('normal', 'vec3');
      const taglio = n.x.mul(v.x).add(n.y.mul(v.y)).abs();
      return vec3(1, 0.93, 0.76).mul(t.oneMinus().pow(1.6)).mul(smoothstep(0, 0.02, t)).mul(taglio.mul(0.8).add(0.2)).mul(forza).mul(notte).mul(smoothstep(4, 40, positionWorld.distance(cameraPosition)));
    })();
    for (const verso of [0, Math.PI]) {
      const o = new THREE.Mesh(g, m);
      o.scale.set(13, 13, lungo);
      o.rotation.y = verso;
      o.renderOrder = 5;
      this.gruppo.add(o);
    }
    this.gruppo.position.set(FARO.x, FARO.base + FARO.lanterna, FARO.z);
    this.gruppo.name = 'fascio';
  }

  aggiorna(giro: number, notte: number): void {
    this.gruppo.visible = notte > 0.02;
    this.gruppo.rotation.y = giro;
  }
}
