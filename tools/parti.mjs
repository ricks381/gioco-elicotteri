// Regole per riconoscere le parti mobili nei due modelli originali.
// Coordinate: assi del gioco (Y alto, X destra, muso verso -Z) nelle unità del file originale, non ancora in metri.
// Ogni regola riceve un'isola di geometria: lo/hi = angoli della scatola, tri = triangoli, mat = indici dei materiali.
// Vince la prima regola che corrisponde; ciò che resta finisce in `corpo`.

const dentro = (r, x0, x1, y0, y1, z0, z1) =>
  r.lo[0] >= x0 && r.hi[0] <= x1 && r.lo[1] >= y0 && r.hi[1] <= y1 && r.lo[2] >= z0 && r.hi[2] <= z1;
const usa = (r, ...m) => r.mat.every((x) => m.includes(x));
const lungo = (r) => Math.max(r.hi[0] - r.lo[0], r.hi[2] - r.lo[2]);
/** Come `dentro`, ma in metri dall'origine dell'elicottero: comodo per i pezzi piccoli misurati in cabina. */
const metri = (origine, scala) => (r, ...lati) => dentro(r, ...lati.map((v, i) => v / scala + origine[i >> 1]));
const Y = [0, 1, 0];
const X = [1, 0, 0];
const Z = [0, 0, 1];

const SCALA_SEAHAWK = 16.36 / (2 * 983.25);
const ORIGINE_SEAHAWK = [0, 205, -250];
const sh = metri(ORIGINE_SEAHAWK, SCALA_SEAHAWK);
/** Da metri a unità del file originale del Seahawk. */
const punto = (x, y, z) => [x, y, z].map((v, i) => v / SCALA_SEAHAWK + ORIGINE_SEAHAWK[i]);

export const MODELLI = {
  seahawk: {
    originale: 'modelli/seahawk.glb',
    uscita: 'public/modelli/seahawk.glb',
    // rotore principale: 16,36 m reali / (2 x 983,25) unità misurate
    scala: SCALA_SEAHAWK,
    // origine provvisoria: sotto l'albero del rotore, circa all'altezza del baricentro
    origine: ORIGINE_SEAHAWK,
    // completato con Blender: vetri, piloti, collettivi, ordinate della coda, ombre e usura
    completa: 'tools/blender/seahawk.py',
    // rilievo: rosso e verde = inclinazione, blu = ruvidità. maschera: ombre di contatto, spigoli consumati, sporco (seconda mappa).
    texture: {
      vernice: { colore: 'seahawk-vernice-colore', rilievo: 'seahawk-vernice-dettaglio', maschera: 'seahawk-maschera' },
      abitacolo: { colore: 'seahawk-abitacolo-colore', rilievo: 'seahawk-abitacolo-dettaglio', maschera: 'seahawk-maschera' },
      cabina: { colore: 'seahawk-cabina-colore', rilievo: 'seahawk-cabina-dettaglio', maschera: 'seahawk-maschera' },
      pilota: { colore: 'pilota-colore', rilievo: 'pilota-normali', orm: 'pilota-orm' },
      accessori: { colore: 'accessori-colore', orm: 'accessori-orm' },
    },
    // la vernice e le scritte restano alla qualità più alta
    leggere: ['maschera', 'pilota-colore', 'pilota-orm'],
    parti: [
      { nome: 'mozzo_princ', perno: [-2.3, 445, -256.5], asse: Y, prova: (r) => r.tri !== 763 && dentro(r, -112, 112, 293, 460, -345, -150) && r.hi[1] > 366 },
      { nome: 'pala', numera: 4, padre: 'mozzo_princ', asse: Z, prova: (r) => r.tri === 763 && r.lo[1] > 395 },
      { nome: 'piatto_oscillante', perno: [-2.3, 360, -256.5], asse: X, prova: (r) => dentro(r, -50, 50, 354, 366, -305, -205) },
      // nella realtà il rotore di coda sta a destra, con l'asse inclinato di 20° verso l'alto: qui era a sinistra e dritto
      { nome: 'mozzo_coda', padre: 'coda_pieghevole', perno: [36, 446, 894.7], asse: X, canto: 20, specchia: true, prova: (r) => r.tri !== 246 && dentro(r, -41, -17, 405, 487, 850, 935) },
      { nome: 'pala_coda', numera: 4, padre: 'mozzo_coda', asse: X, specchia: true, prova: (r) => r.tri === 246 && r.hi[0] < -30 && r.lo[2] > 690 },
      { nome: 'portellone_dx', perno: [128, 157, -180], asse: Z, scorre: 95, prova: (r) => dentro(r, 109, 144, 70, 245, -256, -105) },
      { nome: 'verricello', perno: [140, 278, -287], asse: Y, prova: (r) => dentro(r, 130, 150, 260, 290, -325, -250) },
      { nome: 'stabilizzatore', padre: 'coda_pieghevole', perno: [0, 213, 815], asse: X, prova: (r) => sh(r, -0.31, 0.31, 0, 0.14, 8.5, 9.6) },
      { nome: 'stab_sx', padre: 'stabilizzatore', perno: punto(-0.3, 0.07, 8.86), asse: Z, prova: (r) => r.tri === 275 && r.lo[2] > 780 && r.hi[0] < 0 },
      { nome: 'stab_dx', padre: 'stabilizzatore', perno: punto(0.3, 0.07, 8.86), asse: Z, prova: (r) => r.tri === 275 && r.lo[2] > 780 && r.lo[0] > 0 },
      { nome: 'coda_pieghevole', perno: punto(-0.27, 0, 7.29), asse: Y, prova: (r) => sh(r, -3, 3, -1, 3, 7.2, 12) },
      ...[-1, 1].flatMap((lato, i) => [
        { nome: `cloche_${i + 1}`, perno: punto(lato * 0.532, -0.785, -3.136), asse: X, prova: (r) => usa(r, 1) && sh(r, lato * 0.54 - 0.07, lato * 0.54 + 0.07, -0.8, -0.28, -3.16, -2.92) },
        ...[-1, 1].map((p) => ({ nome: `pedale_${i + 1}_${p < 0 ? 'sx' : 'dx'}`, perno: punto(lato * 0.525 + p * 0.07, -0.78, -3.42), asse: X, prova: (r) => usa(r, 1) && sh(r, lato * 0.525 + p * 0.07 - 0.045, lato * 0.525 + p * 0.07 + 0.045, -0.8, -0.58, -3.46, -3.38) })),
      ]),
      { nome: 'ruota_dx', perno: [152, 35, -396.6], asse: X, prova: (r) => r.lo[0] > 141 && dentro(r, 141, 166, -2, 72, -434, -359) },
      { nome: 'ruota_sx', perno: [-152, 35, -396.6], asse: X, prova: (r) => dentro(r, -166, -141, -2, 72, -434, -359) },
      { nome: 'ammort_dx', perno: [132, 70, -484], asse: X, prova: (r) => dentro(r, 122, 145, 10, 124, -493, -374) },
      { nome: 'ammort_sx', perno: [-132, 70, -484], asse: X, prova: (r) => dentro(r, -145, -122, 10, 124, -493, -374) },
      { nome: 'ruota_coda', perno: [0, 24.5, 177], asse: X, prova: (r) => r.tri === 1040 && r.lo[2] > 100 },
      { nome: 'ammort_coda', perno: [0, 85, 205], asse: X, prova: (r) => dentro(r, -10, 10, 15, 90, 145, 215) },
    ],
  },
  ch47: {
    originale: 'modelli/ch47.glb',
    uscita: 'public/modelli/ch47.glb',
    // rotori: 18,3 m reali / (2 x 119,22) unità misurate
    scala: 18.3 / (2 * 119.22),
    origine: [-0.4, 26, -9],
    // completato con Blender: forme arrotondate, oblò e porta veri, rotori, carrelli, ganci, cabina, ombre e usura
    completa: 'tools/blender/chinook.py',
    // triangoli che non si vedono: si tolgono spostando la superficie al massimo di così (metri)
    magro: 0.001,
    // texture nel formato più piccolo da scaricare
    leggere: ['colore', 'maschera', 'orm'],
    // è più grande del Seahawk: da lontano i particolari possono essere più grossi
    grana: 1.6,
    texture: {
      vernice: { colore: 'ch47-disegno', rilievo: 'ch47-disegno-dettaglio', maschera: 'ch47-maschera' },
      cabina: { colore: 'ch47-disegno', rilievo: 'ch47-disegno-dettaglio', maschera: 'ch47-maschera' },
      abitacolo: { colore: 'ch47-disegno', rilievo: 'ch47-disegno-dettaglio', maschera: 'ch47-maschera' },
      fodera: { colore: 'ch47-fodera', rilievo: 'ch47-fodera-dettaglio', maschera: 'ch47-maschera' },
      plancia: { colore: 'ch47-plancia', rilievo: 'ch47-plancia-dettaglio', maschera: 'ch47-maschera' },
      pale: { colore: 'ch47-pale', rilievo: 'ch47-pale-dettaglio', maschera: 'ch47-maschera' },
      meccanica: { colore: 'ch47-accessori-colore', orm: 'ch47-accessori-orm', maschera: 'ch47-maschera' },
      pilota: { colore: 'pilota-colore', rilievo: 'pilota-normali', orm: 'pilota-orm' },
    },
    parti: [
      { nome: 'pala_ant', numera: 3, padre: 'mozzo_ant', asse: Z, prova: (r) => usa(r, 4, 7) && lungo(r) > 50 },
      { nome: 'mozzo_ant', perno: [-0.71, 62, -84.69], asse: Y, prova: (r) => usa(r, 4, 7) },
      { nome: 'pala_post', numera: 3, padre: 'mozzo_post', asse: Z, prova: (r) => usa(r, 5, 6) && lungo(r) > 50 },
      { nome: 'mozzo_post', perno: [-0.38, 76, 68.52], asse: Y, prova: (r) => usa(r, 5, 6) },
      { nome: 'vetri', perno: [0, 26, -9], prova: (r) => usa(r, 0) },
      { nome: 'rampa', perno: [-0.4, 11.5, 42.6], asse: X, prova: (r) => (r.tri === 242 && r.lo[2] > 40) || dentro(r, -16, 16, 0.5, 12, 48, 99) && r.hi[0] - r.lo[0] < 7 && !(r.hi[1] > 8.6 && r.lo[1] < 9.5 && r.hi[2] < 53) },
      { nome: 'ruota_ant_dx', perno: [20.1, 5.6, -36.4], asse: X, prova: (r) => dentro(r, 16.9, 23.3, 1.2, 9.9, -40.8, -32) && r.hi[2] > -34.9 && (r.tri === 106 || r.tri === 6) },
      { nome: 'ruota_ant_sx', perno: [-20.7, 5.6, -36.4], asse: X, prova: (r) => dentro(r, -23.9, -17.5, 1.2, 9.9, -40.8, -32) && r.hi[2] > -34.9 && (r.tri === 106 || r.tri === 6) },
      { nome: 'ruota_post_dx', perno: [21, 5.4, 51.35], asse: X, prova: (r) => dentro(r, 19.9, 22.1, 1, 9.8, 47, 55.8) },
      { nome: 'ruota_post_sx', perno: [-21.4, 5.4, 51.35], asse: X, prova: (r) => dentro(r, -22.6, -20.4, 1, 9.8, 47, 55.8) },
      { nome: 'ammort_ant_dx', perno: [20.1, 13, -36.4], asse: X, prova: (r) => dentro(r, 18.7, 21.4, 4, 13.6, -38, -34.8) && r.lo[1] < 10 },
      { nome: 'ammort_ant_sx', perno: [-20.7, 13, -36.4], asse: X, prova: (r) => dentro(r, -22, -19.4, 4, 13.6, -38, -34.8) && r.lo[1] < 10 },
      { nome: 'ammort_post_dx', perno: [19, 12.5, 51.7], asse: X, prova: (r) => dentro(r, 17.7, 20.1, 4, 12.6, 49.9, 52.8) },
      { nome: 'ammort_post_sx', perno: [-19.4, 12.5, 51.7], asse: X, prova: (r) => dentro(r, -20.6, -18.1, 4, 12.6, 49.9, 52.8) },
      { nome: 'cloche_1', perno: [-7.85, 19.2, -94], asse: X, prova: (r) => r.tri === 65 && r.hi[0] < 0 },
      { nome: 'cloche_2', perno: [5.55, 19.2, -94], asse: X, prova: (r) => r.tri === 65 && r.lo[0] > 0 },
      { nome: 'collettivo_1', perno: [-3.9, 19, -87.2], asse: X, prova: (r) => dentro(r, -4.3, -3.5, 18.7, 20.8, -90.4, -86.6) },
      { nome: 'collettivo_2', perno: [3.2, 19, -87.2], asse: X, prova: (r) => dentro(r, 2.7, 3.6, 18.7, 20.8, -90.4, -86.6) },
    ],
  },
};
