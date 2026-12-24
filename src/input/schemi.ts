import { AZIONI, ID_AZIONI, type IdAzione } from './azioni';

/** Tasti di un controller Xbox nell'ordine "standard" del browser. Il tasto Xbox e Condividi non ci sono: sono di iPadOS. */
export const TASTI = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'Su', 'Giu', 'Sinistra', 'Destra'] as const;
export type Tasto = (typeof TASTI)[number];
export type Lato = 'sinistra' | 'destra';
/** Pezzo del controller che si può disegnare: un tasto o una levetta. */
export type Pezzo = Tasto | 'LS' | 'RS';

/** Cosa fa un tasto: `breve` al tocco (se c'è anche `lungo`, scatta al rilascio), `lungo` tenendo premuto, `tiene` finché resta giù. */
export interface Funzioni {
  breve?: IdAzione;
  lungo?: IdAzione;
  tiene?: IdAzione;
}
export type Mappa = Readonly<Record<Tasto, Funzioni>>;
/** Uso di una levetta. `saliRuota` = in verticale sale e scende, ai lati ruota. */
export type Uso = IdAzione | 'saliRuota' | null;
export interface Schema {
  levette: Readonly<Record<Lato, Uso>>;
  tasti: Mappa;
}

const vuota = (): Record<Tasto, Funzioni> => Object.fromEntries(TASTI.map((t) => [t, {}])) as Record<Tasto, Funzioni>;
const schema = (sinistra: Uso, destra: Uso, tasti: Partial<Record<Tasto, Funzioni>>): Schema => ({ levette: { sinistra, destra }, tasti: { ...vuota(), ...tasti } });

export const CLASSICO: Schema = schema('inclina', 'guarda', {
  RT: { tiene: 'sali' },
  LT: { tiene: 'scendi' },
  LB: { tiene: 'ruotaSinistra' },
  RB: { tiene: 'ruotaDestra' },
  A: { breve: 'gancio' },
  B: { breve: 'riquadro', lungo: 'emergenza' },
  X: { breve: 'portellone', lungo: 'cambia' },
  Y: { breve: 'hovering', lungo: 'motore' },
  Su: { tiene: 'recupera' },
  Giu: { tiene: 'cala' },
  Sinistra: { breve: 'luci', lungo: 'faro' },
  Destra: { breve: 'verricello', lungo: 'pieghe' },
  L3: { breve: 'fini' },
  R3: { breve: 'telecamera', lungo: 'zoom' },
  View: { breve: 'mappa', lungo: 'ruota' },
  Menu: { breve: 'pausa' },
});

/** Come il Classico, tranne levette, grilletti e dorsali. Lo zoom sta su LB con i grilletti, perché la levetta destra pilota. */
export const SIMULATORE: Schema = schema('saliRuota', 'inclina', {
  ...CLASSICO.tasti,
  RT: { tiene: 'recupera' },
  LT: { tiene: 'cala' },
  RB: { tiene: 'finiTenuti' },
  LB: { tiene: 'sguardo' },
  R3: { breve: 'telecamera' },
});

/** Schermate con i tasti sempre uguali, in tutti gli schemi. */
export const FISSI = {
  menu: schema('naviga', 'scorri', {
    A: { breve: 'conferma' },
    B: { breve: 'indietro' },
    LB: { breve: 'schedaPrima' },
    RB: { breve: 'schedaDopo' },
    Menu: { breve: 'chiudi' },
    Su: { tiene: 'menuSu' },
    Giu: { tiene: 'menuGiu' },
    Sinistra: { tiene: 'menuSinistra' },
    Destra: { tiene: 'menuDestra' },
  }),
  vetrina: schema('naviga', 'giraVetrina', {
    A: { breve: 'conferma' },
    B: { breve: 'indietro' },
    LB: { breve: 'schedaPrima' },
    RB: { breve: 'schedaDopo' },
    LT: { tiene: 'allontanaVetrina' },
    RT: { tiene: 'avvicinaVetrina' },
    Su: { tiene: 'menuSu' },
    Giu: { tiene: 'menuGiu' },
    Sinistra: { tiene: 'menuSinistra' },
    Destra: { tiene: 'menuDestra' },
  }),
  foto: schema('fotoMuovi', 'fotoGuarda', {
    LT: { tiene: 'fotoScende' },
    RT: { tiene: 'fotoSale' },
    LB: { tiene: 'fotoInclinaSinistra' },
    RB: { tiene: 'fotoInclinaDestra' },
    Su: { tiene: 'fotoAvvicina' },
    Giu: { tiene: 'fotoAllontana' },
    X: { breve: 'fotoNascondi' },
    A: { breve: 'fotoScatta' },
    B: { breve: 'fotoEsci' },
  }),
  mappa: schema('mappaCursore', null, {
    LT: { tiene: 'mappaAllontana' },
    RT: { tiene: 'mappaAvvicina' },
    A: { breve: 'mappaDestinazione' },
    X: { breve: 'mappaParti' },
    B: { breve: 'mappaChiudi' },
    View: { breve: 'mappaChiudi' },
  }),
} as const satisfies Record<string, Schema>;

/** Voci della ruota delle azioni: tutto ciò che non ha un tasto suo. In alto la prima, poi in senso orario. Quelle future non compaiono. */
export const RUOTA: readonly IdAzione[] = ['foto', 'ricentra', 'ingrandisci', 'orientaFaro', 'porta', 'faiScendere', 'rifornisci', 'oraMeteo', 'riparti', 'riordina', 'modalita', 'hud', 'comandi'];

/** Come si fa un'azione: il pezzo da usare, se va tenuto premuto, e l'eventuale tasto da tenere insieme. */
export interface Gesto {
  pezzo: Pezzo;
  tenuto?: boolean;
  verso?: 'su' | 'giu' | 'sinistra' | 'destra';
  con?: Tasto;
  /** Voce della ruota che si apre tenendo premuto `pezzo`. */
  inRuota?: boolean;
}

export const levettaDi = (lato: Lato): Pezzo => (lato === 'sinistra' ? 'LS' : 'RS');
export function dove(m: Mappa, a: IdAzione): { tasto: Tasto; posto: keyof Funzioni } | null {
  for (const tasto of TASTI) for (const posto of ['breve', 'lungo', 'tiene'] as const) if (m[tasto][posto] === a) return { tasto, posto };
  return null;
}
const latoDi = (s: Schema, uso: Uso): Lato | null => (s.levette.sinistra === uso ? 'sinistra' : s.levette.destra === uso ? 'destra' : null);

/** Tutti i modi di fare un'azione con uno schema. Vuoto = non si può fare. */
export function gesti(s: Schema, a: IdAzione): Gesto[] {
  const esce: Gesto[] = [];
  const lato = latoDi(s, a);
  if (lato) esce.push({ pezzo: levettaDi(lato) });
  const d = dove(s.tasti, a);
  const guarda = latoDi(s, 'guarda');
  if (d) {
    if (a === 'zoom') {
      if (guarda) esce.push({ pezzo: levettaDi(guarda), con: d.tasto });
    } else esce.push({ pezzo: d.tasto, tenuto: d.posto === 'lungo' });
  }
  const saliRuota = latoDi(s, 'saliRuota');
  const versi = { sali: 'su', scendi: 'giu', ruotaSinistra: 'sinistra', ruotaDestra: 'destra' } as const;
  if (saliRuota && a in versi) esce.push({ pezzo: levettaDi(saliRuota), verso: versi[a as keyof typeof versi] });
  const sguardo = dove(s.tasti, 'sguardo');
  const inclina = latoDi(s, 'inclina');
  if (sguardo && a === 'guarda' && inclina) esce.push({ pezzo: levettaDi(inclina), con: sguardo.tasto });
  if (sguardo && a === 'zoom') esce.push({ pezzo: 'RT', con: sguardo.tasto });
  const ruota = dove(s.tasti, 'ruota');
  if (ruota && RUOTA.includes(a)) esce.push({ pezzo: ruota.tasto, tenuto: true, inRuota: true });
  return esce;
}

/** Dove si trova il comando di un'azione, in qualunque schermata viva. */
export function gestiOvunque(volo: Schema, a: IdAzione): Gesto[] {
  const { contesto } = AZIONI[a];
  if (contesto === 'volo') return gesti(volo, a);
  if (contesto === 'menu') return [...gesti(FISSI.menu, a), ...gesti(FISSI.vetrina, a)];
  return gesti(FISSI[contesto], a);
}

/** Azioni che servono solo a uno schema: nell'altro la stessa cosa si fa in un altro modo. */
export const ALTERNATIVE: Partial<Record<IdAzione, IdAzione>> = { finiTenuti: 'fini', sguardo: 'guarda' };

/** Levette scambiate di lato, con i loro tasti L3 e R3. */
export function scambiate(s: Schema): Schema {
  return { levette: { sinistra: s.levette.destra, destra: s.levette.sinistra }, tasti: { ...s.tasti, L3: s.tasti.R3, R3: s.tasti.L3 } };
}

export interface Assegnata {
  esito: 'fatto' | 'uguale' | 'vietato';
  /** Azioni che si spostano al posto di quella scelta. */
  scambiate: IdAzione[];
  mappa: Mappa;
  perche?: string;
}

const vuoto = (f: Funzioni): boolean => !f.breve && !f.lungo && !f.tiene;

/** Sposta un'azione su un altro tasto. Se è già usato le due si scambiano, così nessuna resta mai senza comando. */
export function assegna(m: Mappa, a: IdAzione, verso: Tasto): Assegnata {
  const da = dove(m, a);
  if (!da) return { esito: 'vietato', scambiate: [], mappa: m, perche: 'Questa azione non ha un tasto suo' };
  if (da.tasto === verso) return { esito: 'uguale', scambiate: [], mappa: m };
  const nuova: Record<Tasto, Funzioni> = structuredClone(m) as Record<Tasto, Funzioni>;
  let mosse: (IdAzione | undefined)[];
  if (da.posto === 'tiene' || m[verso].tiene) {
    // un comando che vale finché si tiene occupa tutto il tasto: si scambiano i due tasti interi
    nuova[verso] = { ...m[da.tasto] };
    nuova[da.tasto] = { ...m[verso] };
    mosse = [m[verso].breve, m[verso].lungo, m[verso].tiene];
  } else {
    const altra = m[verso][da.posto];
    nuova[verso] = { ...m[verso], [da.posto]: a };
    nuova[da.tasto] = { ...m[da.tasto] };
    if (altra) nuova[da.tasto][da.posto] = altra;
    else delete nuova[da.tasto][da.posto];
    mosse = [altra];
  }
  const scoperto = (['Menu', 'B'] as const).find((t) => vuoto(nuova[t]));
  if (scoperto) return { esito: 'vietato', scambiate: [], mappa: m, perche: `Il tasto ${scoperto} non può restare senza funzione` };
  return { esito: 'fatto', scambiate: mosse.filter((x) => x !== undefined), mappa: nuova };
}

/** Una mappa salvata va bene solo se ha le stesse azioni di quella da cui è nata, ognuna una volta sola e in un posto adatto. */
export function mappaValida(x: unknown, base: Mappa): x is Mappa {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as Record<string, Funzioni | undefined>;
  const elenco = (k: Mappa) => TASTI.flatMap((t) => (['breve', 'lungo', 'tiene'] as const).filter((p) => k[t][p]).map((p) => `${p === 'tiene' ? 'tiene' : 'scatta'}:${k[t][p]}`)).sort();
  if (!TASTI.every((t) => typeof m[t] === 'object' && m[t] !== null && !(m[t].tiene && (m[t].breve || m[t].lungo)))) return false;
  if (vuoto(m.Menu!) || vuoto(m.B!)) return false;
  const k = m as unknown as Mappa;
  if (TASTI.some((t) => Object.values(k[t]).some((a) => !ID_AZIONI.includes(a as IdAzione)))) return false;
  return elenco(k).join() === elenco(base).join();
}
