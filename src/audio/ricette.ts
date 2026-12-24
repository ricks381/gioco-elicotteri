import type { Caso } from './attrezzi';
import type { Pezzo, Uscita } from './voci';

/** Un suono breve: su quale volume va, e di che pezzi è fatto. Il caso rende ogni colpo un po' diverso dal precedente. */
interface Ricetta {
  uscita: Uscita;
  pezzi: (caso: Caso) => Pezzo[];
}

const bip = (nota: number, da: number, muore: number, forza: number, pieno = 0.15): Pezzo => ({ nota, da, muore, forza, pieno, sale: 0.006 });
/** Un urto: le frequenze proprie dell'oggetto, che non sono in armonia tra loro, più il rumore del contatto. */
const colpo = (caso: Caso, modi: readonly number[], muore: number, forza: number, urto: number, da = 0): Pezzo[] => [
  ...modi.map((nota, i) => ({ nota: nota * caso.tra(0.97, 1.03), da, muore: (muore * caso.tra(0.8, 1.15)) / (1 + i * 0.4), forza: (forza * caso.tra(0.7, 1.1)) / (1 + i * 0.45) })),
  { soffio: 0.8, nota: modi[Math.min(1, modi.length - 1)]! * 1.7, verso: modi[0]! * 1.2, in: 0.05, da, muore: 0.07, forza: urto },
];
const interfaccia = (pezzi: Pezzo[]): Ricetta => ({ uscita: 'avvisi', pezzi: () => pezzi });
const cosa = (pezzi: (caso: Caso) => Pezzo[], uscita: Uscita = 'elicottero'): Ricetta => ({ uscita, pezzi });

export const RICETTE = {
  // --- pulsanti e conferme
  /** La selezione si sposta di una voce. */
  passo: interfaccia([bip(720, 0, 0.05, 0.05, 0)]),
  tocco: interfaccia([bip(900, 0, 0.07, 0.09, 0)]),
  acceso: interfaccia([bip(620, 0, 0.12, 0.12), bip(930, 0.07, 0.16, 0.12)]),
  spento: interfaccia([bip(620, 0, 0.12, 0.11), bip(415, 0.07, 0.16, 0.11)]),
  bene: interfaccia([bip(660, 0, 0.24, 0.12), bip(880, 0.1, 0.24, 0.12), bip(1320, 0.2, 0.5, 0.11)]),
  attenzione: interfaccia([bip(520, 0, 0.2, 0.16), bip(520, 0.18, 0.2, 0.16)]),
  /** Una stella che si accende, e la missione compiuta. */
  stella: interfaccia([bip(1047, 0, 0.45, 0.1), bip(1568, 0.05, 0.7, 0.09)]),
  compiuta: interfaccia([bip(523, 0, 0.3, 0.12), bip(659, 0.13, 0.3, 0.12), bip(784, 0.26, 0.35, 0.12), bip(1047, 0.42, 1, 0.13)]),
  grave: interfaccia([bip(300, 0, 0.35, 0.22, 0.5), bip(230, 0.22, 0.55, 0.22, 0.5)]),

  // --- avvisi di volo: ognuno ha un suo ritmo e un suo disegno, si riconoscono senza leggere
  /** Tre colpi veloci e uguali, come una sirenetta: i giri calano. */
  giriBassi: interfaccia([0, 0.14, 0.28].map((da) => ({ nota: 1240, da, sale: 0.004, tiene: 0.06, muore: 0.05, forza: 0.17, pieno: 0.35 }))),
  /** Due note gravi e ruvide che scendono: troppo peso. */
  sovraccarico: interfaccia([0, 0.3].map((da) => ({ nota: 330, verso: 240, in: 0.2, da, sale: 0.01, tiene: 0.14, muore: 0.12, forza: 0.26, pieno: 1.2 }))),
  /** "Uuup, uuup": una nota che sale due volte. È quella che gli aerei veri usano per il terreno. */
  terreno: interfaccia([0, 0.42].map((da) => ({ nota: 420, verso: 980, in: 0.3, da, sale: 0.02, tiene: 0.28, muore: 0.05, forza: 0.24, pieno: 0.5 }))),
  /** Campanello calmo a due note, una volta ogni tanto: il carburante. */
  carburante: interfaccia([{ nota: 988, sale: 0.004, muore: 0.9, forza: 0.16 }, { nota: 1976, sale: 0.004, muore: 0.45, forza: 0.05 }, { nota: 784, da: 0.32, sale: 0.004, muore: 1.2, forza: 0.16 }, { nota: 1568, da: 0.32, sale: 0.004, muore: 0.6, forza: 0.05 }]),
  /** Nota che trema: si cade nella propria aria. */
  vortice: interfaccia([{ nota: 560, sale: 0.02, tiene: 0.5, muore: 0.1, forza: 0.2, pieno: 0.4, trema: [13, 0.09] }]),
  /** Radio: il clic di quando si apre e quello di quando si chiude. */
  radioApre: interfaccia([{ soffio: 1.2, nota: 1900, muore: 0.09, forza: 0.55 }, { nota: 1050, muore: 0.09, forza: 0.09 }]),
  radioChiude: interfaccia([{ soffio: 0.9, nota: 1500, verso: 2600, in: 0.12, sale: 0.004, tiene: 0.05, muore: 0.1, forza: 0.32 }]),

  // --- corda, gancio e carichi
  /** Il gancio prende l'anello, poi la sicura scatta. */
  aggancio: cosa((c) => [...colpo(c, [1180, 1930, 2760, 4120], 0.5, 0.17, 0.34), ...colpo(c, [1420, 2350, 3900], 0.3, 0.12, 0.26, 0.11)]),
  sgancio: cosa((c) => colpo(c, [760, 1410, 2230, 3480], 0.42, 0.17, 0.36)),
  /** La corda che si tende di colpo: un "tunf" e la vibrazione che corre nel cavo. */
  tesa: cosa((c) => [...colpo(c, [118, 236, 354, 531, 797], 0.5, 0.3, 0.3), { nota: 640, verso: 180, in: 0.25, muore: 0.35, forza: 0.09, pieno: 0.3 }]),
  metallo: cosa((c) => colpo(c, [142, 236, 412, 688, 1173, 1720], 1.1, 0.26, 0.7)),
  legno: cosa((c) => [...colpo(c, [185, 312, 540, 910], 0.13, 0.34, 0.75), { soffio: 1.5, nota: 1500, muore: 0.03, forza: 0.3 }]),
  sordo: cosa((c) => [...colpo(c, [112, 188, 305], 0.2, 0.5, 0.8), { soffio: 0.6, nota: 620, muore: 0.16, forza: 0.32 }]),
  spruzzo: cosa((c) => [
    { soffio: 0.5, nota: 900, verso: 2600, in: 0.5, sale: 0.02, muore: 0.9, forza: 0.7 },
    { soffio: 0.7, nota: 240, sale: 0.01, muore: 0.35, forza: 0.7 },
    // bolle: note brevi che salgono
    ...Array.from({ length: 7 }, (_, i) => {
      const nota = c.tra(380, 1100);
      return { nota, verso: nota * 1.6, in: 0.08, da: 0.12 + i * 0.07 * c.tra(0.6, 1.4), sale: 0.005, muore: 0.09, forza: 0.07 };
    }),
  ]),

  // --- fusoliera
  /** Ruote a terra: la gomma che prende giri e l'ammortizzatore che si schiaccia. */
  ruote: cosa((c) => [...colpo(c, [98, 164, 270], 0.18, 0.46, 0.5), { soffio: 5, nota: 1050 * c.tra(0.9, 1.1), verso: 760, in: 0.12, sale: 0.006, muore: 0.17, forza: 0.3 }, { soffio: 1, nota: 420, da: 0.05, sale: 0.03, muore: 0.3, forza: 0.12 }]),
  /** Portelli e rampa arrivati in fondo. */
  fineCorsa: cosa((c) => [...colpo(c, [110, 205, 390, 640], 0.22, 0.24, 0.5), ...colpo(c, [860, 1500], 0.12, 0.08, 0.2, 0.07)]),
  schianto: cosa((c) => [
    ...colpo(c, [58, 91, 143, 236, 388, 610], 1.3, 0.55, 1),
    { soffio: 0.5, nota: 1800, verso: 160, in: 1.1, sale: 0.003, tiene: 0.05, muore: 2.4, forza: 1 },
    ...[0.12, 0.27, 0.41, 0.66, 0.95].flatMap((da) => colpo(c, [c.tra(180, 420), c.tra(600, 1300), c.tra(1500, 3000)], 0.45, 0.2, 0.5, da * c.tra(0.85, 1.15))),
  ]),

  // --- lontano
  /** Verso del gabbiano: tre o quattro strilli che scendono. */
  gabbiano: cosa((c) => {
    const base = c.tra(0.88, 1.14);
    const quanti = 2 + Math.round(c.tra(0, 3));
    return Array.from({ length: quanti }, (_, i) => {
      const da = i * c.tra(0.3, 0.36);
      const calo = 1 - i * 0.05;
      return [
        { nota: 1050 * base * calo, verso: 1620 * base * calo, in: 0.07, da, sale: 0.03, tiene: 0.02, muore: 0.09, forza: 0.1, pieno: 0.9, trema: [31, 0.02] as const },
        { nota: 1620 * base * calo, verso: 1080 * base * calo, in: 0.2, da: da + 0.07, sale: 0.02, tiene: 0.08, muore: 0.16, forza: 0.12, pieno: 0.9, trema: [31, 0.025] as const },
      ];
    }).flat();
  }, 'ambiente'),
  /** Campana del paese: la nota più bassa, la terza minore e le altre che la fanno suonare di bronzo. */
  campana: cosa(() => [[0.5, 5, 0.4], [1, 4, 1], [1.19, 2.6, 0.7], [1.5, 1.8, 0.4], [2, 1.6, 0.55], [2.74, 0.8, 0.25], [4.1, 0.4, 0.15]].map(([k, muore, f]) => ({ nota: 392 * k!, muore: muore! * 1.6, forza: 0.11 * f!, sale: 0.003 })), 'ambiente'),
  /** Tuono lontano. */
  tuono: cosa((c) => [0, 0.5, 1.1, 2].map((da, i) => ({ soffio: 0.7, nota: c.tra(120, 210), verso: 70, in: 3, da: da * c.tra(0.7, 1.3), sale: 0.08 + i * 0.15, tiene: 0.2, muore: 4.5, forza: 2 / (1 + i * 0.5) })), 'ambiente'),
  /** Sirena di una nave nel porto. */
  sirena: cosa(() => [{ nota: 146, sale: 0.3, tiene: 1.9, muore: 1.2, forza: 0.12, pieno: 1.4 }, { nota: 184, sale: 0.35, tiene: 1.8, muore: 1.1, forza: 0.08, pieno: 1.2 }], 'ambiente'),
} satisfies Record<string, Ricetta>;

export type Suono = keyof typeof RICETTE;
export const SUONI = Object.keys(RICETTE) as Suono[];
