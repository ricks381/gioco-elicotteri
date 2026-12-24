/**
 * Ciò che il gioco dice ai suoni a ogni fotogramma: una fila di numeri, sempre in quest'ordine.
 * Il gioco li scrive (`ascolto.ts`), la sintesi li legge (`banco.ts`). Aggiungerne uno = una riga qui.
 * Il secondo numero è in quanti secondi il suono insegue il valore: più è alto, più è morbido.
 */
export const CANALI = {
  /** 1 = il tempo scorre; 0 in pausa: elicottero ed effetti tacciono, l'ambiente resta. */
  vivo: 0.12,

  // --- elicottero
  /** 0 = Seahawk, 1 = Chinook. */
  tipo: 0,
  /** Giri del rotore: 1 = regime. */
  giri: 0.05,
  /** Giri della turbina: salgono prima di quelli del rotore. */
  turbina: 0.15,
  /** Motorino d'avviamento e corrente a bordo. */
  starter: 0.25,
  /** Potenza chiesta ai motori: 1 = massima. */
  sforzo: 0.18,
  /** Quanto le pale spingono: 1 = in volo a peso normale. */
  spinta: 0.1,
  /** Schiocco doppio delle pale che tagliano la propria scia, da 0 a 1. */
  schiocco: 0.12,
  /** Velocità dell'aria, in m/s. */
  aria: 0.25,
  /** Quanto lavora il rotore di coda, da 0 a 1. */
  pedali: 0.12,
  /** Il rotore cade nella propria aria, da 0 a 1. */
  vortice: 0.2,
  /** Aria del rotore che batte a terra, da 0 a 1. */
  soffio: 0.2,
  /** Giro del rotore da 0 a 1, e se seguirlo alla lettera: serve a pale lente, quando si vede ogni pala passare. */
  fase: 0,
  segui: 0,

  // --- da dove si ascolta
  /** Metri tra chi ascolta e l'elicottero. */
  distanza: 0.06,
  /** Di quanti metri il secondo rotore (o la coda) è più lontano del primo. */
  dietro: 0.06,
  /** Da che lato arrivano primo rotore, secondo rotore (o coda) e motori: -1 sinistra, 1 destra. */
  latoA: 0.06,
  latoB: 0.06,
  latoM: 0.06,
  /** 1 = lo si guarda di muso, -1 = da dietro, dove escono gli scarichi. */
  fronte: 0.1,
  /** 1 = in cabina, e quanto sono aperti portellone e porte. */
  dentro: 0.08,
  aperto: 0.1,
  /** Quanto le note si alzano perché si avvicina: 1 = niente. */
  doppler: 0.1,
  /** Millesimi di secondo con cui arriva l'eco del terreno. */
  eco: 0.1,

  // --- cose che continuano finché durano
  /** Nota del motorino di portelloni, pieghe e rampa: 0 = fermo. */
  motorino: 0.08,
  /** Velocità del tamburo della corda, con il segno, e quanto è carico. */
  verricello: 0.05,
  tiro: 0.1,
  /** Corda che cigola sotto sforzo. */
  cigola: 0.15,
  /** Ruote che rotolano, in m/s. */
  rotola: 0.08,
  /** Sabbia, pioggia e spruzzi addosso alla fusoliera. */
  sabbia: 0.25,
  gocce: 0.3,
  spruzzi: 0.15,
  /** Fruscio della radio. */
  radio: 0.02,

  // --- luogo
  /** Onde che si rompono a riva, mare aperto, e quanto è mosso. */
  riva: 0.6,
  largo: 0.6,
  onde: 0.8,
  /** Vento sulle orecchie di chi ascolta, in m/s, e quanto fischia tra rocce e quota. */
  vento: 0.5,
  fischia: 0.8,
  pioggia: 0.6,
  /** Quanto sono vicini i gabbiani, e da che lato. */
  gabbiani: 0.5,
  latoGabbiani: 0.3,
  /** Paese, porto, bosco, torrente, notte. */
  paese: 0.6,
  porto: 0.6,
  bosco: 0.6,
  torrente: 0.6,
  notte: 1,
} as const;

export type Canale = keyof typeof CANALI;
export const NOMI_CANALI = Object.keys(CANALI) as Canale[];
/** Posizione di ogni canale nella fila. */
export const C = Object.fromEntries(NOMI_CANALI.map((n, i) => [n, i])) as Readonly<Record<Canale, number>>;
export const QUANTI = NOMI_CANALI.length;
/** Valori a riposo: nessun suono. */
export const RIPOSO: Readonly<Partial<Record<Canale, number>>> = { vivo: 1, distanza: 25, doppler: 1 };

/** Strati dell'elicottero, da ascoltare anche uno per uno. Sul Chinook il secondo rotore prende il posto della coda. */
export const STRATI = ['pale', 'coda', 'turbina', 'trasmissione', 'vento'] as const;
export type Strato = (typeof STRATI)[number];

/** Volumi separati. */
export const VOLUMI = ['generale', 'elicottero', 'ambiente', 'avvisi'] as const;
export type Volume = (typeof VOLUMI)[number];

/** Una fila di numeri pronta da riempire. */
export function filaVuota(): Float32Array {
  const f = new Float32Array(QUANTI);
  for (const n of NOMI_CANALI) f[C[n]] = RIPOSO[n] ?? 0;
  return f;
}
