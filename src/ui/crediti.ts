import { el, tastoChiudi } from './dom';

interface Credito {
  titolo: string;
  autore: string;
  licenza: string;
  link: string;
  nota: string;
}

export const CREDITI: readonly Credito[] = [
  {
    titolo: 'SH-60B Seahawk Helicopter',
    autore: 'Muhamad Mirza Arrafi',
    licenza: 'CC BY 4.0',
    link: 'https://sketchfab.com/3d-models/sh-60b-seahawk-helicopter-558373489bc145e292342efbe4b982ed',
    nota: 'Modificato: scala, orientamento, parti mobili separate, coda pieghevole, rotore di coda spostato a destra, compressione. Aggiunti vetri, piloti, luci e dettagli.',
  },
  {
    titolo: 'Boeing CH-47 Chinook Military Transport Aircraft',
    autore: 'Muhamad Mirza Arrafi',
    licenza: 'CC BY 4.0',
    link: 'https://sketchfab.com/3d-models/boeing-ch-47-chinook-military-transport-aircraft-cdac73e931f6482e86960a326fef73bf',
    nota: 'Modificato: scala, orientamento, parti mobili separate, forme arrotondate, compressione. Aggiunti rotori, carrelli, porta anteriore, oblò, cruscotto, piloti, luci e dettagli.',
  },
  {
    titolo: 'Concrete Floor Worn 001',
    autore: 'Dimitrios Savva e Rico Cilliers (Poly Haven)',
    licenza: 'CC0',
    link: 'https://polyhaven.com/a/concrete_floor_worn_001',
    nota: 'Cemento del piazzale.',
  },
  { titolo: 'Barrel 03', autore: 'Serhii Khromov (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/barrel_03', nota: 'Il barile.' },
  { titolo: 'Covered Car', autore: 'MP (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/covered_car', nota: "L'automobile sotto il telo." },
  { titolo: 'Namaqualand Boulder 04', autore: 'Jenelle van Heerden (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/namaqualand_boulder_04', nota: 'Il masso.' },
  { titolo: 'Cement Bag', autore: 'PierreB3D (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/cement_bag', nota: 'Sacchi nella rete di merci.' },
  { titolo: 'Metal Jerrycan Green', autore: 'Ulan Cabanilla (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/metal_jerrycan_green', nota: 'Taniche nella rete di merci.' },
  { titolo: 'Wooden Military Crate', autore: 'Prabhjinder Singh (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/wooden_military_crate', nota: 'Casse nella rete di merci.' },
  { titolo: 'Old Military Crate', autore: 'Jack Mavar (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/old_military_crate', nota: 'Casse nella rete di merci.' },
  { titolo: 'Plastic Crate 02', autore: 'Fabi_G (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/plastic_crate_02', nota: 'Casse nella rete di merci.' },
  { titolo: 'Old Tyre', autore: 'MP (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/old_tyre', nota: 'Pneumatico nella rete di merci.' },
  { titolo: 'Rough Wood', autore: 'Rob Tuytel (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/rough_wood', nota: 'Legno della cassa e del bancale.' },
  { titolo: 'Pine Bark', autore: 'Dimitrios Savva (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/pine_bark', nota: 'Corteccia dei tronchi e dei pini.' },
  { titolo: 'Aerial Beach 01', autore: 'Rob Tuytel (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/aerial_beach_01', nota: 'Sabbia della spiaggia e del deserto.' },
  { titolo: 'Leafy Grass', autore: 'Charlotte Baglioni (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/leafy_grass', nota: 'Erba dei prati.' },
  { titolo: 'Withered Grass', autore: 'Charlotte Baglioni (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/withered_grass', nota: 'Erba secca.' },
  { titolo: 'Sparse Grass', autore: 'Amal Kumar (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/sparse_grass', nota: 'Sottobosco.' },
  { titolo: 'Marble Cliff 01', autore: 'Amal Kumar (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/marble_cliff_01', nota: 'Roccia di montagne e scogliere.' },
  { titolo: 'Ganges River Pebbles', autore: 'Amal Kumar (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/ganges_river_pebbles', nota: 'Ghiaia di torrente e riva.' },
  { titolo: 'Brown Mud 03', autore: 'Rob Tuytel (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/brown_mud_03', nota: 'Fango.' },
  { titolo: 'Brown Mud Dry', autore: 'Rob Tuytel (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/brown_mud_dry', nota: 'Terra dei campi arati e delle strade bianche.' },
  { titolo: 'Snow 02', autore: 'Rob Tuytel (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/snow_02', nota: 'Neve sulle cime.' },
  { titolo: 'Asphalt 02', autore: 'Rob Tuytel (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/asphalt_02', nota: 'Asfalto di strade e pista.' },
  { titolo: 'Painted Plaster Wall', autore: 'Amal Kumar (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/painted_plaster_wall', nota: 'Intonaco delle case.' },
  { titolo: 'Clay Roof Tiles 02', autore: 'Amal Kumar (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/clay_roof_tiles_02', nota: 'Tegole.' },
  { titolo: 'Old Stone Wall', autore: 'Charlotte Baglioni (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/old_stone_wall', nota: 'Muri di pietra.' },
  { titolo: 'Weathered Planks', autore: 'Dario Barresi e Dimitrios Savva (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/weathered_planks', nota: 'Assi di legno.' },
  { titolo: 'Corrugated Iron 02', autore: 'Jenelle van Heerden e Sergej Majboroda (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/corrugated_iron_02', nota: 'Lamiera di hangar e capannoni.' },
  { titolo: 'Concrete Wall 008', autore: 'Dario Barresi e Charlotte Baglioni (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/concrete_wall_008', nota: 'Cemento di banchine e muri.' },
  { titolo: 'Cobblestone Floor 08', autore: 'Rob Tuytel (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/cobblestone_floor_08', nota: 'Ciottoli della piazza e dei vicoli.' },
  { titolo: 'Bark Brown 01', autore: 'Rob Tuytel (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/bark_brown_01', nota: 'Corteccia degli alberi.' },
  { titolo: 'Bark Brown 02', autore: 'Rob Tuytel (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/bark_brown_02', nota: 'Corteccia degli alberi.' },
  { titolo: 'Fir Sapling', autore: 'Rico Cilliers e Rob Tuytel (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/fir_sapling', nota: 'Rami degli abeti.' },
  { titolo: 'Pine Sapling Small', autore: 'Rico Cilliers e Rob Tuytel (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/pine_sapling_small', nota: 'Rami dei pini.' },
  { titolo: 'Searsia Lucida', autore: 'James Ray Cock e Jenelle van Heerden (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/searsia_lucida', nota: 'Fronde di alberi e cespugli.' },
  { titolo: 'Othonna Cerarioides', autore: 'James Ray Cock e Jenelle van Heerden (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/othonna_cerarioides', nota: 'Chiome dei cipressi.' },
  { titolo: 'Grass Medium 02', autore: 'Rico Cilliers (Poly Haven)', licenza: 'CC0', link: 'https://polyhaven.com/a/grass_medium_02', nota: "Ciuffi d'erba." },
  { titolo: 'Three.js', autore: 'mrdoob e collaboratori', licenza: 'MIT', link: 'https://threejs.org', nota: 'Grafica 3D, formule del cielo e delle nuvole.' },
  { titolo: 'Rapier', autore: 'Dimforge', licenza: 'Apache 2.0', link: 'https://rapier.rs', nota: 'Fisica.' },
  { titolo: 'Basis Universal', autore: 'Binomial', licenza: 'Apache 2.0', link: 'https://github.com/BinomialLLC/basis_universal', nota: 'Compressione delle texture.' },
];

const LICENZE: Record<string, string> = {
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/deed.it',
  CC0: 'https://creativecommons.org/publicdomain/zero/1.0/deed.it',
};

const collegamento = (testo: string, href: string) => {
  const a = el('a', '', testo);
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  return a;
};

export function mostraCrediti(): void {
  const pagina = el('section', 'pagina', el('header', '', el('h1', '', 'Crediti'), tastoChiudi(() => pagina.remove())));
  const lista = el('ul', 'crediti');
  for (const c of CREDITI) {
    const url = LICENZE[c.licenza];
    lista.append(el('li', '', el('h2', '', collegamento(c.titolo, c.link)), el('p', '', `di ${c.autore} · `, url ? collegamento(c.licenza, url) : c.licenza), el('p', 'nota', c.nota)));
  }
  pagina.append(lista, el('p', 'nota', 'I suoni sono tutti calcolati dal gioco mentre voli: non c’è nessuna registrazione.'));
  document.body.append(pagina);
}
