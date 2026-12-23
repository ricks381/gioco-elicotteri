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

export interface DatiElicottero {
  nome: string;
  sigla: string;
  file: string;
  /** Altezza del punto più basso delle ruote rispetto all'origine del modello, in metri. */
  suolo: number;
  reale: { lunghezzaFusoliera: number; altezza: number; pesoVuoto: number; pesoMassimo: number; gancio: number };
  rotori: { mozzo: string; pale: string[]; diametro: number; asse: 'x' | 'y' }[];
  parti: GruppoParti[];
  /** Parti che nel modello originale mancano o sono fuse: verranno fatte nella fase dell'elicottero. */
  daFare: string[];
  /** Dove guarda la telecamera della vetrina e da che distanza. */
  inquadratura: { altezza: number; distanza: number };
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
      { nome: 'Rotore di coda', colore: 0x35c2ff, nodi: ['mozzo_coda', ...serie('pala_coda', 4)], sguardo: [[-6, 4.6, 13], [-0.3, 3.5, 9.5]] },
      { nome: 'Stabilizzatore', colore: 0x7f7bff, nodi: ['stabilizzatore'], sguardo: [[-5, 3.8, 14], [0, 2, 8.9]] },
      { nome: 'Portellone destro', colore: 0x37d67a, nodi: ['portellone_dx'], sguardo: [[6.8, 2.6, -3.4], [1, 1.6, 0.1]] },
      { nome: 'Verricello', colore: 0xff5a4f, nodi: ['verricello'], sguardo: [[3.9, 3, -2.7], [1.2, 2.3, -0.3]] },
      { nome: 'Ruote', colore: 0xc4f04b, nodi: ['ruota_dx', 'ruota_sx', 'ruota_coda'], sguardo: [[-5.4, 1.3, -5.6], [-0.9, 0.7, -0.6]] },
      { nome: 'Ammortizzatori', colore: 0x23b5a4, nodi: ['ammort_dx', 'ammort_sx', 'ammort_coda'], sguardo: [[-3.7, 0.9, -4.1], [-1.2, 0.6, -1.6]] },
    ],
    daFare: ['Vetri (nel modello non ci sono)', 'Coda pieghevole (fusa alla fusoliera)', 'Cloche e collettivo', 'Piloti'],
    inquadratura: { altezza: 1.9, distanza: 25 },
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
      { nome: 'Rampa', colore: 0x37d67a, nodi: ['rampa'], soloInSu: true, sguardo: [[5.4, 3.2, 13.5], [0, 1.2, 5.5]] },
      { nome: 'Vetri', colore: 0x9fd8ff, nodi: ['vetri'], sguardo: [[-5, 3, -12.5], [0, 2.1, -6.8]] },
      { nome: 'Ruote', colore: 0xc4f04b, nodi: ['ruota_ant_dx', 'ruota_ant_sx', 'ruota_post_dx', 'ruota_post_sx'], sguardo: [[-6.6, 1.4, -6], [-1.5, 0.8, -0.8]] },
      { nome: 'Ammortizzatori', colore: 0x23b5a4, nodi: ['ammort_ant_dx', 'ammort_ant_sx', 'ammort_post_dx', 'ammort_post_sx'], sguardo: [[-4.3, 0.9, -4.2], [-1.6, 0.7, -2.1]] },
      { nome: 'Cloche e collettivo', colore: 0xe0457b, nodi: ['cloche_1', 'cloche_2', 'collettivo_1', 'collettivo_2'], sguardo: [[0, 2.75, -5.4], [-0.1, 1.55, -6.9]] },
    ],
    daFare: ['Porta anteriore destra (è solo dipinta)', 'Piatti oscillanti', 'Dettagli veri su mozzi, pale e carrelli', 'Piloti'],
    inquadratura: { altezza: 2.3, distanza: 31 },
  },
};

export const ID_ELICOTTERI = Object.keys(ELICOTTERI) as IdElicottero[];
