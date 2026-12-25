import { CONFIG } from '../config';
import type { Gioco } from '../core/gioco';
import { salvaImpostazioni } from '../core/impostazioni';
import type { Avviso, Sessione } from '../core/sessione';
import type { IdAzione } from '../input/azioni';
import type { Pilota } from '../input/pilota';
import type { Telecamera } from '../core/telecamere';
import { ELICOTTERI, type IdElicottero } from '../vehicles/dati';
import type { ComandiGancio } from './gancio';
import { testoOra } from './oraMeteo';
import { suona } from '../audio/motore';
import { NOMI_METEO } from '../world/meteo';

interface Voce {
  fai: (s: Sessione) => void;
  /** Perché adesso non si può fare, da leggere al pilota. */
  perche?: (s: Sessione) => string | null;
  /** Nome che dice cosa succederà toccando adesso. */
  nome?: (s: Sessione) => string;
  /** Com'è adesso. */
  stato?: (s: Sessione) => string;
  /** Falso = questo elicottero non ce l'ha proprio. */
  esiste?: (s: Sessione) => boolean;
}

/** Ciò che le azioni chiedono all'interfaccia. */
export interface Interfaccia {
  avvisa(a: Avviso): void;
  inquadra(t: Telecamera): void;
  pausa(): void;
  comandi(): void;
  mappa(): void;
  cambiate(): void;
  /** L'elicottero ai comandi è cambiato o è ripartito. */
  ricollega(): void;
  orientaFaro(): void;
  oraMeteo(): void;
  /** In missione: tutto da capo. */
  riprova(): void;
}

/** Ciò che una missione ha già deciso, con la spiegazione per chi ci prova. */
const FUORI_MISSIONE: Partial<Record<IdAzione, string>> = {
  cambia: 'In missione l’elicottero è già scelto',
  riordina: 'In missione gli oggetti stanno dove servono',
  oraMeteo: 'In missione l’ora e il tempo sono già scelti',
  faiScendere: 'Scendono da soli quando arrivi',
};

const altro = (s: Sessione): IdElicottero => (s.attivo === 'ch47' ? 'seahawk' : 'ch47');
const gira = (s: Sessione) => ['acceso', 'avviamento'].includes(s.volo.motore.stato);
/** Telecamere del giro con il tasto: le foto sono una modalità a parte. */
const GIRO: readonly Telecamera[] = ['esterna', 'abitacolo', 'gancio', 'portellone', 'cinematica'];

/** Tutto ciò che si può fare in volo una volta sola. Pannelli a schermo, controller e tastiera passano tutti da qui. */
export class AzioniVolo {
  constructor(private readonly gioco: Gioco, private readonly pilota: Pilota, private readonly gancio: ComandiGancio, private readonly ui: Interfaccia) {}

  private dico(testo: string, tono: Avviso['tono'] = 'normale', dura?: number): void {
    this.ui.avvisa({ testo, tono, dura });
  }

  private readonly voci: Partial<Record<IdAzione, Voce>> = {
    hovering: {
      fai: (s) => {
        const acceso = this.pilota.hovering(s.volo);
        suona(acceso ? 'acceso' : 'spento');
        this.dico(acceso ? 'Hovering attivo: resta fermo, spostamenti lenti e precisi' : 'Hovering spento');
      },
      perche: (s) => (s.volo.distrutto ? 'Elicottero distrutto' : null),
    },
    fini: {
      nome: () => (this.pilota.fini ? 'Comandi fini: spegni' : 'Comandi fini: accendi'),
      fai: () => {
        this.pilota.fini = !this.pilota.fini;
        suona(this.pilota.fini ? 'acceso' : 'spento');
        this.dico(this.pilota.fini ? 'Comandi fini: ogni movimento al 40%' : 'Comandi fini spenti');
      },
    },
    motore: {
      nome: (s) => (!gira(s) ? 'Accendi i motori' : s.volo.controllo.posato ? 'Spegni i motori' : 'Spegni i motori in volo'),
      perche: (s) => {
        const v = s.volo;
        if (v.distrutto) return 'Elicottero distrutto';
        if (!gira(s)) return !s.elicottero.impianti.prontoAlVolo ? 'Prima apri pale e coda {pieghe|dal pannello|con @}' : v.consumaCarburante && v.carburante <= 0 ? 'Il serbatoio è vuoto' : null;
        // in volo si spengono solo in modalità realistica, per provare l'autorotazione
        return v.controllo.posato || v.controllo.modalita === 'realistica' ? null : 'In volo i motori si spengono solo in modalità Realistica';
      },
      fai: (s) => {
        if (!gira(s)) return s.accendi();
        s.volo.motore.spegni();
        this.dico('Motori spenti');
      },
    },
    modalita: {
      stato: (s) => `Adesso: ${s.modalita === 'assistita' ? 'Assistita' : 'Realistica'}`,
      perche: (s) => (s.obbligata ? 'Nelle lezioni si vola in Assistita' : null),
      fai: () => {
        const i = this.gioco.impostazioni;
        i.modalita = i.modalita === 'assistita' ? 'realistica' : 'assistita';
        this.salva();
        this.dico(i.modalita === 'assistita' ? 'Assistita: se lasci tutto si ferma e tiene la quota' : 'Realistica: nessun aiuto, il collettivo resta dove lo lasci', 'normale', 5);
      },
    },

    gancio: { fai: (s) => this.gancio.subito(s) },
    emergenza: {
      perche: (s) => {
        const { corda, soccorso } = s.operazioni;
        if (!corda.carico) return 'Niente da sganciare';
        return corda.carico.persona && !soccorso!.puoSganciare ? 'Una persona appesa si sgancia solo quando tocca terra' : null;
      },
      nome: () => 'Sgancia la persona',
      fai: (s) => this.gancio.sgancia(s),
    },
    verricello: {
      esiste: (s) => s.attivo === 'seahawk' && !!s.operazioni.soccorso,
      nome: (s) => (s.operazioni.soccorso?.vuole ? 'Torna al gancio' : 'Usa il verricello'),
      perche: (s) => {
        const { soccorso: r, corda } = s.operazioni;
        if (s.volo.distrutto) return 'Elicottero distrutto';
        if (!r) return 'L’addetto non è ancora arrivato: riprova tra un attimo';
        if (r.vuole) return r.puoSmettere ? null : 'Con una persona appesa non si torna al gancio';
        if (!s.elicottero.impianti.prontoAlVolo) return 'Prima apri pale e coda {pieghe|dal pannello|con @}';
        if (r.attivo) return 'Il cavo sta rientrando: un attimo';
        if (corda.carico || corda.presa) return 'Prima sgancia il carico';
        if (r.fase === 'sale' || r.fase === 'scende') return 'Aspetta che la persona sia a posto';
        return s.puoAprire ? null : this.troppoVeloce();
      },
      fai: (s) => {
        if (s.operazioni.soccorso!.vuole) {
          s.operazioni.soccorso!.smetti();
          return this.dico('Si torna al gancio dei carichi');
        }
        s.operazioni.usaVerricello();
        this.dico('Si apre il portellone e l’addetto si prepara…', 'normale', 5);
      },
    },
    faiScendere: {
      esiste: (s) => s.attivo === 'seahawk' && !!s.operazioni.soccorso,
      perche: (s) => (!s.operazioni.soccorso!.puoScendere ? 'Nessuno a bordo' : s.puoCambiare ? null : 'Prima atterra'),
      fai: (s) => s.operazioni.soccorso!.faiScendere(),
    },
    riquadro: {
      nome: () => (this.gioco.impostazioni.riquadro ? 'Spegni vista dal gancio' : 'Accendi vista dal gancio'),
      fai: (s) => {
        const si = !this.gioco.impostazioni.riquadro;
        this.gancio.accendiRiquadro(si);
        this.dico(`Vista dal gancio ${si ? 'accesa' : 'spenta'}${si && s.operazioni.corda.riposto ? ': la vedi quando cali la corda' : ''}`);
      },
    },
    ingrandisci: {
      stato: () => (this.gancio.grande ? 'Adesso è grande' : 'Adesso è piccola'),
      perche: (s) => (s.operazioni.corda.riposto ? 'Prima cala la corda' : !this.gioco.impostazioni.riquadro ? 'Prima accendi la vista dal gancio' : s.telecamere.tipo === 'gancio' ? 'Stai già guardando dal gancio' : null),
      fai: () => this.gancio.ingrandisci(),
    },
    riordina: {
      perche: (s) => (s.operazioni.corda.carico || s.operazioni.corda.presa ? 'Prima sgancia il carico' : s.operazioni.inDisordine ? null : 'È già tutto al suo posto'),
      fai: (s) => {
        s.operazioni.riordina();
        this.dico('Gli oggetti sono tornati ai loro posti', 'bene');
      },
    },

    portellone: this.apertura('portellone'),
    porta: this.apertura('porta'),
    pieghe: {
      esiste: (s) => s.elicottero.dati.ripiega,
      nome: (s) => (s.elicottero.impianti.pieghe.meta ? 'Apri pale e coda' : 'Ripiega pale e coda'),
      perche: (s) => (!s.elicottero.dati.ripiega ? 'Solo il Seahawk ripiega pale e coda' : !s.puoCambiare ? 'Prima atterra' : s.puoRipiegare ? null : 'Prima spegni i motori e aspetta che il rotore si fermi'),
      fai: (s) => {
        const { pieghe } = s.elicottero.impianti;
        pieghe.meta = pieghe.meta ? 0 : 1;
        this.dico(pieghe.meta ? 'Pale e coda si ripiegano' : 'Pale e coda si aprono');
      },
    },
    luci: this.lampada('luci', 'Luci di posizione'),
    faro: this.lampada('faro', 'Faro'),
    orientaFaro: { esiste: (s) => s.elicottero.haLuci, fai: () => this.ui.orientaFaro() },

    telecamera: { fai: (s) => this.ui.inquadra(GIRO[(GIRO.indexOf(s.telecamere.tipo) + 1) % GIRO.length]!) },
    ricentra: { fai: (s) => s.telecamere.ricentra() },
    foto: { fai: () => this.ui.inquadra('foto') },
    hud: {
      stato: () => `Adesso: ${{ completo: 'completi', minimo: 'minimi', spento: 'spenti' }[this.gioco.impostazioni.hud]}`,
      fai: () => {
        const i = this.gioco.impostazioni;
        i.hud = i.hud === 'completo' ? 'minimo' : i.hud === 'minimo' ? 'spento' : 'completo';
        this.salva();
        this.dico(`Strumenti ${{ completo: 'completi', minimo: 'minimi', spento: 'spenti' }[i.hud]}`);
      },
    },

    cambia: {
      nome: (s) => `Passa al ${ELICOTTERI[altro(s)].nome}`,
      perche: (s) => (s.puoCambiare ? null : s.volo.distrutto ? 'Elicottero distrutto' : 'Per cambiare elicottero, atterra e resta fermo'),
      fai: (s) => {
        this.pilota.azzera(s.volo);
        s.cambia(altro(s));
        this.ui.ricollega();
      },
    },
    rifornisci: {
      nome: () => 'Fai il pieno',
      perche: (s) => (!s.volo.consumaCarburante ? 'Il carburante è infinito' : !s.sulPiazzale ? 'Atterra all\'aeroporto o sull\'isolotto' : s.volo.carburante > s.volo.carattere.carburante - 1 ? 'Il serbatoio è già pieno' : null),
      fai: (s) => {
        s.volo.carburante = s.volo.carattere.carburante;
        suona('bene');
        this.dico('Serbatoio pieno', 'bene');
      },
    },
    riparti: {
      nome: (s) => (s.incarico ? 'Riprova da capo' : 'Riparti dalla base'),
      fai: (s) => {
        if (s.incarico) return this.ui.riprova();
        s.allaBase();
        this.ui.ricollega();
      },
    },
    comandi: { fai: () => this.ui.comandi() },
    pausa: { fai: () => this.ui.pausa() },
    mappa: { fai: () => this.ui.mappa() },
    oraMeteo: { stato: () => `${testoOra(this.gioco.oraGiorno)}, ${NOMI_METEO[this.gioco.meteo.quale].toLowerCase()}`, fai: () => this.ui.oraMeteo() },
  };

  private troppoVeloce(): string {
    return `Troppo veloce: rallenta sotto i ${CONFIG.impianti.portelloneMassimo} km/h`;
  }

  /** Portellone laterale, rampa o porta anteriore. */
  private apertura(chiave: 'portellone' | 'porta'): Voce {
    const dati = (s: Sessione) => s.elicottero.dati.aperture.find((a) => a.chiave === chiave);
    const occupato = (s: Sessione) => chiave === 'portellone' && s.attivo === 'seahawk' && !!s.operazioni.soccorso?.occupato;
    return {
      esiste: (s) => !!dati(s),
      nome: (s) => `${s.elicottero.impianti[chiave].meta ? 'Chiudi' : 'Apri'} ${dati(s)?.nome ?? ''}`,
      stato: (s) => (s.elicottero.impianti[chiave].meta ? 'Adesso è aperta' : 'Adesso è chiusa'),
      // chi lavora al portellone non si chiude fuori
      perche: (s) => (s.volo.distrutto ? 'Elicottero distrutto' : occupato(s) ? 'L’addetto lavora al portellone: prima torna al gancio' : s.puoAprire ? null : this.troppoVeloce()),
      fai: (s) => {
        const corsa = s.elicottero.impianti[chiave];
        corsa.meta = corsa.meta ? 0 : 1;
        this.dico(`Si ${corsa.meta ? 'apre' : 'chiude'} ${dati(s)!.nome}`);
      },
    };
  }

  private lampada(campo: 'luci' | 'faro', nome: string): Voce {
    return {
      esiste: (s) => s.elicottero.haLuci,
      nome: () => nome,
      fai: (s) => {
        const i = s.elicottero.impianti;
        i[campo] = !i[campo];
        suona(i[campo] ? 'acceso' : 'spento');
        if (this.gioco.sessione === s) this.dico(`${nome}: ${campo === 'luci' ? (i[campo] ? 'accese' : 'spente') : i[campo] ? 'acceso' : 'spento'}`);
      },
    };
  }

  private salva(): void {
    salvaImpostazioni(this.gioco.impostazioni);
    this.ui.cambiate();
    suona('tocco');
  }

  esiste(a: IdAzione, s: Sessione): boolean {
    if (s.incarico && FUORI_MISSIONE[a]) return false;
    const v = this.voci[a];
    return !!v && (v.esiste?.(s) ?? true);
  }

  perche(a: IdAzione, s: Sessione): string | null {
    const v = this.voci[a];
    if (!v) return 'Non si può fare adesso';
    if (s.incarico && FUORI_MISSIONE[a]) return FUORI_MISSIONE[a];
    if (v.esiste && !v.esiste(s)) return a === 'verricello' && s.attivo === 'seahawk' ? 'L’addetto non è ancora arrivato: riprova tra un attimo' : `Il ${s.elicottero.dati.nome} non ce l’ha`;
    return v.perche?.(s) ?? null;
  }

  nome(a: IdAzione, s: Sessione): string | null {
    return this.voci[a]?.nome?.(s) ?? null;
  }

  stato(a: IdAzione, s: Sessione): string | undefined {
    return this.voci[a]?.stato?.(s);
  }

  /** Fa l'azione, o spiega perché adesso non si può. */
  fai(a: IdAzione): void {
    const s = this.gioco.sessione;
    if (!s || !this.voci[a]) return;
    const no = this.perche(a, s);
    if (no) {
      suona('attenzione');
      this.dico(no, 'attenzione', 3.5);
    } else this.voci[a].fai(s);
  }
}
