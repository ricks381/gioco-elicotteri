import { Cantiere, dado, pasta, type V3 } from './cantiere';
import { facciata, finestra, lampione, P, porta } from './edifici';
import { LUOGHI } from './luoghi';
import type { Luce } from './luci';
import { aereoCargo, berlina, camion, furgone } from './mezzi';
import type { Rilievo } from './rilievo';

const PIETRA = pasta('pietra', '#9c9486');

/** Rifugio di montagna: casa in pietra accanto a uno spiazzo piccolo e inclinato. */
export function rifugio(luci: Luce[], rilievo: Rilievo): Cantiere {
  const caso = dado(850);
  const quota = (x: number, z: number) => rilievo.altezza(x, z);
  const c = new Cantiere();
  const { x: X, z: Z } = LUOGHI.rifugio;
  const tetto = pasta('pietra', '#6a6a68');
  c.in({ x: X + 15.5, y: quota(X + 15.5, Z - 22) - 0.3, z: Z - 22, giro: -0.61 }, () => {
    const [l, p, a] = [14, 8.4, 5.7];
    c.scatola(l, a + 5, p, PIETRA, { y: -5, senza: 'sa', urto: true });
    c.in({ y: a }, () => c.capanna(l, p, 3.3, 0.8, tetto, P.legno, 0.22));
    c.urto(l, 2.4, p * 0.6, { y: a });
    c.scatola(1, 3.4, 1, PIETRA, { x: 4.4, y: a + 1.2, z: -1 });
    const imposte = pasta('legno', '#8a2f22');
    for (const lato of ['s', 'n', 'e', 'o'] as const) facciata(c, l, p, lato, (largo) => {
      if (lato === 's') porta(c, -1, 1.2, 2.2, P.legnoScuro, P.legno);
      for (const [x, y] of lato === 's' ? [[-5, 1], [1.9, 1], [4.9, 1], [-5, 3.7], [-1, 3.7], [1.9, 3.7], [4.9, 3.7]] : largo > 10 ? [[-4, 3.7], [0, 3.7], [4, 3.7]] : [[-1.8, 1], [1.8, 1], [0, 3.7], [0, 6]]) finestra(c, x!, y!, 0.85, y === 6 ? 0.9 : 1.15, P.legno, caso() < 0.7 ? 0.9 : 0, imposte);
    });
    // terrazza di legno con tavoli, legnaia, bandiera, serbatoio dell'acqua
    c.scatola(15, 0.2, 3.6, P.legno, { y: -0.1, z: p / 2 + 1.8, senza: '' });
    for (let x = -7; x <= 7; x += 2.8) c.scatola(0.14, 2.6, 0.14, P.legnoScuro, { x, y: -2.7, z: p / 2 + 3.5 });
    c.urto(15, 0.2, 3.6, { y: -0.1, z: p / 2 + 1.8 });
    for (const x of [-5, 3.4]) {
      c.scatola(1.9, 0.07, 0.8, P.legno, { x, y: 0.82, z: p / 2 + 2, senza: '' });
      for (const k of [-0.75, 0.75]) c.scatola(1.9, 0.06, 0.3, P.legno, { x, y: 0.52, z: p / 2 + 2 + k, senza: '' });
      for (const k of [-0.7, 0.7]) c.scatola(0.1, 0.75, 1.4, P.legnoScuro, { x: x + k, y: 0.1, z: p / 2 + 2 });
    }
    for (let i = 0; i < 30; i++) c.tubo([-l / 2 - 1.1, 0.2 + Math.floor(i / 10) * 0.3, -2 + (i % 10) * 0.32], [-l / 2 - 0.1, 0.2 + Math.floor(i / 10) * 0.3, -2 + (i % 10) * 0.32], 0.15, P.legnoScuro, 6, 0.15, true);
    c.tubo([7.6, -3, p / 2 + 3], [7.6, 6.5, p / 2 + 3], 0.06, P.bianco, 6, 0.04);
    for (const [i, col] of ['#2f7a45', '#e8e6df', '#b5302a'].entries()) c.scatola(0.5, 1, 0.02, pasta('vernice', col), { x: 7.9 + i * 0.5, y: 5.4, z: p / 2 + 3, senza: '' });
    c.tornito([[1.1, -1], [1.1, 1.7], [0.9, 1.9], [0.01, 2]], P.verde, 14, { x: l / 2 + 2.2, z: -2 });
    c.scatola(0.5, 0.4, 0.25, P.scuro, { x: 0.5, y: 2.6, z: p / 2 + 0.2, senza: '' });
    const q = c.punto(0.5, 2.7, p / 2 + 0.4);
    luci.push({ x: q.x, y: q.y, z: q.z, colore: '#ffc77a', grande: 1.6 });
  }, true);
  // cerchio di sassi dipinti attorno allo spiazzo
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * 6.2832;
    const [x, z] = [X + Math.cos(a) * 15.5, Z + Math.sin(a) * 15.5];
    c.tornito([[0.34, -0.2], [0.36, 0.08], [0.2, 0.24], [0.01, 0.28]], i % 2 ? P.bianco : P.rosso, 7, { x, y: quota(x, z), z });
  }
  return c;
}

/** Croce e ripetitore sulla vetta. */
export function vetta(luci: Luce[], rilievo: Rilievo): Cantiere {
  const c = new Cantiere();
  let [x, z, y] = [0, 0, -1];
  // la cima vera: il punto più alto della griglia
  for (let i = 0; i < rilievo.griglia.length; i++) if (rilievo.griglia[i]! > y) {
    y = rilievo.griglia[i]!;
    x = (i % (rilievo.celle + 1)) * rilievo.passo - rilievo.lato / 2;
    z = Math.floor(i / (rilievo.celle + 1)) * rilievo.passo - rilievo.lato / 2;
  }
  c.in({ x, y, z }, () => {
    c.scatola(2.2, 1.6, 2.2, PIETRA, { y: -1 });
    c.tubo([0, 0.4, 0], [0, 7.4, 0], 0.13, P.acciaio, 6);
    c.tubo([-1.8, 5.4, 0], [1.8, 5.4, 0], 0.11, P.acciaio, 6);
    for (const k of [-1, 1]) for (const w of [-1, 1]) c.tubo([0, 5, 0], [k * 4, -2.5, w * 4], 0.015, P.scuro, 3);
    c.urtoTondo(0.3, 7.5);
    luci.push({ x, y: y + 7.7, z, colore: '#ff2a1a', grande: 1.4, lampeggia: 1.8, giorno: true });
  }, true);
  return c;
}

/** Segheria ai piedi del bosco: tettoia aperta con la sega, cataste, assi, baracca. */
export function segheria(luci: Luce[], rilievo: Rilievo): Cantiere {
  const caso = dado(1650);
  const quota = (x: number, z: number) => rilievo.altezza(x, z);
  const c = new Cantiere();
  const { x: X, z: Z } = LUOGHI.segheria;
  const corteccia = pasta('legno', '#6b4f38');
  const taglio = pasta('legno', '#c9a274');
  const tronco = (x: number, y: number, z: number, l: number, r: number) => {
    c.tubo([x - l / 2, y, z], [x + l / 2, y, z], r, corteccia, 9, r * 0.92);
    for (const k of [-1, 1]) c.tubo([x + k * (l / 2), y, z], [x + k * (l / 2 + 0.01), y, z], r * 0.95, taglio, 9, r * 0.92, true);
  };
  c.in({ x: X - 20, y: quota(X - 20, Z + 14) + 0.1, z: Z + 14 }, () => {
    const [l, p, a] = [26, 12, 5];
    for (let x = -l / 2 + 0.4; x <= l / 2; x += (l - 0.8) / 5) for (const z of [-p / 2 + 0.3, p / 2 - 0.3]) c.scatola(0.32, a + 1.5, 0.32, P.legnoScuro, { x, y: -1.5, z, urto: true });
    c.in({ y: a }, () => c.capanna(l, p, 2.4, 0.9, pasta('lamiera', '#7c4a36'), P.legno, 0.14));
    c.urto(l + 1.6, 1.6, p, { y: a });
    c.scatola(l, 2.6, 0.12, P.legno, { z: -p / 2, y: 0 });
    // banco con la sega e il tronco in lavorazione
    c.scatola(16, 0.9, 1.1, P.verde, { x: -1 });
    tronco(-3, 1.35, 0, 7, 0.36);
    c.storto([2.2, 1.1, 0], [0, 0, Math.PI / 2], () => c.tornito([[0.01, -0.02], [0.75, -0.015], [0.75, 0.015], [0.01, 0.02]], P.acciaio, 22));
    c.scatola(1.4, 1.5, 1, P.giallo, { x: 5.4, z: 1.2 });
    for (let i = 0; i < 4; i++) c.scatola(3.2, 0.9, 1.1, taglio, { x: 9.6, y: (i % 2) * 0.95, z: i < 2 ? -3 : 2.8 });
  }, true);
  // cataste di tronchi
  for (const [dx, dz, l, n, g] of [[16, -4, 7, 6, 0.1], [17, 6, 8.5, 5, 0.05], [-14, -16, 6.5, 6, -0.1], [2, -22, 8, 7, 0]] as const) {
    c.in({ x: X + dx, y: quota(X + dx, Z + dz) + 0.05, z: Z + dz, giro: g }, () => {
      for (let i = 0; i < n; i++) for (let j = 0; j < n - i; j++) tronco((caso() - 0.5) * 0.5, 0.3 + i * 0.52, (j - (n - i - 1) / 2) * 0.62, l + (caso() - 0.5) * 0.6, 0.27 + caso() * 0.05);
      c.urto(l, n * 0.45, n * 0.6);
    }, true);
  }
  // assi accatastate ad asciugare
  for (let i = 0; i < 5; i++) {
    const [x, z] = [X - 38 + i * 5.4, Z + 31];
    c.in({ x, y: quota(x, z), z, giro: 0.02 * i }, () => {
      for (let k = 0; k < 9; k++) c.scatola(4, 0.14, 1.3, taglio, { y: 0.15 + k * 0.19, senza: '' });
      c.urto(4, 1.9, 1.3);
    }, true);
  }
  // baracca, segatura, camion
  c.in({ x: X - 44, y: quota(X - 44, Z + 6), z: Z + 6, giro: 0.15 }, () => {
    c.scatola(6, 4, 4.4, P.legno, { y: -1, senza: 'sa', urto: true });
    c.in({ y: 3 }, () => c.capanna(6, 4.4, 1.2, 0.5, pasta('lamiera', '#6a6f6c'), P.legno));
    facciata(c, 6, 4.4, 's', () => {
      porta(c, -1.4, 1, 2.1, P.verde, P.legnoScuro);
      finestra(c, 1.3, 1, 1.3, 1, P.legnoScuro, 0.8);
    });
  }, true);
  const s = [X - 2, Z + 12] as const;
  c.tornito([[3.4, -0.4], [2.4, 0.9], [1.1, 1.9], [0.01, 2.2]], pasta('intonaco', '#c8a066'), 14, { x: s[0], y: quota(...s), z: s[1] });
  c.in({ x: X + 24, y: quota(X + 24, Z + 27), z: Z + 27, giro: 1.45 }, () => (camion(c, pasta('vernice', '#7a2f22'), pasta('vernice', '#6b5a3c')), c.urto(2.5, 3.4, 8.4)), true);
  lampione(c, luci, X - 34, Z + 22, 2.6, 6, quota(X - 34, Z + 22));
  lampione(c, luci, X + 6, Z + 22, 3.4, 6, quota(X + 6, Z + 22));
  return c;
}

const RUGGINE = pasta('lamiera', '#8a4f30');
const SBIADITO = pasta('vernice', '#a3977f');

/** Deserto: aereo abbandonato mezzo sepolto, camion arrugginiti, forte in rovina e un accampamento. */
export function deserto(luci: Luce[], rilievo: Rilievo): Cantiere {
  const caso = dado(3500);
  const quota = (x: number, z: number) => rilievo.altezza(x, z);
  const c = new Cantiere();
  const { x: X, z: Z } = LUOGHI.deserto;
  // aereo da trasporto: stesso velivolo dell'aeroporto, sbiadito e piantato nella sabbia
  const relitto = new Cantiere();
  aereoCargo(relitto);
  c.storto([X - 92, quota(X - 92, Z + 45) - 1.6, Z + 45], [0.05, 0.9, -0.13], () => c.innesta(relitto, SBIADITO, 0.75));
  c.urto(5, 5, 25, { x: X - 92, y: quota(X - 92, Z + 45) - 1, z: Z + 45, giro: 0.9 });
  for (const [dx, dz, giro, che] of [[42, -46, 0.4, 0], [55, -34, 2.1, 0], [30, 66, 1.1, 1], [-160, 20, 0.2, 1], [120, 95, 2.6, 0]] as const) {
    const m = new Cantiere();
    if (che) (caso() < 0.5 ? berlina : furgone)(m, RUGGINE);
    else camion(m, RUGGINE, SBIADITO);
    const [x, z] = [X + dx, Z + dz];
    c.storto([x, quota(x, z) - 0.5, z], [(caso() - 0.5) * 0.2, giro, (caso() - 0.5) * 0.3], () => c.innesta(m, RUGGINE, 0.6));
    c.urto(che ? 1.9 : 2.5, che ? 1.2 : 2.6, che ? 4.3 : 8.2, { x, y: quota(x, z) - 0.4, z, giro });
  }
  // forte di terra: mura spezzate e torri d'angolo
  const fango = pasta('intonaco', '#b98f5e');
  const [fx, fz, lato] = [X - 35, Z - 95, 44];
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    for (let j = 0; j < 9; j++) {
      const k = (j - 4) * (lato / 9);
      if (i === 0 && j === 4) continue;
      const [x, z] = [fx + Math.sin(a) * (lato / 2) + Math.cos(a) * k, fz + Math.cos(a) * (lato / 2) - Math.sin(a) * k];
      const alto = 2 + caso() * 3.6;
      const y = quota(x, z);
      c.in({ x, y: y - 1.6, z, giro: a }, () => {
        // cresta rotta: ogni tratto ha due altezze diverse
        const [h1, h2, w] = [alto + 1.6, alto + 1.6 - caso() * 1.4, lato / 18 + 0.02];
        c.faccia([[-w, 0, 0.55], [w, 0, 0.55], [w, h2, 0.4], [-w, h1, 0.4]], fango);
        c.faccia([[w, 0, -0.55], [-w, 0, -0.55], [-w, h1, -0.4], [w, h2, -0.4]], fango);
        c.faccia([[-w, h1, 0.4], [w, h2, 0.4], [w, h2, -0.4], [-w, h1, -0.4]], fango);
        c.faccia([[w, 0, 0.55], [w, 0, -0.55], [w, h2, -0.4], [w, h2, 0.4]], fango);
        c.faccia([[-w, 0, -0.55], [-w, 0, 0.55], [-w, h1, 0.4], [-w, h1, -0.4]], fango);
        c.urto(w * 2, Math.min(h1, h2), 1);
      }, true);
    }
    const [tx, tz] = [fx + (i < 2 ? 1 : -1) * (lato / 2), fz + (i % 3 ? 1 : -1) * (lato / 2)];
    const alta = i === 2 ? 3.4 : 6.5 + caso() * 1.5;
    c.tornito([[3.6, -2], [3.3, 1], [2.9, alta], [2.3, alta], [2.3, alta - 1]], fango, 14, { x: tx, y: quota(tx, tz), z: tz });
    c.urtoTondo(3, alta, { x: tx, y: quota(tx, tz), z: tz });
  }
  // accampamento sulla pista: tende, casse, taniche, antenna
  for (const [dx, dz, g] of [[44, 24, 0.3], [56, 20, 0.2], [68, 26, 0.5]] as const) {
    const [x, z] = [X + dx, Z + dz];
    const tela = pasta('vernice', '#a08d64');
    c.in({ x, y: quota(x, z) - 0.1, z, giro: g }, () => {
      const [w, l, h, b] = [2.6, 3.4, 2.7, 1.3];
      for (const k of [-1, 1]) {
        const m = (q: V3[]) => (k > 0 ? q : [...q].reverse());
        c.faccia(m([[k * w, 0, l], [k * w, 0, -l], [k * w, b, -l], [k * w, b, l]]), tela);
        c.faccia(m([[k * w, b, l], [k * w, b, -l], [0, h, -l], [0, h, l]]), tela);
      }
      c.faccia([[w, 0, -l], [-w, 0, -l], [-w, b, -l], [0, h, -l], [w, b, -l]], tela);
      c.faccia([[-w, 0, l], [-0.7, 0, l], [-0.5, 2, l], [0, h, l], [-w, b, l]], tela);
      c.faccia([[0.7, 0, l], [w, 0, l], [w, b, l], [0, h, l], [0.5, 2, l]], tela);
      c.faccia([[-0.8, 0, l - 0.15], [0.8, 0, l - 0.15], [0.6, 2.2, l - 0.15], [-0.6, 2.2, l - 0.15]], P.scuro);
      c.urto(w * 2, 2.2, l * 2);
    }, true);
  }
  c.in({ x: X + 50, y: quota(X + 50, Z + 34), z: Z + 34 }, () => {
    for (let i = 0; i < 7; i++) c.scatola(0.9, 0.6, 0.7, i % 2 ? P.verde : P.legno, { x: (i % 4) * 1.1, z: Math.floor(i / 4) * 0.9, y: 0, giro: caso() * 0.3 });
    for (let i = 0; i < 6; i++) c.tornito([[0.3, 0], [0.3, 0.88], [0.01, 0.9]], i % 2 ? P.rosso : P.verde, 10, { x: 6 + (i % 3) * 0.75, z: Math.floor(i / 3) * 0.75 });
    c.tubo([10, 0, 0], [10, 11, 0], 0.07, P.grigio, 5, 0.03);
    for (const [x, z] of [[7, 2], [13, 1.5], [10, -3.2]] as const) c.tubo([10, 9.5, 0], [x, 0, z], 0.012, P.scuro, 3);
  }, true);
  lampione(c, luci, X + 60, Z + 32, 0.5, 5, quota(X + 60, Z + 32));
  return c;
}
