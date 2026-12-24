import { CONFIG } from '../config';
import { limita, morbido } from '../physics/numeri';

/** Un movimento che va da 0 a 1 e ritorno, sempre alla stessa durata. */
export class Corsa {
  /** Dove è arrivato, da 0 a 1, in tempo (non in posizione). */
  t = 0;
  meta = 0;

  constructor(readonly durata: number) {}

  passo(dt: number): void {
    this.t = this.meta > this.t ? Math.min(this.meta, this.t + dt / this.durata) : Math.max(this.meta, this.t - dt / this.durata);
  }

  get ferma(): boolean {
    return this.t === this.meta;
  }

  /** Posizione morbida: parte e si ferma piano. */
  get posto(): number {
    return morbido(this.t);
  }

  subito(meta: number): void {
    this.t = this.meta = meta;
  }
}

/** Impianti di un elicottero comandati dal pannello: portellone o rampa, porta anteriore, ripiegamento, luci. Senza grafica. */
export class Impianti {
  /** Portellone laterale del Seahawk o rampa del Chinook. */
  readonly portellone: Corsa;
  /** Porta anteriore del Chinook. */
  readonly porta = new Corsa(CONFIG.impianti.porta);
  /** 0 = pronto al volo, 1 = pale e coda ripiegate. */
  readonly pieghe = new Corsa(CONFIG.impianti.ripiega);
  luci = false;
  faro = false;
  /** Dove punta il faro rispetto alla sua posizione normale, in gradi: a destra e verso l'alto. */
  readonly mira = { giro: 0, alto: 0 };

  constructor(durata: number = CONFIG.impianti.portellone) {
    this.portellone = new Corsa(durata);
  }

  passo(dt: number): void {
    this.portellone.passo(dt);
    this.porta.passo(dt);
    this.pieghe.passo(dt);
  }

  /** Con pale o coda fuori posto i motori non partono. */
  get prontoAlVolo(): boolean {
    return this.pieghe.t === 0 && this.pieghe.meta === 0;
  }

  /** Chiude tutto ciò che si può aprire, coi tempi veri. */
  chiudi(): void {
    this.portellone.meta = this.porta.meta = 0;
  }

  /** Sposta il faro di tanti gradi, entro i suoi limiti. */
  orientaFaro(destra: number, su: number): void {
    const { lati, su: alto, giu } = CONFIG.luci.mira;
    this.mira.giro = limita(this.mira.giro + destra, -lati, lati);
    this.mira.alto = limita(this.mira.alto + su, -giu, alto);
  }

  azzera(): void {
    this.mira.giro = this.mira.alto = 0;
    this.portellone.subito(0);
    this.porta.subito(0);
    this.pieghe.subito(0);
  }
}

/** Momento di ogni movimento durante il ripiegamento, in frazioni della durata: [inizio, fine]. */
export const TEMPI = {
  rotore: [0, 0.16],
  stabilizzatore: [0, 0.12],
  semiali: [0.1, 0.32],
  paleDietro: [0.17, 0.5],
  paleDavanti: [0.36, 0.72],
  coda: [0.5, 1],
} as const;

/** Rampa del Chinook: prima scende, poi in fondo si aprono le due passerelle che toccano terra. `t` va da 0 (chiusa) a 1; angoli in radianti attorno all'asse X, 0 = aperta come nel modello. */
export function rampa(t: number): { piano: number; passerelle: number } {
  const su = CONFIG.impianti.gradiRampa * (Math.PI / 180);
  return { piano: -su * (1 - morbido(limita(t / 0.72, 0, 1))), passerelle: -Math.PI * (1 - morbido(limita((t - 0.6) / 0.4, 0, 1))) };
}

/** Quanto è avanti un movimento quando il ripiegamento è arrivato a `t`. */
export function fase(nome: keyof typeof TEMPI, t: number): number {
  const [a, b] = TEMPI[nome];
  return morbido(limita((t - a) / (b - a), 0, 1));
}

const TAU = Math.PI * 2;

/**
 * Di quanto deve ancora girare il rotore per mettere le pale a 45° dal muso, per la strada più breve.
 * `azimut` = angolo dal muso di una pala qualsiasi, positivo verso destra.
 */
export function allinea(azimut: number, pale: number): number {
  const passo = TAU / pale;
  const resto = (((azimut - passo / 2) % passo) + passo) % passo;
  return resto > passo / 2 ? passo - resto : -resto;
}

export interface PiegaPala {
  /** Rotazione orizzontale attorno alla cerniera, in radianti: positiva in senso antiorario visto dall'alto. */
  gira: number;
  /** Quanto si alza la punta, in radianti. */
  alza: number;
  /** Rotazione attorno al proprio asse: la pala si mette di taglio per stare vicino alle altre. */
  taglio: number;
}

/** Come si ripiega una pala, dato il suo angolo dal muso (positivo a destra) a rotore allineato. */
export function piegaPala(azimut: number, t: number): PiegaPala {
  const c = CONFIG.impianti.pale;
  const a = Math.atan2(Math.sin(azimut), Math.cos(azimut));
  const lato = a >= 0 ? 1 : -1;
  const davanti = Math.abs(a) < Math.PI / 2;
  const q = fase(davanti ? 'paleDavanti' : 'paleDietro', t);
  // verso la coda = 180°, più o meno un piccolo angolo che le tiene separate
  const p = lato > 0 ? c.destra : c.sinistra;
  const verso = Math.PI - (davanti ? p.davanti : p.dietro) * (Math.PI / 180);
  const manca = verso - Math.abs(a);
  // il taglio si completa prima della rotazione, così le pale non si sfiorano
  const taglio = morbido(limita(q * 2.2, 0, 1));
  return { gira: -lato * manca * q, alza: (davanti ? c.alzaDavanti : c.alzaDietro) * (Math.PI / 180) * q, taglio: lato * c.taglio * (Math.PI / 180) * taglio };
}
