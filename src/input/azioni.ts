/**
 * Elenco unico di tutto ciò che si può fare nel gioco.
 * Dita, controller e tastiera sono tre sorgenti: producono queste azioni, e il resto del gioco legge solo queste, mai i pulsanti.
 * Chi aggiunge un'azione deve darle un comando sul controller (`schemi.ts`) e uno sul touch (`TOCCO`, qui sotto): lo controlla `test/azioni.test.ts`.
 */
export type Contesto = 'volo' | 'menu' | 'mappa' | 'foto';
/** asse = in proporzione a quanto si spinge; pressione = scatta una volta; tieni = vale finché si tiene premuto. */
export type Tipo = 'asse' | 'pressione' | 'tieni';

interface Voce {
  nome: string;
  tipo: Tipo;
  contesto: Contesto;
  /** Fase del progetto in cui nasce. */
  fase: number;
  /** Ha già il tasto riservato, ma non esiste ancora: non compare mai a schermo. */
  futura?: true;
}

const volo = (nome: string, tipo: Tipo, fase: number, futura?: true): Voce => ({ nome, tipo, contesto: 'volo', fase, futura });
const menu = (nome: string, tipo: Tipo): Voce => ({ nome, tipo, contesto: 'menu', fase: 0 });
const foto = (nome: string, tipo: Tipo): Voce => ({ nome, tipo, contesto: 'foto', fase: 1 });
const mappa = (nome: string, tipo: Tipo): Voce => ({ nome, tipo, contesto: 'mappa', fase: 5 });

const ELENCO = {
  // --- pilotare
  inclina: volo('Inclina', 'asse', 1),
  sali: volo('Sali', 'asse', 1),
  scendi: volo('Scendi', 'asse', 1),
  ruotaSinistra: volo('Ruota a sinistra', 'tieni', 1),
  ruotaDestra: volo('Ruota a destra', 'tieni', 1),
  hovering: volo('Hovering', 'pressione', 1),
  fini: volo('Comandi fini', 'pressione', 1),
  finiTenuti: volo('Comandi fini finché tieni', 'tieni', 1),
  motore: volo('Motore acceso / spento', 'pressione', 1),
  modalita: volo('Assistita / Realistica', 'pressione', 1),

  // --- corda, gancio e verricello
  gancio: volo('Aggancia / sgancia', 'pressione', 4),
  emergenza: volo('Sgancio di emergenza', 'pressione', 4),
  recupera: volo('Accorcia la corda', 'tieni', 4),
  cala: volo('Allunga la corda', 'tieni', 4),
  verricello: volo('Gancio o verricello', 'pressione', 4),
  faiScendere: volo('Fai scendere la persona', 'pressione', 4),
  riquadro: volo('Vista dal gancio sì / no', 'pressione', 4),
  ingrandisci: volo('Ingrandisci la vista dal gancio', 'pressione', 4),
  riordina: volo('Rimetti a posto gli oggetti', 'pressione', 4),

  // --- impianti
  portellone: volo('Portellone / rampa', 'pressione', 2),
  porta: volo('Porta anteriore', 'pressione', 3),
  pieghe: volo('Ripiega pale e coda', 'pressione', 2),
  luci: volo('Luci', 'pressione', 2),
  faro: volo('Faro', 'pressione', 2),
  orientaFaro: volo('Orienta il faro', 'pressione', 2),

  // --- telecamere e strumenti
  guarda: volo('Telecamera', 'asse', 1),
  sguardo: volo('Guarda attorno finché tieni', 'tieni', 1),
  zoom: volo('Zoom', 'tieni', 1),
  telecamera: volo('Cambia telecamera', 'pressione', 1),
  ricentra: volo('Ricentra la telecamera', 'pressione', 1),
  foto: volo('Modalità foto', 'pressione', 1),
  hud: volo('Strumenti a schermo', 'pressione', 1),

  // --- partita
  cambia: volo('Cambia elicottero', 'pressione', 1),
  rifornisci: volo('Rifornimento', 'pressione', 1),
  riparti: volo('Riparti dalla base', 'pressione', 1),
  comandi: volo('Elenco dei comandi', 'pressione', 1),
  ruota: volo('Ruota delle azioni', 'tieni', 1),
  pausa: volo('Pausa', 'pressione', 1),
  mappa: volo('Mappa', 'pressione', 5),
  oraMeteo: volo('Ora e meteo', 'pressione', 6),

  // --- menu e ogni altra schermata
  menuSu: menu('Selezione su', 'tieni'),
  menuGiu: menu('Selezione giù', 'tieni'),
  menuSinistra: menu('Selezione a sinistra, cursore meno', 'tieni'),
  menuDestra: menu('Selezione a destra, cursore più', 'tieni'),
  naviga: menu('Sposta la selezione', 'asse'),
  conferma: menu('Conferma', 'pressione'),
  indietro: menu('Indietro', 'pressione'),
  chiudi: menu('Chiudi', 'pressione'),
  schedaPrima: menu('Scheda precedente', 'pressione'),
  schedaDopo: menu('Scheda successiva', 'pressione'),
  scorri: menu('Scorri la pagina', 'asse'),
  giraVetrina: menu('Gira attorno all’elicottero', 'asse'),
  avvicinaVetrina: menu('Avvicina', 'asse'),
  allontanaVetrina: menu('Allontana', 'asse'),

  // --- modalità foto
  fotoMuovi: foto('Sposta la telecamera', 'asse'),
  fotoGuarda: foto('Gira la telecamera', 'asse'),
  fotoSale: foto('Sali', 'asse'),
  fotoScende: foto('Scendi', 'asse'),
  fotoInclinaSinistra: foto('Inclina a sinistra', 'tieni'),
  fotoInclinaDestra: foto('Inclina a destra', 'tieni'),
  fotoAvvicina: foto('Zoom più', 'tieni'),
  fotoAllontana: foto('Zoom meno', 'tieni'),
  fotoNascondi: foto('Nascondi l’interfaccia', 'pressione'),
  fotoScatta: foto('Scatta', 'pressione'),
  fotoEsci: foto('Esci dalle foto', 'pressione'),

  // --- mappa
  mappaCursore: mappa('Muovi il cursore', 'asse'),
  mappaAvvicina: mappa('Avvicina', 'asse'),
  mappaAllontana: mappa('Allontana', 'asse'),
  mappaDestinazione: mappa('Metti la destinazione', 'pressione'),
  mappaParti: mappa('Parti da qui', 'pressione'),
  mappaChiudi: mappa('Chiudi la mappa', 'pressione'),
} satisfies Record<string, Voce>;

export type IdAzione = keyof typeof ELENCO;
export const AZIONI: Readonly<Record<IdAzione, Voce>> = ELENCO;
export const ID_AZIONI = Object.keys(ELENCO) as IdAzione[];
export const esiste = (a: IdAzione): boolean => !AZIONI[a].futura;

/**
 * Comando con le dita di ogni azione che esiste.
 * `pulsante` = c'è un pulsante con `data-azione` uguale al nome dell'azione (lo cerca `tools/controller.mjs`); `gesto` = si fa trascinando o toccando altro.
 */
export const TOCCO: Readonly<Partial<Record<IdAzione, { pulsante: string } | { gesto: string }>>> = {
  inclina: { gesto: 'leva destra' },
  sali: { gesto: 'leva sinistra in su' },
  scendi: { gesto: 'leva sinistra in giù' },
  ruotaSinistra: { gesto: 'leva sinistra a sinistra' },
  ruotaDestra: { gesto: 'leva sinistra a destra' },
  hovering: { pulsante: 'Hovering' },
  fini: { pulsante: 'pannello, Comandi fini' },
  finiTenuti: { gesto: 'pannello, Comandi fini' },
  motore: { pulsante: 'pannello, Accendi o Spegni i motori' },
  modalita: { pulsante: 'Impostazioni, Pilotaggio' },

  gancio: { pulsante: 'Gancio' },
  emergenza: { gesto: 'tieni premuto Sgancia' },
  recupera: { pulsante: 'freccia su' },
  cala: { pulsante: 'freccia giù' },
  verricello: { pulsante: 'pannello, Usa il verricello o Torna al gancio' },
  faiScendere: { pulsante: 'pannello, Fai scendere la persona' },
  riquadro: { pulsante: 'crocetta del riquadro, e pannello' },
  ingrandisci: { pulsante: 'tocca il riquadro' },
  riordina: { pulsante: 'pannello, Rimetti a posto gli oggetti' },

  portellone: { pulsante: 'pannello, Apri o Chiudi' },
  porta: { pulsante: 'pannello, Apri o Chiudi la porta' },
  pieghe: { pulsante: 'pannello, Ripiega pale e coda' },
  luci: { pulsante: 'Luci, Luci di posizione' },
  faro: { pulsante: 'Luci, Faro' },
  orientaFaro: { pulsante: 'Luci, Orienta il faro' },

  guarda: { gesto: 'un dito al centro' },
  sguardo: { gesto: 'un dito al centro' },
  zoom: { gesto: 'due dita' },
  telecamera: { pulsante: 'Telecamera' },
  ricentra: { pulsante: 'Telecamera, Ricentra' },
  foto: { pulsante: 'Telecamera, Foto' },
  hud: { pulsante: 'Impostazioni, Strumenti' },

  cambia: { pulsante: 'pannello, Passa all’altro elicottero' },
  rifornisci: { pulsante: 'pannello, Fai il pieno' },
  riparti: { pulsante: 'pannello, Riparti dalla base' },
  comandi: { pulsante: 'pausa, Comandi' },
  ruota: { pulsante: 'Motore ed elicottero' },
  pausa: { pulsante: 'Pausa' },
  mappa: { pulsante: 'Mappa' },
  oraMeteo: { pulsante: 'pannello, Ora e meteo' },

  menuSu: { gesto: 'tocca la voce' },
  menuGiu: { gesto: 'tocca la voce' },
  menuSinistra: { gesto: 'tocca la voce, trascina il cursore' },
  menuDestra: { gesto: 'tocca la voce, trascina il cursore' },
  naviga: { gesto: 'tocca la voce' },
  conferma: { gesto: 'tocca la voce' },
  indietro: { gesto: 'tocca Chiudi' },
  chiudi: { gesto: 'tocca Chiudi' },
  schedaPrima: { gesto: 'tocca la scheda' },
  schedaDopo: { gesto: 'tocca la scheda' },
  scorri: { gesto: 'trascina la pagina' },
  giraVetrina: { gesto: 'un dito gira' },
  avvicinaVetrina: { gesto: 'allarga due dita' },
  allontanaVetrina: { gesto: 'stringi due dita' },

  fotoMuovi: { gesto: 'due dita spostano' },
  fotoGuarda: { gesto: 'un dito gira' },
  fotoSale: { gesto: 'due dita in giù' },
  fotoScende: { gesto: 'due dita in su' },
  fotoInclinaSinistra: { gesto: 'ruota due dita' },
  fotoInclinaDestra: { gesto: 'ruota due dita' },
  fotoAvvicina: { gesto: 'allarga due dita' },
  fotoAllontana: { gesto: 'stringi due dita' },
  fotoNascondi: { pulsante: 'Nascondi' },
  fotoScatta: { pulsante: 'Scatta' },
  fotoEsci: { pulsante: 'Esci' },

  mappaCursore: { gesto: 'tocca un punto, trascina per spostarti' },
  mappaAvvicina: { gesto: 'allarga due dita' },
  mappaAllontana: { gesto: 'stringi due dita' },
  mappaDestinazione: { pulsante: 'Metti la destinazione' },
  mappaParti: { pulsante: 'Parti da qui' },
  mappaChiudi: { pulsante: 'Chiudi' },
};
