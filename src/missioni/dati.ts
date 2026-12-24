import { LUOGHI } from '../world/luoghi';
import type { Dove, Missione } from './tipi';

/**
 * Addestramento e missioni. Per aggiungerne una basta una voce qui: luogo, ora, tempo, oggetti e la lista dei passi.
 * Il motore (`motore.ts`) pensa a obiettivi, suggerimenti, punti di controllo e voto.
 */
const { faro, porto, pista } = LUOGHI;
const FARO: Dove = { x: faro.x, z: faro.z };
const SPIAGGIA: Dove = { x: -355, z: 2458 };
/** Il posto del Seahawk sul piazzale. */
const PIAZZALE: Dove = { x: 1119, z: 1900 };
/** Un punto della pista: metri a est del centro e metri a nord della metà. */
const inPista = (est: number, nord: number): Dove => ({ x: pista.x + est, z: pista.z - nord });

export const LEZIONI: readonly Missione[] = [
  {
    id: 'decollo',
    lezione: true,
    titolo: 'Decollo',
    sunto: 'Salire, girare il muso, posarsi',
    intro: ['Sei sulla pista, con tutto il posto che vuoi.', 'Prova a salire, girarti e scendere: se lasci i comandi l’elicottero sta fermo da solo.'],
    elicottero: 'seahawk',
    parte: { ...inPista(0, -60), prua: 0 },
    ora: 10,
    meteo: 'sereno',
    passi: [
      { fa: 'sali', frase: 'Decolla: sali a 8 metri', altezza: 8 },
      { fa: 'fermo', frase: 'Lascia tutto: si ferma da solo', aiuto: 'Togli le mani dai comandi e aspetta', secondi: 3 },
      { fa: 'gira', frase: 'Gira il muso verso il segnale giallo', dove: inPista(70, -60) },
      { fa: 'atterra', frase: 'Posati a terra, piano' },
    ],
    tempi: [60, 120],
  },
  {
    id: 'traslazione',
    lezione: true,
    titolo: 'Traslazione',
    sunto: 'Andare dove vuoi e fermarti',
    intro: ['Sei già in volo sopra la pista.', 'Inclini l’elicottero e lui ci va; lasci la leva e si ferma.'],
    elicottero: 'seahawk',
    parte: { ...inPista(0, -200), prua: 0, altezza: 15 },
    ora: 10,
    meteo: 'sereno',
    passi: [
      { fa: 'raggiungi', frase: 'Vola fino al primo cerchio', dove: inPista(0, -80), raggio: 14 },
      { fa: 'raggiungi', frase: 'Ora il secondo, a destra', dove: inPista(60, 0), raggio: 14, aiuto: '{ruotaDestra|Gira il muso con la leva sinistra, poi vai avanti con la destra|Gira il muso con @ruotaSinistra e @ruotaDestra, poi vai avanti con @inclina}' },
      { fa: 'fermo', frase: 'Fermati nel terzo cerchio', dove: inPista(0, 90), raggio: 14, secondi: 2 },
    ],
    tempi: [60, 120],
  },
  {
    id: 'hovering',
    lezione: true,
    titolo: 'Hovering',
    sunto: 'Restare fermi in un punto',
    intro: ['L’hovering serve a lavorare di precisione sopra un punto.', 'Quando è acceso gli spostamenti sono lenti e il muso resta fermo.'],
    elicottero: 'seahawk',
    parte: { ...inPista(0, 40), prua: 0, altezza: 12 },
    ora: 10,
    meteo: 'sereno',
    passi: [
      { fa: 'hovering', frase: 'Accendi l’hovering' },
      { fa: 'fermo', frase: 'Avanza piano nel cerchio e resta fermo', dove: inPista(0, 62), raggio: 6, secondi: 4 },
      { fa: 'fermo', frase: 'Adesso spostati di lato, senza girarti', dove: inPista(18, 62), raggio: 5, secondi: 4, aiuto: '{inclina|Spingi la leva destra verso destra, poco|Spingi @ verso destra, poco}' },
    ],
    tempi: [60, 120],
  },
  {
    id: 'gancio',
    lezione: true,
    titolo: 'Gancio',
    sunto: 'Prendere una cassa e portarla via',
    intro: ['Davanti a te c’è una cassa da 500 chili.', 'Aggancia, solleva piano e appoggiala nel cerchio.'],
    elicottero: 'seahawk',
    parte: { ...inPista(0, 160), prua: 0, altezza: 14 },
    ora: 10,
    meteo: 'sereno',
    oggetti: [{ id: 'cassa', ...inPista(0, 182), prua: 0 }],
    passi: [
      { fa: 'aggancia', frase: 'Aggancia la cassa', cosa: 'cassa' },
      { fa: 'consegna', frase: 'Porta la cassa nel cerchio', cosa: 'cassa', dove: inPista(0, 235), raggio: 9 },
    ],
    tempi: [90, 180],
  },
  {
    id: 'isolotto',
    lezione: true,
    titolo: 'Isolotto',
    sunto: 'Il primo atterraggio in un posto piccolo',
    intro: ['La piazzola è larga trenta metri, in mezzo al mare.', 'Rallenta presto, fermati sopra, poi scendi piano.'],
    elicottero: 'seahawk',
    parte: { x: faro.x + 480, z: faro.z + 190, prua: 292, altezza: 45 },
    ora: 10.5,
    meteo: 'sereno',
    passi: [
      { fa: 'raggiungi', frase: 'Avvicinati all’isolotto', dove: FARO, raggio: 70 },
      { fa: 'fermo', frase: 'Fermati sopra la piazzola', dove: FARO, raggio: 10, secondi: 2, altezza: 30 },
      { fa: 'atterra', frase: 'Posati sulla piazzola', dove: FARO, raggio: 12 },
    ],
    tempi: [90, 180],
  },
];

export const MISSIONI: readonly Missione[] = [
  {
    id: 'primo-volo',
    titolo: 'Primo volo',
    sunto: 'Dall’aeroporto alla spiaggia e ritorno',
    intro: ['Una bella mattina senza vento: portala a vedere il mare.', 'Posati sulla spiaggia, poi torna all’aeroporto.'],
    elicottero: 'seahawk',
    parte: { ...PIAZZALE, prua: 0 },
    ora: 9.5,
    meteo: 'sereno',
    vento: { forza: 2, da: 270, raffiche: 0 },
    mare: 'calmo',
    passi: [
      { fa: 'sali', frase: 'Decolla e sali a 15 metri', altezza: 15 },
      { fa: 'raggiungi', frase: 'Vola fino alla spiaggia', dove: SPIAGGIA, raggio: 120 },
      { fa: 'atterra', frase: 'Posati nel cerchio sulla sabbia', dove: SPIAGGIA, raggio: 14 },
      { fa: 'raggiungi', frase: 'Riparti e torna all’aeroporto', dove: PIAZZALE, raggio: 120 },
      { fa: 'atterra', frase: 'Posati al tuo posto sul piazzale', dove: PIAZZALE, raggio: 9 },
    ],
    tempi: [240, 340],
  },
  {
    id: 'posta-faro',
    titolo: 'Posta per il faro',
    sunto: 'Una cassa sull’isolotto, col vento di lato',
    intro: ['Il guardiano del faro aspetta la posta da due settimane.', 'Prendi la cassa al porto e appoggiala sulla piazzola dell’isolotto. Tira vento di lato.'],
    elicottero: 'seahawk',
    parte: { ...porto.piazzola, prua: 300 },
    ora: 16.5,
    meteo: 'nuvoloso',
    vento: { forza: 9, da: 205, raffiche: 0.15 },
    mare: 'mosso',
    oggetti: [{ id: 'cassa', x: porto.piazzola.x - 26, z: porto.piazzola.z + 16, prua: 20 }],
    passi: [
      { fa: 'aggancia', frase: 'Aggancia la cassa della posta', cosa: 'cassa' },
      { fa: 'raggiungi', frase: 'Porta la cassa all’isolotto', dove: FARO, raggio: 130 },
      { fa: 'consegna', frase: 'Appoggia la cassa sulla piazzola', cosa: 'cassa', dove: FARO, raggio: 9 },
    ],
    tempi: [240, 340],
  },
  {
    id: 'uomo-in-mare',
    titolo: 'Uomo in mare',
    sunto: 'Tre persone da tirare su col verricello',
    intro: ['Una barca è affondata al largo: tre persone sono in acqua, con il giubbotto.', 'Tirale su col verricello, una alla volta, e riportale all’aeroporto.'],
    elicottero: 'seahawk',
    parte: { x: 640, z: 2010, prua: 282, altezza: 60 },
    ora: 17.6,
    meteo: 'nuvoloso',
    vento: { forza: 5, da: 250, raffiche: 0.1 },
    mare: 'mosso',
    naufraghi: [{ x: -720, z: 2262 }, { x: -752, z: 2238 }, { x: -762, z: 2284 }],
    passi: [
      { fa: 'raggiungi', frase: 'Raggiungi i naufraghi', dove: { x: -744, z: 2262 }, raggio: 110 },
      { fa: 'recupera', frase: 'Tira su le persone col verricello' },
      { fa: 'raggiungi', frase: 'Riportali all’aeroporto', dove: PIAZZALE, raggio: 120 },
      { fa: 'atterra', frase: 'Posati piano: c’è chi ti aspetta', dove: PIAZZALE, raggio: 9 },
    ],
    tempi: [330, 480],
  },
];

export const TUTTE: readonly Missione[] = [...LEZIONI, ...MISSIONI];
export const trovaMissione = (id: string | null): Missione | null => TUTTE.find((m) => m.id === id) ?? null;
