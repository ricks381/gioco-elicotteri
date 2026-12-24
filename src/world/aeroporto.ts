import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { Cantiere, dado, pasta, type Pasta, type V3 } from './cantiere';
import { facciata, finestrature, hangar, lampione, P, palazzina, piazzolaH, porta, serbatoio } from './edifici';
import { TRICOLORE } from './fuorimano';
import { BASE, LUOGHI } from './luoghi';
import type { Luce } from './luci';
import { aereoCargo, aereoPiccolo, autobotte, berlina, camion, carrello, furgone, pompieri, trattorino, utilitaria } from './mezzi';

/** Colori delle auto parcheggiate. */
export const AUTO: readonly Pasta[] = ['#c9ccce', '#2e3236', '#7d1f1c', '#1f3d63', '#e6e4dd', '#5b6468', '#8b8571', '#31523f'].map((c) => pasta('vernice', c));

const Y = BASE.y;
/** Altezza dell'asfalto sul prato. */
const SU = 0.05;

/** Cifre della pista fatte di tratti: [x0, y0, x1, y1] in un rettangolo 3 × 9 metri. */
const CIFRE: Record<string, readonly (readonly [number, number, number, number])[]> = {
  '1': [[1.1, 0, 1.9, 9]],
  '8': [[0, 0, 0.8, 9], [2.2, 0, 3, 9], [0.8, 0, 2.2, 0.9], [0.8, 4.05, 2.2, 4.95], [0.8, 8.1, 2.2, 9]],
  '3': [[2.2, 0, 3, 9], [0, 0, 2.2, 0.9], [0.4, 4.05, 2.2, 4.95], [0, 8.1, 2.2, 9]],
  '6': [[0, 0, 0.8, 9], [2.2, 0, 3, 4.95], [0.8, 0, 2.2, 0.9], [0.8, 4.05, 2.2, 4.95], [0.8, 8.1, 3, 9]],
};

/** Pezzo di suolo visto dall'alto: ovest, nord, est, sud. */
export type Riquadro = [x0: number, z0: number, x1: number, z1: number];

/** Pista, rullaggi, piazzole, hangar, torre, caserma, carburante, recinzione, mezzi e aerei fermi. */
export function aeroporto(luci: Luce[]): { terra: Cantiere; muri: Cantiere; maniche: V3[]; radar: V3; asfalti: Riquadro[] } {
  const terra = new Cantiere();
  const muri = new Cantiere();
  const caso = dado(18);
  /** Rullaggi e piazzali, per la mappa. */
  const asfalti: Riquadro[] = [];
  const { pista } = LUOGHI;
  const [z0, z1] = [pista.z - pista.lunga / 2, pista.z + pista.lunga / 2];
  const largo = pista.larga;

  terra.in({ y: Y }, () => {
    // --- pista: strisce larghe pochi metri, più scure dove frenano le ruote
    const colonne = [-26, -22.5, -11, -7.5, -5, -2.5, 0, 2.5, 5, 7.5, 11, 22.5, 26];
    for (let z = z0; z < z1; z += 25) {
      const f = Math.min(z - z0, z1 - z) / 25;
      const gomme = Math.exp(-(((f - 14) / 7) ** 2)) * 0.5 + 0.08;
      colonne.slice(0, -1).forEach((x, i) => {
        const x2 = colonne[i + 1]!;
        const m = Math.abs((x + x2) / 2);
        const nero = m > 2 && m < 8 ? gomme : gomme * 0.35;
        const k = (m > 22.5 ? 0.62 : 0.86) * (1 - nero * (0.8 + caso() * 0.4)) * (0.96 + caso() * 0.08);
        terra.lastra(pista.x + x, z, pista.x + x2, z + 25, SU, { strato: P.asfaltoVecchio.strato, rgb: [118 * k, 117 * k, 115 * k] });
      });
    }
    const h = SU + 0.015;
    const segno = (x: number, z: number, l: number, p: number, c: Pasta = P.segno) => terra.lastra(pista.x + x - l / 2, z - p / 2, pista.x + x + l / 2, z + p / 2, h, c);
    for (const k of [-1, 1]) segno(k * (largo / 2 - 1), pista.z, 0.9, pista.lunga - 4);
    for (let z = z0 + 90; z < z1 - 80; z += 60) segno(0, z, 0.9, 30);
    for (const [bordo, verso, numero] of [[z1, -1, '36'], [z0, 1, '18']] as const) {
      for (let i = 0; i < 6; i++) for (const k of [-1, 1]) segno(k * (3 + i * 3.3), bordo + verso * 21, 1.8, 30);
      // zone di contatto
      for (const [d, n] of [[150, 3], [300, 1], [450, 2]] as const) for (let i = 0; i < n; i++) for (const k of [-1, 1]) segno(k * (9.5 + i * 3.2), bordo + verso * d, n === 1 ? 5 : 1.8, n === 1 ? 45 : 22.5);
      [...numero].forEach((cifra, i) => {
        for (const [a, b, d, e] of CIFRE[cifra]!) {
          // si legge arrivando dalla testata
          const x = (q: number) => pista.x - verso * ((i - 0.5) * 5 + (q - 1.5));
          const z = (q: number) => bordo + verso * (52 + q);
          terra.lastra(Math.min(x(a), x(d)), Math.min(z(b), z(e)), Math.max(x(a), x(d)), Math.max(z(b), z(e)), h, P.segno);
        }
      });
      // luci di soglia, di fine pista e di avvicinamento
      for (let x = -21; x <= 21; x += 3) luci.push({ x: pista.x + x, y: Y + 0.3, z: bordo - verso * 1.5, colore: '#4dff7a', grande: 0.7, giorno: true });
      for (let i = 1; i <= 4; i++) {
        const z = bordo - verso * i * 26;
        const y = Y + 0.6;
        for (let x = -6; x <= 6; x += 3) luci.push({ x: pista.x + x, y, z, colore: '#fff4dc', grande: 0.8, giorno: true });
        luci.push({ x: pista.x, y: y + 0.2, z: z + verso * 13, colore: '#ffffff', grande: 1.4, lampeggia: 5, giorno: true });
        muri.scatola(14, 0.35, 0.25, P.giallo, { x: pista.x, y: Y + 0.15, z });
      }
      // PAPI: quattro lampade bianche e rosse accanto alla pista
      for (let i = 0; i < 4; i++) {
        const [x, z] = [pista.x - 31 - i * 5, bordo + verso * 300];
        muri.scatola(1.2, 0.5, 0.9, P.arancio, { x, y: Y + 0.25, z });
        luci.push({ x, y: Y + 0.6, z: z - verso * 0.5, colore: i < 2 ? '#ffffff' : '#ff2a1a', grande: 0.9, giorno: true });
      }
    }
    for (let z = z0; z <= z1; z += 60) {
      const vicinoFine = Math.min(z - z0, z1 - z) < 600;
      for (const k of [-1, 1]) {
        muri.tornito([[0.09, 0], [0.09, 0.22], [0.001, 0.3]], P.bianco, 6, { x: pista.x + k * (largo / 2 + 1.5), y: Y, z });
        luci.push({ x: pista.x + k * (largo / 2 + 1.5), y: Y + 0.32, z, colore: vicinoFine ? '#ffe2a0' : '#ffffff', grande: 0.6, giorno: true });
      }
    }

    // --- rullaggi e piazzali
    const asfalto = P.asfalto;
    const rullo = (...r: Riquadro) => {
      asfalti.push(r);
      terra.lastra(...r, SU - 0.01, asfalto);
    };
    const X = 1228;
    for (let z = z0 + 5; z < z1 - 5; z += 95) rullo(X - 9, z, X + 9, Math.min(z + 95, z1 - 5));
    for (const z of [z0 + 15, 1500, BASE.z, 2300, z1 - 15]) {
      rullo(X + 9, z - 9, pista.x - 26, z + 9);
      for (const k of [-1, 1]) terra.faccia(k > 0 ? [[X + 9, SU - 0.01, z + 9], [X + 9, SU - 0.01, z + 23], [X + 23, SU - 0.01, z + 9]] : [[X + 9, SU - 0.01, z - 9], [X + 23, SU - 0.01, z - 9], [X + 9, SU - 0.01, z - 23]], asfalto);
      terra.lastra(X + 0.15, z - 0.12, pista.x - 40, z + 0.12, h, P.segnoGiallo);
      // attesa prima della pista
      for (const q of [0, 0.5]) terra.lastra(pista.x - 40 + q, z - 8.6, pista.x - 39.8 + q, z + 8.6, h, P.segnoGiallo);
      for (const k of [-1, 1]) {
        muri.scatola(2.2, 0.9, 0.18, P.scuro, { x: pista.x - 40, y: Y + 0.15, z: z + k * 11.5 });
        muri.faccia([[pista.x - 41, Y + 0.25, z + k * 11.5 + 0.1], [pista.x - 39, Y + 0.25, z + k * 11.5 + 0.1], [pista.x - 39, Y + 0.95, z + k * 11.5 + 0.1], [pista.x - 41, Y + 0.95, z + k * 11.5 + 0.1]], P.rosso);
      }
    }
    terra.lastra(X - 0.12, z0 + 10, X + 0.12, z1 - 10, h, P.segnoGiallo);
    for (let z = z0 + 30; z < z1; z += 45) for (const k of [-1, 1]) luci.push({ x: X + k * 9.6, y: Y + 0.2, z, colore: '#2f6bff', grande: 0.45, giorno: true });

    const cem = P.cemento;
    const piano = (x0: number, za: number, x1: number, zb: number) => {
      asfalti.push([x0, za, x1, zb]);
      for (let x = x0; x < x1 - 0.1; x += 12) for (let z = za; z < zb - 0.1; z += 12) {
        const k = 0.93 + caso() * 0.12;
        terra.lastra(x, z, Math.min(x + 12, x1), Math.min(z + 12, zb), SU, { strato: cem.strato, rgb: [cem.rgb[0] * k, cem.rgb[1] * k, cem.rgb[2] * k] });
      }
    };
    const { lunghezza, larghezza } = CONFIG.piazzale;
    const [est, nord, sud] = [BASE.x + lunghezza / 2, BASE.z - larghezza / 2, BASE.z + larghezza / 2];
    asfalti.push([BASE.x - lunghezza / 2, nord, est, sud]);
    piano(est, BASE.z - 22, X - 9, BASE.z + 22);
    piano(1050, nord - 13, 1178, nord);
    // sosta degli aerei grandi, a nord degli hangar
    piano(1120, 1680, X - 9, 1782);
    terra.lastra(1172, 1735 - 0.1, X, 1735 + 0.1, h, P.segnoGiallo);
    // sei piazzole
    piano(1056, sud + 14, 1204, sud + 110);
    rullo(1204, sud + 52, X - 9, sud + 72);
    for (let i = 0; i < 6; i++) {
      const [x, z] = [1082 + (i % 3) * 48, sud + 37 + Math.floor(i / 3) * 48];
      terra.in({ x, z }, () => piazzolaH(terra, luci, 13, SU + 0.004, P.piazzola));
    }
    // strada d'ingresso, parcheggio e strada di servizio
    const ingresso = 2020;
    rullo(903, ingresso - 3.7, 1000, ingresso + 3.7);
    rullo(993, 1800, 1000, 2098);
    // slarghi in fondo, dove i mezzi di servizio tornano indietro
    for (const z of [1800, 2086]) rullo(986, z, 1008, z + 12);
    rullo(1000, nord - 11, 1050, nord - 4);
    rullo(1000, 1828.6, 1034.5, 1848);
    rullo(1000, BASE.z - 3.5, BASE.x - lunghezza / 2, BASE.z + 3.5);
    rullo(948, 1925, 993, 1995);
    for (let i = 0; i <= 13; i++) for (const z of [1928, 1984]) terra.lastra(951 + i * 3, z, 951.12 + i * 3, z + 5.2, h, P.segno);
    for (let z = 1803; z < 2095; z += 8) terra.lastra(996.4, z, 996.55, z + 3, h, P.segno);
  });

  muri.in({ y: Y }, () => {
    // --- tre hangar: quello a ovest basta per il Chinook con i rotori in moto
    const verde = pasta('lamiera', '#5f6b5a');
    const chiaro = pasta('lamiera', '#9ca29c');
    const front = BASE.z - CONFIG.piazzale.larghezza / 2 - 13;
    muri.in({ x: 1072, z: front - 19 }, () => hangar(muri, luci, 42, 15, 38, chiaro, P.lamieraScura, 34, 10.5), true);
    muri.in({ x: 1115, z: front - 15 }, () => hangar(muri, luci, 32, 12, 30, verde, P.lamieraScura, 25, 8.4), true);
    muri.in({ x: 1155, z: front - 15 }, () => hangar(muri, luci, 32, 12, 30, verde, P.lamieraScura, 25, 8.4), true);
    muri.in({ x: 1150, y: 0.1, z: front - 17, giro: -0.4 }, () => {
      aereoPiccolo(muri, P.bianco, pasta('vernice', '#1f4f8a'));
      muri.urto(10, 2.6, 7);
    });

    // --- torre di controllo
    muri.in({ x: 1020, z: 1868 }, () => {
      const muro = pasta('intonaco', '#e4e0d4');
      muri.scatola(7, 19, 7, muro, { urto: true });
      for (const lato of ['s', 'e', 'n', 'o'] as const) facciata(muri, 7, 7, lato, () => {
        for (let i = 0; i < 5; i++) finestrature(muri, 7, [2 + i * 3.4], 2.4, 1, 1.5, P.scuro, caso);
        muri.scatola(0.5, 19, 0.25, P.cemento, { x: -3.3 });
        muri.scatola(0.5, 19, 0.25, P.cemento, { x: 3.3 });
      });
      muri.scatola(10, 0.5, 10, P.cemento, { y: 19, senza: '' });
      const ott = (r: number, y: number, g = 0): V3[] => Array.from({ length: 8 }, (_, i): V3 => {
        const a = ((i + 0.5) / 8) * 2 * Math.PI + g;
        return [Math.cos(a) * r, y, -Math.sin(a) * r];
      });
      const [a, b, d, e] = [ott(4, 19.5), ott(4.05, 20.4), ott(4.75, 23), ott(5.2, 23.05)];
      for (let i = 0; i < 8; i++) {
        const j = (i + 1) % 8;
        muri.faccia([a[i]!, a[j]!, b[j]!, b[i]!], P.bianco);
        muri.faccia([b[i]!, b[j]!, d[j]!, d[i]!], { strato: pasta('finestra').strato, rgb: [110, 0, 0] });
        muri.tubo(b[i]!, d[i]!, 0.07, P.scuro, 4);
      }
      muri.faccia(e, P.cemento);
      muri.faccia([...e].reverse(), P.cemento);
      muri.scatola(8.4, 0.5, 8.4, P.cemento, { y: 23.05, senza: '', giro: Math.PI / 8 });
      for (const [x, z, h] of [[1.5, 1, 5], [-1.6, -1.2, 7], [2, -2, 4]] as const) muri.tubo([x, 23.5, z], [x, 23.5 + h, z], 0.05, P.bianco, 5, 0.02);
      // ringhiera del ballatoio
      for (let i = 0; i < 8; i++) {
        const [r, s] = [ott(5.4, 20.55)[i]!, ott(5.4, 20.55)[(i + 1) % 8]!];
        muri.tubo(r, s, 0.035, P.bianco, 4);
        muri.tubo([r[0], 19.5, r[2]], r, 0.03, P.bianco, 4);
      }
      muri.urto(10, 5, 10, { y: 19 });
      luci.push({ x: 1018.4, y: Y + 30.7, z: 1866.8, colore: '#ff2a1a', grande: 1.6, lampeggia: 2.2, giorno: true });
    }, true);
    // aerostazione e uffici
    muri.in({ x: 1013, z: 1903, giro: -Math.PI / 2 }, () => {
      palazzina(muri, 34, 7.4, 13, pasta('intonaco', '#ece4d0'), P.scuro, caso, 2, { s: -4, n: 6 });
      facciata(muri, 34, 13, 's', () => muri.scatola(9, 0.25, 3, P.cemento, { y: 3, z: 1.5, x: -4, senza: '' }));
    }, true);

    // tre aste davanti all'aerostazione
    for (const z of [1893, 1903, 1913]) {
      muri.tubo([1003.5, 0, z], [1003.5, 9, z], 0.07, P.bianco, 6, 0.04);
      muri.bandiera([1003.55, 8.1, z], z === 1903 ? TRICOLORE : ['#1f4f8a', '#e8e6df', '#1f4f8a'], 1.4);
    }

    // --- caserma dei pompieri con le autopompe pronte
    muri.in({ x: 1022, z: 1822, giro: 0 }, () => {
      const muro = pasta('intonaco', '#b9563f');
      muri.scatola(24, 6.4, 13, muro, { senza: 'sa', urto: true });
      muri.lastra(-12, -6.5, 12, 6.5, 6.15, P.cementoScuro);
      for (const lato of ['s', 'n', 'e', 'o'] as const) facciata(muri, 24, 13, lato, (l) => {
        muri.scatola(l + 0.3, 0.4, 0.35, P.cemento, { y: 6.2, z: -0.03, senza: '' });
        if (lato !== 's') finestrature(muri, l, [1.2, 4], 3, 1.4, 1.2, P.bianco, caso);
      });
      facciata(muri, 24, 13, 's', () => {
        for (const x of [-8, -3, 2]) {
          muri.scatola(4.2, 4.3, 0.12, P.bianco, { x, z: 0.02, senza: 's' });
          for (let y = 0.7; y < 4; y += 0.7) muri.scatola(4.2, 0.05, 0.16, P.grigio, { x, y, z: 0.04, senza: 's' });
        }
        porta(muri, 7, 1.2, 2.3, P.scuro);
        finestrature(muri, 24, [4.75], 3, 1.6, 1, P.bianco, caso);
      });
      // torretta per asciugare le manichette
      muri.scatola(3.4, 12, 3.4, muro, { x: 10, z: -4, urto: true, senza: 's' });
      muri.in({ x: 10, y: 12, z: -4 }, () => muri.padiglione(3.4, 3.4, 1.2, 0.35, P.tegole));
    }, true);
    for (const [x, g] of [[1014, 0.03], [1019.5, -0.02]] as const) muri.in({ x, z: 1835.5, giro: Math.PI + g }, () => (pompieri(muri), muri.urto(2.5, 3.2, 9)));

    // --- deposito carburante
    muri.in({ x: 984, z: 2070 }, () => {
      muri.scatola(28, 0.25, 22, P.cementoScuro);
      for (const [x, l, g] of [[-14, 22, 1], [14, 22, 1], [0, 28, 0]] as const) for (const k of g ? [0] : [-11, 11]) muri.scatola(g ? 0.25 : l, 0.9, g ? l : 0.25, P.cemento, { x, z: k, urto: true });
      for (const z of [-6, 0, 6]) muri.in({ y: 0.2, z }, () => serbatoio(muri, 15, 1.6, P.bianco, P.giallo));
      muri.scatola(1.3, 1.8, 0.9, P.rosso, { x: 11.5, z: 3 });
      muri.scatola(1.3, 1.8, 0.9, P.rosso, { x: 11.5, z: -3 });
      for (const z of [-6, 0, 6]) muri.tubo([6, 0.45, z], [11.5, 0.45, z * 0.5], 0.08, P.acciaio, 6);
    }, true);
    muri.in({ x: 1006, z: 2062, giro: 0.1 }, () => (autobotte(muri, P.bianco, P.acciaio), muri.urto(2.5, 2.9, 8.6)));

    // --- mezzi e aerei fermi
    muri.in({ x: 1172, z: 1735, giro: -Math.PI / 2 }, () => {
      aereoCargo(muri);
      muri.urto(4.2, 5, 25, { z: -1 });
      muri.urto(40, 0.7, 4, { y: 4.9, z: -0.7 });
      muri.urto(0.6, 7, 4, { y: 4.8, z: 12.6 });
      muri.urto(16, 0.5, 2.6, { y: 4.7, z: 12.8 });
      for (const x of [-10.2, -5, 5, 10.2]) muri.urto(1.2, 1.3, 6, { x, y: 4.2, z: -2.5 });
    });
    muri.in({ x: 1150, z: 1752, giro: 0.5 }, () => (camion(muri, pasta('vernice', '#54604a'), pasta('vernice', '#4a523c')), muri.urto(2.5, 3.4, 8.4)));
    for (let i = 0; i < 4; i++) muri.in({ x: 1161 + i * 0.4, z: 1757 + i * 3.6, giro: 0.1 * i }, () => (i ? carrello(muri, caso() < 0.5 ? P.verde : P.legno) : trattorino(muri, P.giallo)));
    muri.in({ x: 1066, z: 1862, giro: 1.2 }, () => (trattorino(muri, P.bianco), muri.urto(1.6, 1.9, 3.2)));
    for (let i = 0; i < 26; i++) {
      if (caso() < 0.35) continue;
      const [x, giu] = [952.6 + (i % 13) * 3, i >= 13];
      const col = AUTO[Math.floor(caso() * AUTO.length)]!;
      muri.in({ x, z: (giu ? 1986.6 : 1930.6) + caso() * 0.5, y: SU, giro: (caso() < 0.3 ? Math.PI : 0) + (caso() - 0.5) * 0.06 }, () => {
        (caso() < 0.5 ? berlina : caso() < 0.75 ? utilitaria : furgone)(muri, col);
        muri.urto(1.9, 1.5, 4.4);
      });
    }

    // --- lampioni attorno al piazzale e nel parcheggio
    for (let x = 1064; x <= 1196; x += 33) lampione(muri, luci, x, 1948.5, Math.PI, 9);
    for (const x of [955, 972, 989]) lampione(muri, luci, x, 1960, 0, 7);
    for (const z of [1840, 1888, 1995, 2045]) lampione(muri, luci, 991.5, z, Math.PI / 2, 7);

    // --- recinzione con cancello sulla strada
    const { x0, x1, z0: a0, z1: a1 } = LUOGHI.aeroporto;
    const [w, e, n, s] = [x0 + 6, x1 - 8, a0 + 10, a1 - 10];
    const tratti: [number, number, number, number][] = [[w, n, e, n], [e, n, e, s], [e, s, w, s], [w, s, w, 2032], [w, 2008, w, n]];
    for (const [xa, za, xb, zb] of tratti) {
      const l = Math.hypot(xb - xa, zb - za);
      const passi = Math.round(l / 6);
      for (let i = 0; i <= passi; i++) muri.scatola(0.07, 2.35, 0.07, P.grigio, { x: xa + ((xb - xa) * i) / passi, z: za + ((zb - za) * i) / passi });
      for (const y of [0.15, 1.2, 2.2]) muri.tubo([xa, y, za], [xb, y, zb], 0.022, P.grigio, 3);
      muri.urto(l, 2.3, 0.15, { x: (xa + xb) / 2, z: (za + zb) / 2, giro: Math.atan2(-(zb - za), xb - xa) });
    }
    muri.in({ x: w - 3, z: 2013 }, () => palazzina(muri, 3, 2.9, 3.4, P.intonaco, P.scuro, caso, 1, { s: 0 }), true);
    muri.tubo([w, 1, 2016], [w, 1.1, 2024.5], 0.06, P.rosso, 6);
    muri.scatola(0.35, 1.1, 0.35, P.giallo, { x: w, z: 2015.8 });
  });
  const radar: V3 = [1040, Y, 1782];
  return { terra, muri, maniche: [[BASE.x - 84, Y, BASE.z + 30], [pista.x - 38, Y, 2140], [pista.x - 38, Y, 1080]], radar, asfalti };
}

/** Radar che gira: base ferma nel cantiere, antenna a parte. */
export function antennaRadar(materiale: THREE.Material): { ferma: Cantiere; gira: THREE.Mesh } {
  const ferma = new Cantiere();
  for (const [x, z] of [[1.6, 1.6], [-1.6, 1.6], [1.6, -1.6], [-1.6, -1.6]] as const) ferma.tubo([x, 0, z], [x * 0.5, 9, z * 0.5], 0.1, P.arancio, 6);
  for (const y of [2.5, 5, 7.4]) {
    const k = 1.6 - (0.8 * y) / 9;
    for (const [a, b] of [[[k, k], [-k, k]], [[-k, k], [-k, -k]], [[-k, -k], [k, -k]], [[k, -k], [k, k]]] as const) ferma.tubo([a[0], y, a[1]], [b[0], y + 0.001, b[1]], 0.05, P.bianco, 4);
  }
  ferma.scatola(2.4, 0.3, 2.4, P.grigio, { y: 9, senza: '' });
  ferma.tornito([[0.5, 9.3], [0.4, 10]], P.scuro, 12);
  ferma.scatola(4, 2.6, 3, P.bianco, { x: 4.6, urto: true });
  ferma.urto(3, 10, 3);
  const c = new Cantiere();
  const riga = (y: number, z: number): V3[] => [[-3.6, y, z + 0.5], [-1.8, y, z + 0.12], [0, y, z], [1.8, y, z + 0.12], [3.6, y, z + 0.5]];
  const righe = [riga(0.2, 0.25), riga(0.8, 0.05), riga(1.5, 0), riga(2.2, 0.2)];
  c.loft(righe, P.arancio, false);
  c.loft([...righe].reverse(), P.arancio, false);
  c.tubo([0, 0, 0], [0, 1.2, -0.05], 0.14, P.scuro, 8);
  c.tubo([0, 0.2, 0], [0, 0.6, 1.9], 0.06, P.scuro, 6);
  c.scatola(0.5, 0.4, 0.4, P.scuro, { y: 0.5, z: 1.9, senza: '' });
  const gira = c.mesh(materiale, 'radar');
  gira.matrixAutoUpdate = true;
  return { ferma, gira };
}
