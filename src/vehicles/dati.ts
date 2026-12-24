/** Dati dei due elicotteri: misure reali e parti del modello. */
export type IdElicottero = 'seahawk' | 'ch47';

export type Punto = [number, number, number];

export interface GruppoParti {
  /** Nome mostrato nell'elenco delle parti. */
  nome: string;
  colore: number;
  /** Nodi del modello che si muovono insieme. */
  nodi: string[];
  /** Da dove guardarla: posizione e bersaglio in metri, rispetto al centro dell'elicottero a terra. */
  sguardo: [da: Punto, verso: Punto];
  /** Si può solo alzare: abbassandola entrerebbe nel terreno. */
  soloInSu?: boolean;
}

export interface DatiRuota {
  /** Nodi del modello: ruota e ammortizzatore. */
  ruota: string;
  ammortizzatore: string;
  /** Centro della ruota a elicottero fermo e carico, in metri dall'origine. */
  centro: Punto;
  raggio: number;
  /** Quanto l'ammortizzatore è schiacciato da fermo: in volo la ruota scende di altrettanto. */
  corsa: number;
  /** Se c'è, l'ammortizzatore è un braccio che ruota: distanza dal perno alla ruota lungo la fusoliera. */
  braccio?: number;
}

/** Geometria che serve al volo. Le misure vengono dai modelli (docs/modelli.json). */
export interface DatiVolo {
  /** Rotori portanti. `senso`: 1 = antiorario visto dall'alto. `albero`: inclinazione in avanti, in gradi. */
  rotori: { mozzo: string; centro: Punto; raggio: number; senso: 1 | -1; albero: number }[];
  /** Giri al minuto dei rotori portanti. */
  giri: number;
  /** Rotore di coda, se c'è. `spinta` in newton. */
  coda: { mozzo: string; centro: Punto; raggio: number; giri: number; spinta: number } | null;
  /** In che punto tra i rotori sta la potenza: energia a regime, in joule. */
  energia: number;
  ruote: DatiRuota[];
  /** Scatole che rappresentano la fusoliera negli urti. */
  scafo: { centro: Punto; mezzi: Punto; coda?: boolean }[];
  /** Occhi del pilota (posto di destra), gancio baricentrico e telecamera del portellone o della rampa. */
  occhi: Punto;
  gancio: Punto;
  /** Da dove esce la corda del gancio, e il cavo del verricello se c'è. */
  corda: Punto;
  verricello: Punto | null;
  portellone: { da: Punto; verso: Punto };
}

export interface Apertura {
  /** Quale impianto muove. */
  chiave: 'portellone' | 'porta';
  /** "Apri ...", "Chiudi ...". */
  nome: string;
}

export interface DatiElicottero {
  nome: string;
  sigla: string;
  file: string;
  /** Altezza del punto più basso delle ruote rispetto all'origine del modello, in metri. */
  suolo: number;
  reale: { lunghezzaFusoliera: number; altezza: number; pesoVuoto: number; pesoMassimo: number; gancio: number };
  rotori: { mozzo: string; pale: string[]; diametro: number; asse: 'x' | 'y' }[];
  parti: GruppoParti[];
  /** Aperture comandate dal pannello, con il nome che si legge sul pulsante. */
  aperture: Apertura[];
  /** Può ripiegare pale e coda. */
  ripiega: boolean;
  /** Dove guarda la telecamera della vetrina e da che distanza. */
  inquadratura: { altezza: number; distanza: number };
  /** Palla che lo contiene tutto, pale comprese: raggio, e quanto il suo centro sta davanti all'albero del rotore. */
  ingombro: { raggio: number; avanti: number };
  /** Mezza larghezza, altezza e lunghezza della fusoliera attorno all'albero: lì dentro non piove. */
  coperto: [number, number, number];
  /** Scarico del motore di destra (l'altro è allo specchio): bocca, direzione del getto e raggio. */
  scarico: { da: Punto; verso: Punto; raggio: number };
  /** Fila di palle che riempie la fusoliera, dal muso alla coda: per l'ombra morbida che fa sul terreno lì sotto. */
  pancia: { da: Punto; a: Punto; raggio: number; quante: number };
  volo: DatiVolo;
}

const serie = (nome: string, n: number) => Array.from({ length: n }, (_, i) => `${nome}_${i + 1}`);

export const ELICOTTERI: Record<IdElicottero, DatiElicottero> = {
  seahawk: {
    nome: 'Seahawk',
    sigla: 'SH-60B',
    file: 'modelli/seahawk.glb',
    suolo: -1.712,
    reale: { lunghezzaFusoliera: 15.26, altezza: 5.2, pesoVuoto: 6190, pesoMassimo: 9925, gancio: 2700 },
    rotori: [
      { mozzo: 'mozzo_princ', pale: serie('pala', 4), diametro: 16.36, asse: 'y' },
      { mozzo: 'mozzo_coda', pale: serie('pala_coda', 4), diametro: 3.35, asse: 'x' },
    ],
    parti: [
      { nome: 'Rotore principale', colore: 0xff8a1f, nodi: ['mozzo_princ'], sguardo: [[-6, 6.2, -8], [0, 3.6, 0]] },
      { nome: '4 pale', colore: 0xffc53d, nodi: serie('pala', 4), sguardo: [[-9, 7.5, -13], [0, 3, 0]] },
      { nome: 'Piatto oscillante', colore: 0xe0457b, nodi: ['piatto_oscillante'], sguardo: [[-2.7, 4, -3.3], [0, 3.1, 0]] },
      { nome: 'Rotore di coda', colore: 0x35c2ff, nodi: ['mozzo_coda', ...serie('pala_coda', 4)], sguardo: [[6, 4.6, 13], [0.3, 3.5, 9.5]] },
      { nome: 'Coda pieghevole', colore: 0x9d8cff, nodi: ['coda_pieghevole'], sguardo: [[-8, 4.4, 5.5], [-0.3, 2.2, 8.2]] },
      { nome: 'Stabilizzatore', colore: 0x7f7bff, nodi: ['stabilizzatore'], sguardo: [[-5, 3.8, 14], [0, 2, 8.9]] },
      { nome: 'Semiali dello stabilizzatore', colore: 0x5f9bff, nodi: ['stab_sx', 'stab_dx'], sguardo: [[-4.4, 3.6, 13.4], [0, 1.9, 8.9]] },
      { nome: 'Portellone destro', colore: 0x37d67a, nodi: ['portellone_dx'], sguardo: [[6.8, 2.6, -3.4], [1, 1.6, 0.1]] },
      { nome: 'Verricello', colore: 0xff5a4f, nodi: ['verricello'], sguardo: [[3.9, 3, -2.7], [1.2, 2.3, -0.3]] },
      { nome: 'Vetri', colore: 0x9fd8ff, nodi: ['vetri'], sguardo: [[-3.4, 2.9, -7], [0, 1.6, -3.3]] },
      { nome: 'Piloti', colore: 0xe8b27a, nodi: ['testa_1', 'testa_2'], sguardo: [[0, 2.15, -5.4], [0, 1.65, -2.7]] },
      { nome: 'Cloche, collettivi e pedali', colore: 0xff6fb1, nodi: ['cloche_1', 'cloche_2', 'collettivo_1', 'collettivo_2', 'pedale_1_sx', 'pedale_1_dx', 'pedale_2_sx', 'pedale_2_dx'], sguardo: [[0, 1.95, -2.15], [0.45, 1.05, -3.1]] },
      { nome: 'Faro', colore: 0xfff0b0, nodi: ['faro'], sguardo: [[-2.1, 0.5, -5.6], [0, 0.6, -3.05]] },
      { nome: 'Ruote', colore: 0xc4f04b, nodi: ['ruota_dx', 'ruota_sx', 'ruota_coda'], sguardo: [[-5.4, 1.3, -5.6], [-0.9, 0.7, -0.6]] },
      { nome: 'Ammortizzatori', colore: 0x23b5a4, nodi: ['ammort_dx', 'ammort_sx', 'ammort_coda'], sguardo: [[-3.7, 0.9, -4.1], [-1.2, 0.6, -1.6]] },
    ],
    aperture: [{ chiave: 'portellone', nome: 'il portellone' }],
    ripiega: true,
    inquadratura: { altezza: 1.9, distanza: 25 },
    ingombro: { raggio: 9.9, avanti: -1.4 },
    coperto: [1.2, 1.55, 6],
    scarico: { da: [1.22, 1.2, 2.4], verso: [0.5, 0.05, 1], raggio: 0.26 },
    pancia: { da: [0, -0.1, -3.2], a: [0, 0, 2.6], raggio: 1.15, quante: 3 },
    volo: {
      rotori: [{ mozzo: 'mozzo_princ', centro: [0, 1.997, -0.054], raggio: 8.18, senso: 1, albero: 3 }],
      giri: 258,
      coda: { mozzo: 'mozzo_coda', centro: [0.3, 2.005, 9.523], raggio: 1.675, giri: 1190, spinta: 15_500 },
      energia: 3.2e6,
      ruote: [
        { ruota: 'ruota_sx', ammortizzatore: 'ammort_sx', centro: [-1.265, -1.414, -1.22], raggio: 0.298, corsa: 0.16, braccio: 0.73 },
        { ruota: 'ruota_dx', ammortizzatore: 'ammort_dx', centro: [1.265, -1.414, -1.22], raggio: 0.298, corsa: 0.16, braccio: 0.73 },
        { ruota: 'ruota_coda', ammortizzatore: 'ammort_coda', centro: [0, -1.502, 3.552], raggio: 0.21, corsa: 0.14 },
      ],
      scafo: [
        // muso, cabina di pilotaggio, vano, tetto con i motori, attacco della trave, trave, deriva e stabilizzatore
        { centro: [0, -0.75, -4.0], mezzi: [0.72, 0.38, 0.5] },
        { centro: [0, -0.4, -2.75], mezzi: [1.05, 0.8, 0.8] },
        { centro: [0, -0.4, 0.3], mezzi: [1.12, 0.8, 2.3] },
        { centro: [0, 0.75, 0.4], mezzi: [1.05, 0.42, 1.9] },
        { centro: [0, -0.3, 3.6], mezzi: [0.6, 0.6, 1.1] },
        { centro: [0, -0.25, 6], mezzi: [0.26, 0.42, 1.35] },
        { centro: [0, 0.2, 8], mezzi: [0.16, 0.7, 0.7], coda: true },
        { centro: [0, 1.6, 9.4], mezzi: [0.16, 0.8, 0.5], coda: true },
        { centro: [0, 0.07, 9.05], mezzi: [2.1, 0.06, 0.45], coda: true },
      ],
      occhi: [0.5, 0.13, -2.64],
      gancio: [0, -1.3, -0.05],
      corda: [0, -1.12, 0],
      verricello: [1.262, 0.438, -0.33],
      portellone: { da: [1.75, 0.35, -0.9], verso: [2.6, -3.2, 0.9] },
    },
  },
  ch47: {
    nome: 'Chinook',
    sigla: 'CH-47',
    file: 'modelli/ch47.glb',
    suolo: -1.923,
    reale: { lunghezzaFusoliera: 15.5, altezza: 5.7, pesoVuoto: 11150, pesoMassimo: 22680, gancio: 11800 },
    rotori: [
      { mozzo: 'mozzo_ant', pale: serie('pala_ant', 3), diametro: 18.3, asse: 'y' },
      { mozzo: 'mozzo_post', pale: serie('pala_post', 3), diametro: 18.3, asse: 'y' },
    ],
    parti: [
      { nome: 'Rotore anteriore', colore: 0xff8a1f, nodi: ['mozzo_ant', ...serie('pala_ant', 3)], sguardo: [[-9, 7.6, -15], [0, 4.4, -5.8]] },
      { nome: 'Rotore posteriore', colore: 0x35c2ff, nodi: ['mozzo_post', ...serie('pala_post', 3)], sguardo: [[-11, 9, -3], [0, 5.4, 6]] },
      { nome: 'Piatti oscillanti', colore: 0xffe14d, nodi: ['piatto_ant', 'piatto_post'], sguardo: [[-2.1, 4.9, -8.0], [0, 4.55, -5.8]] },
      { nome: 'Rampa', colore: 0x37d67a, nodi: ['rampa'], soloInSu: true, sguardo: [[5.4, 3.2, 13.5], [0, 1.2, 5.5]] },
      { nome: 'Porta anteriore', colore: 0xb48cff, nodi: ['porta_ant_dx', 'porta_ant_dx_alta'], sguardo: [[5.4, 2.6, -7.2], [1.2, 1.9, -4.7]] },
      { nome: 'Vetri', colore: 0x9fd8ff, nodi: ['vetri'], sguardo: [[-5, 3, -12.5], [0, 2.1, -6.8]] },
      { nome: 'Ruote', colore: 0xc4f04b, nodi: ['ruota_ant_dx', 'ruota_ant_sx', 'ruota_post_dx', 'ruota_post_sx'], sguardo: [[-6.6, 1.4, -6], [-1.5, 0.8, -0.8]] },
      { nome: 'Ammortizzatori', colore: 0x23b5a4, nodi: ['ammort_ant_dx', 'ammort_ant_sx', 'ammort_post_dx', 'ammort_post_sx'], sguardo: [[-4.3, 0.9, -4.2], [-1.6, 0.7, -2.1]] },
      { nome: 'Piloti', colore: 0xe8b27a, nodi: ['testa_1', 'testa_2'], sguardo: [[0.1, 2.9, -9.4], [0, 2.4, -5.9]] },
      { nome: 'Cloche, collettivi e pedali', colore: 0xe0457b, nodi: ['cloche_1', 'cloche_2', 'collettivo_1', 'collettivo_2', 'pedale_1_sx', 'pedale_1_dx', 'pedale_2_sx', 'pedale_2_dx'], sguardo: [[0, 2.75, -5.4], [-0.1, 1.55, -6.9]] },
      { nome: 'Faro', colore: 0xfff2b0, nodi: ['faro'], sguardo: [[-2.2, 0.35, -6.6], [0, 0.75, -4.4]] },
    ],
    aperture: [{ chiave: 'portellone', nome: 'la rampa' }, { chiave: 'porta', nome: 'la porta' }],
    ripiega: false,
    inquadratura: { altezza: 2.3, distanza: 31 },
    ingombro: { raggio: 15.4, avanti: 0 },
    coperto: [1.75, 1.8, 8.4],
    scarico: { da: [1.22, 1.35, 5.78], verso: [0, 0, 1], raggio: 0.29 },
    pancia: { da: [0, -0.1, -6.2], a: [0, -0.1, 5], raggio: 1.3, quante: 4 },
    volo: {
      rotori: [
        { mozzo: 'mozzo_ant', centro: [0, 2.763, -5.809], raggio: 9.15, senso: 1, albero: 5 },
        { mozzo: 'mozzo_post', centro: [0, 3.837, 5.95], raggio: 9.15, senso: -1, albero: 2.5 },
      ],
      giri: 225,
      coda: null,
      energia: 9e6,
      ruote: [
        { ruota: 'ruota_ant_sx', ammortizzatore: 'ammort_ant_sx', centro: [-1.558, -1.566, -2.103], raggio: 0.357, corsa: 0.15 },
        { ruota: 'ruota_ant_dx', ammortizzatore: 'ammort_ant_dx', centro: [1.573, -1.566, -2.103], raggio: 0.357, corsa: 0.15 },
        { ruota: 'ruota_post_sx', ammortizzatore: 'ammort_post_sx', centro: [-1.612, -1.581, 4.632], raggio: 0.342, corsa: 0.15 },
        { ruota: 'ruota_post_dx', ammortizzatore: 'ammort_post_dx', centro: [1.642, -1.581, 4.632], raggio: 0.342, corsa: 0.15 },
      ],
      scafo: [
        { centro: [0, -0.15, -0.6], mezzi: [1.5, 1.05, 6.6] },
        { centro: [0, 2.2, 6.2], mezzi: [0.7, 1.4, 1.3] },
        { centro: [0, 1.6, -5.6], mezzi: [0.7, 0.8, 1.2] },
      ],
      occhi: [0.675, 0.66, -5.9],
      gancio: [0, -1.2, -0.42],
      corda: [0, -1.524, 0],
      verricello: null,
      portellone: { da: [0, 0.45, 2.2], verso: [0, -1.4, 9] },
    },
  },
};

export const ID_ELICOTTERI = Object.keys(ELICOTTERI) as IdElicottero[];
