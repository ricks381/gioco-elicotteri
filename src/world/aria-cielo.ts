/** Colore del cielo sereno (Preetham, come `SkyMesh` di Three.js, con licenza MIT), con le parti uguali per tutta la volta calcolate una volta sola. */
export type Colore = [number, number, number];

export interface AriaCielo {
  /** Diffusione dell'aria e della foschia, e quanto la foschia toglie. */
  betaR: Colore;
  betaM: Colore;
  betaMTot: Colore;
  /** Luce che arriva dal sole, per colore. */
  sole: Colore;
}

const RAYLEIGH: Colore = [5.804542996261093e-6, 1.3562911419845635e-5, 3.0265902468824876e-5];
const MIE: Colore = [0.451084, 0.681483, 1];
const OZONO: Colore = [0.3125, 1, 0.04375];
export const G = 0.78;
const mappa = (f: (i: 0 | 1 | 2) => number): Colore => [f(0), f(1), f(2)];

/** `alto` = seno dell'altezza del sole. */
export function ariaCielo(alto: number, azzurro: number, foschia: number): AriaCielo {
  const angolo = Math.acos(Math.min(1, Math.max(-1, alto)));
  const forza = 1000 * Math.max(0, 1 - Math.exp(-(1.6110731556870734 - angolo) / 1.5));
  const giu = Math.max(0, alto);
  const strada = 1 / Math.sqrt(giu * giu + 0.004);
  const svanisce = 1 - Math.min(1, Math.max(0, 1 - Math.exp(alto)));
  const k = Math.max(0, azzurro - (1 - svanisce));
  const mie = 0.434 * (0.2 * 2 * 1e-17) * 4.0790479543861094e14 * foschia;
  return {
    betaR: mappa((i) => RAYLEIGH[i] * k),
    betaM: mappa((i) => mie * MIE[i]),
    betaMTot: mappa((i) => mie * MIE[i]),
    sole: mappa((i) => forza * Math.exp(-OZONO[i] * 0.016 * strada)),
  };
}

/** Luce del cielo guardando a un'altezza `y` (seno), a un angolo dal sole di coseno `verso`. La stessa formula sta nel materiale del cielo. */
export function volta(a: AriaCielo, y: number, verso: number, alto: number): Colore {
  const c0 = Math.max(0, y);
  const giro = 1 / (c0 + 0.02739 / (c0 * (c0 * 26 + 18.6) + 1));
  const c = verso * Math.min(1, Math.max(0, (y + 0.15) / 0.15)) * 0.5 + 0.5;
  const faseR = 0.05968310365946075 * (1 + c * c);
  const inv = 1 / Math.sqrt(Math.max(1e-4, 1 - 2 * G * verso + G * G));
  const faseM = 0.07957747154594767 * (1 - G * G) * inv ** 3;
  const o = Math.min(1, Math.max(0, 1 - alto)) ** 5;
  return mappa((i) => {
    const fex = Math.exp(-(a.betaR[i] * 8400 * giro + a.betaMTot[i] * 1250 * giro));
    const sparge = (a.betaR[i] * faseR + a.betaM[i] * faseM) / (a.betaR[i] + a.betaMTot[i]);
    const base = Math.max(0, a.sole[i] * sparge * (1 - fex));
    const luce = base ** 1.5 * (1 + (Math.sqrt(Math.max(0, a.sole[i] * sparge * fex)) - 1) * o);
    return luce * 0.04;
  });
}

/** Luce media che scende dal cielo sereno. */
export function mediaCielo(a: AriaCielo, alto: number): Colore {
  const somma: Colore = [0, 0, 0];
  let peso = 0;
  const lato = Math.sqrt(Math.max(0, 1 - alto * alto));
  for (const y of [0.15, 0.45, 0.8]) {
    const o = Math.sqrt(1 - y * y);
    for (let k = 0; k < 6; k++) {
      const v = volta(a, y, y * alto + o * lato * Math.cos((k * Math.PI) / 3), alto);
      v.forEach((x, i) => (somma[i as 0]! += Math.min(8, x) * y));
      peso += y;
    }
  }
  return mappa((i) => somma[i] / peso);
}
