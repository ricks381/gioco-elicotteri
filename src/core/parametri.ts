import { CONFIG } from '../config';
import type { IdElicottero } from '../vehicles/dati';
import { type IdMeteo, METEO } from '../world/meteo';

const CAMERE = ['esterna', 'abitacolo', 'gancio', 'portellone', 'cinematica', 'foto'] as const;

export interface Parametri {
  heli: IdElicottero | null;
  pos: [number, number] | null;
  alt: number | null;
  hdg: number;
  ora: number;
  meteo: IdMeteo;
  cam: (typeof CAMERE)[number] | null;
  carico: string | null;
  corda: number | null;
  /** Comincia subito una missione o una lezione. */
  missione: string | null;
  hud: boolean;
  seed: number;
  parti: boolean;
  diagnosi: boolean;
  prova: boolean;
  /** Apre la prova del controller: valori veri di levette, grilletti e tasti. */
  controller: boolean;
  /** Apre la pagina dove si ascolta ogni suono da solo. */
  suoni: boolean;
  /** Forza WebGL2 anche dove c'è WebGPU: serve a controllare la versione di riserva. */
  webgl: boolean;
  /** Solo per i test: disegna su un'immagine invece che sullo schermo. */
  fuorischermo: boolean;
}

/** Legge i parametri nell'indirizzo. I valori non validi vengono ignorati. */
export function leggiParametri(cerca: string): Parametri {
  const q = new URLSearchParams(cerca);
  const numero = (nome: string, min: number, max: number): number | null => {
    const testo = q.get(nome);
    if (testo === null || testo.trim() === '') return null;
    const n = Number(testo);
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
  };
  const scelta = <T extends string>(nome: string, ammessi: readonly T[]): T | null =>
    ammessi.find((x) => x === q.get(nome)) ?? null;
  const pos = (q.get('pos') ?? '').split(',').map((s) => (s.trim() === '' ? NaN : Number(s)));

  return {
    heli: scelta('heli', ['seahawk', 'ch47'] as const),
    pos: pos.length === 2 && pos.every(Number.isFinite) ? [pos[0]!, pos[1]!] : null,
    alt: numero('alt', 0, 6000),
    hdg: numero('hdg', -360, 360) ?? 0,
    ora: numero('ora', 0, 24) ?? CONFIG.cielo.oraIniziale,
    meteo: scelta('meteo', METEO) ?? 'sereno',
    cam: scelta('cam', CAMERE),
    carico: q.get('carico'),
    corda: numero('corda', 0, 75),
    missione: q.get('missione'),
    hud: q.get('hud') !== '0',
    seed: numero('seed', 0, 1e9) ?? 1,
    parti: q.get('parti') === '1',
    diagnosi: q.get('diagnosi') === '1',
    prova: q.get('prova') === '1',
    controller: q.get('controller') === '1',
    suoni: q.get('suoni') === '1',
    webgl: q.get('webgl') === '1',
    fuorischermo: q.get('fuorischermo') === '1',
  };
}
