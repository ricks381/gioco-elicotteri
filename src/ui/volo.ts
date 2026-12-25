import { Ascolto } from '../audio/ascolto';
import { suonaEvento } from '../audio/eventi';
import { suona } from '../audio/motore';
import { CONFIG } from '../config';
import { quanteFoto } from '../core/album';
import { daHome } from '../core/dispositivo';
import { erroreGrave, registraErrore } from '../core/errori';
import type { Gioco } from '../core/gioco';
import type { Avviso, Sessione } from '../core/sessione';
import type { Telecamera } from '../core/telecamere';
import { Veglia } from '../core/veglia';
import { AZIONI, esiste, type IdAzione } from '../input/azioni';
import { curva, curvaCoppia } from '../input/curve';
import type { Motivo } from '../input/fuoco';
import type { Fonte, Ingressi } from '../input/ingressi';
import { Pilota } from '../input/pilota';
import { dove, RUOTA } from '../input/schemi';
import { mostraAlbum } from './album';
import { Allarmi } from './allarmi';
import { AzioniVolo } from './azioniVolo';
import { mostraComandi } from './comandi';
import { el, tasto } from './dom';
import { mostraFoto, type SchermoFoto } from './foto';
import { avviso } from './avviso';
import { ComandiGancio } from './gancio';
import { glifo } from './glifi';
import { icona } from './icone';
import { mostraImpostazioni } from './impostazioni';
import { Leve, posto } from './leve';
import { mostraMappa, type SchermoMappa } from './mappa';
import { accendiStelle, cartaEsito, cartaIntro, Compito, numeroDi } from './missione';
import { mostraOraMeteo, type SchermoTempo } from './oraMeteo';
import { Radio } from './radio';
import { Turno } from './turno';
import { Ruota } from './ruota';
import { Scritta } from './scritte';
import { Segnali } from './segnali';
import { Strumenti } from './strumenti';
import { type EventoIncarico, Incarico, SenzaRete } from '../missioni/incarico';
import type { Missione } from '../missioni/tipi';
import { minuti } from '../missioni/voto';
import type { Partenza } from '../physics/volo';
import type { IdElicottero } from '../vehicles/dati';
import type { Luogo } from '../world/luoghi';

const NOMI: Record<Telecamera, string> = { esterna: 'Esterna', abitacolo: 'Abitacolo', gancio: 'Gancio', portellone: 'Portellone', cinematica: 'Cinematica', foto: 'Foto' };

const IN_VERTICALE: Motivo = { testo: 'iPad in verticale' };

/** Pulsante da usare in volo: risponde appena il dito tocca, anche mentre altre dita tengono le leve (in Safari "click" allora non arriva). */
function tastoVolo(contenuto: string | Node, nome: string, classe: string, tocco: () => void, azione?: IdAzione): HTMLButtonElement {
  const b = el('button', `tasto ${classe}`.trim(), contenuto);
  b.type = 'button';
  if (azione) b.dataset.azione = azione;
  if (typeof contenuto !== 'string') b.setAttribute('aria-label', nome);
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    b.classList.add('premuto');
    tocco();
  });
  for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => b.classList.remove('premuto'));
  // tastiera e lettori di schermo mandano solo "click", senza dito
  b.addEventListener('click', (e) => e.detail === 0 && tocco());
  return b;
}

/** Suggerimenti del primo volo: ognuno sparisce appena fatto. */
interface Consiglio {
  testo: (realistica: boolean) => string;
  fatto: (s: Sessione) => boolean;
  /** Se manca, il consiglio si mostra subito. */
  quando?: (s: Sessione) => boolean;
}
const vicinoAgliOggetti = (s: Sessione) => s.operazioni.oggetti.some((o) => Math.hypot(o.carico.adesso.posizione.x - s.volo.adesso.posizione.x, o.carico.adesso.posizione.z - s.volo.adesso.posizione.z) < 30);
const CONSIGLI: readonly Consiglio[] = [
  { testo: (r) => (r ? '{sali|Alza piano la leva sinistra: è|Tieni @ per alzare} il collettivo' : '{sali|Spingi in su la leva sinistra|Tieni premuto @} per decollare'), fatto: (s) => s.volo.letture.altezza > 4 },
  { testo: () => '{inclina|Con la leva destra inclini l’elicottero: spingila avanti per partire|Con @ inclini l’elicottero: spingi avanti per partire}', fatto: (s) => s.volo.letture.suolo > 9 },
  { testo: () => '{hovering|Tocca Hovering} per fermarti sul posto', fatto: (s) => s.volo.comandi.hovering },
  { testo: () => 'Per sollevare un oggetto {gancio|tocca Cala gancio|cala il gancio con @}', fatto: (s) => !s.operazioni.corda.riposto, quando: (s) => s.volo.letture.suolo < 5 && s.volo.letture.altezza > 6 && vicinoAgliOggetti(s) },
  { testo: () => 'Porta il gancio sopra l’oggetto: quando si illumina, {gancio|tocca Aggancia}', fatto: (s) => s.operazioni.corda.carico !== null, quando: (s) => !s.operazioni.corda.riposto },
];
const CHIAVE_CONSIGLI = 'elicotteri.consigli';

/** Azioni del pannello "Motore ed elicottero", nell'ordine: compaiono solo quelle che si possono fare adesso. */
const PANNELLO: readonly IdAzione[] = ['motore', 'portellone', 'porta', 'faiScendere', 'verricello', 'emergenza', 'pieghe', 'riquadro', 'riordina', 'rifornisci', 'fini', 'cambia', 'oraMeteo', 'riparti'];

/** Tutto ciò che sta sopra l'immagine durante il volo. */
export class InterfacciaVolo {
  readonly pilota: Pilota;
  readonly leve: Leve;
  readonly azioni: AzioniVolo;
  private readonly strumenti = new Strumenti();
  private readonly segnali: Segnali;
  private readonly ruota: Ruota;
  private readonly veglia = new Veglia();
  /** Traduce ciò che succede in suoni, in volo e nella vetrina. */
  private readonly ascolto: Ascolto;
  private readonly allarmi = new Allarmi();
  private readonly radio: Radio;
  private readonly turno = new Turno();
  private readonly corpo: HTMLElement;
  private readonly hovering: HTMLButtonElement;
  private readonly gancio: ComandiGancio;
  private readonly tastoLuci = tastoVolo(icona('luci'), 'Luci', 'piccolo', () => this.apri('luci'));
  private readonly fineFaro = tastoVolo('Fatto', 'Fatto', 'fine-faro', () => this.finisciFaro());
  private readonly messaggio: Scritta;
  private readonly allarme: Scritta;
  private readonly buio = el('div', 'buio');
  /** L'obiettivo della missione, e la carta con l'introduzione o il voto. */
  private readonly compito: Compito;
  private carta: HTMLElement | null = null;
  /** Avvisa il menu quando si torna, e da quale missione. */
  allUscita: ((m: Missione | null) => void) | null = null;
  private menu: HTMLElement | null = null;
  private pausa: HTMLElement | null = null;
  /** La pausa è nata perché il controller taceva: se si fa risentire non serve più. */
  private pausaMuta = false;
  private scollegato: HTMLElement | null = null;
  private foto: SchermoFoto | null = null;
  private mappa: SchermoMappa | null = null;
  private tempo: SchermoTempo | null = null;
  private consiglio = this.leggiConsiglio();
  private primaDellaFoto: Telecamera = 'esterna';
  private statoPannello = '';
  private inFaro = false;

  constructor(private readonly gioco: Gioco, private readonly ingressi: Ingressi) {
    const i = gioco.impostazioni;
    this.ascolto = new Ascolto(gioco);
    gioco.ascolta = (dt) => this.ascolto.aggiorna(dt);
    this.radio = new Radio(this.ascolto);
    this.messaggio = new Scritta(el('p', 'messaggio'), ingressi);
    this.allarme = new Scritta(el('p', 'messaggio allarme'), ingressi);
    this.compito = new Compito(ingressi);
    this.pilota = new Pilota(i, ingressi);
    this.leve = new Leve(this.pilota, ingressi, i);
    this.leve.alTocco = () => this.chiudiMenu();
    this.hovering = tastoVolo('Hovering', 'Hovering', 'hovering', () => this.azioni.fai('hovering'), 'hovering');
    this.gancio = new ComandiGancio(gioco, ingressi, (a) => this.avvisa(a));
    this.segnali = new Segnali(ingressi, this.pilota);
    this.ruota = new Ruota(ingressi);
    this.azioni = new AzioniVolo(gioco, this.pilota, this.gancio, {
      avvisa: (a) => this.avvisa(a),
      inquadra: (t) => this.inquadra(t),
      pausa: () => this.mettiInPausa(),
      comandi: () => {
        this.mettiInPausa(null, true);
        mostraComandi(this.ingressi);
      },
      mappa: () => this.apriMappa(),
      cambiate: () => this.cambiate(),
      ricollega: () => this.ricollega(),
      orientaFaro: () => this.orientaFaro(),
      oraMeteo: () => this.apriTempo(),
      riprova: () => this.riprova(),
    });
    this.messaggio.corpo.setAttribute('role', 'status');
    this.allarme.corpo.setAttribute('role', 'alert');
    this.fineFaro.hidden = true;
    this.corpo = el(
      'div',
      'volo',
      this.leve.superficie,
      this.strumenti.corpo,
      el('div', 'messaggi', this.compito.corpo, this.allarme.corpo, this.messaggio.corpo, this.radio.corpo),
      this.hovering,
      ...this.gancio.corpi,
      ...this.segnali.corpi,
      this.fineFaro,
      el(
        'div',
        'angolo',
        tastoVolo(icona('pannello'), 'Motore ed elicottero', 'piccolo', () => this.apri('pannello'), 'ruota'),
        this.tastoLuci,
        tastoVolo(icona('mappa'), 'Mappa', 'piccolo', () => this.azioni.fai('mappa'), 'mappa'),
        tastoVolo(icona('telecamera'), 'Telecamera', 'piccolo', () => this.apri('telecamere'), 'telecamera'),
        tastoVolo(icona('pausa'), 'Pausa', 'piccolo', () => this.mettiInPausa(), 'pausa'),
      ),
      this.ruota.corpo,
      this.buio,
    );
    this.corpo.hidden = true;
    document.body.append(this.corpo);

    // spegnere i motori in volo chiede più tempo; dove non si può, basta poco per leggere perché
    ingressi.tempoLungo = (a) => {
      const v = this.gioco.sessione?.volo;
      return a === 'motore' && v && !v.controllo.posato && v.controllo.modalita === 'realistica' && v.motore.stato === 'acceso' ? CONFIG.controller.motoreInVolo : null;
    };
    ingressi.alCambio.add((f) => this.cambiaMezzo(f));
    addEventListener('resize', () => this.disponi());
    matchMedia('(orientation: portrait)').addEventListener('change', (e) => e.matches && this.interrotto(IN_VERTICALE));
    gioco.alleInterruzioni = (m) => this.interrotto(m);
    this.disponi();
  }

  /** Volo libero: dal posto sul piazzale, da un punto preciso, o a terra in un luogo della mappa. */
  vola(id: IdElicottero, dove?: Partenza, da?: Luogo): Promise<void> {
    return this.entra(async () => {
      const s = await this.gioco.vola(id, dove);
      if (da && da.parti !== 'casa') s.partiDa(da);
    });
  }

  /** Comincia una missione o una lezione. */
  comincia(m: Missione, presenta = true, elicottero?: IdElicottero): Promise<void> {
    return this.entra(async () => {
      const i = await Incarico.comincia(this.gioco, m, elicottero);
      i.alEvento = (e) => this.succede(i, e);
      this.compito.azzera();
      if (presenta) this.mostraCarta(cartaIntro(i, () => this.chiudiCarta(), () => this.riparte()));
      else this.chiudiCarta();
    });
  }

  /** Carica la fisica se serve e passa dalla vetrina al volo. */
  private async entra(parti: () => Promise<void>): Promise<void> {
    if (document.body.classList.contains('in-partenza')) return;
    document.body.classList.add('in-partenza');
    try {
      const s = await this.gioco.prepara();
      s.avvisa = (a) => this.avvisa(a);
      s.alEvento = (e) => {
        const { scosse } = CONFIG.controller;
        suonaEvento(this.ascolto, s, e);
        // niente vibrazione su iPadOS: al suo posto suoni, una scossa leggera e i bordi che si accendono
        if (e.tipo === 'atterraggio' && e.voto !== 'perfetto') this.segnali.bagliore(e.voto === 'duro' ? 'attenzione' : 'grave');
        else if (e.tipo === 'aggancio') {
          s.telecamere.scuoti(scosse.aggancio);
          this.segnali.bagliore('bene');
        } else if (e.tipo === 'tesa') {
          s.telecamere.scuoti(scosse.tesa);
          this.segnali.bagliore('attenzione');
        }
        if (e.tipo === 'incidente') {
          this.pilota.azzera(s.volo);
          this.segnali.bagliore('grave');
        }
      };
      await parti();
      this.togliPausa();
      this.leve.collega(s.volo, s.telecamere);
      this.pilota.fini = false;
      this.allarmi.azzera();
      this.turno.azzera();
      this.radio.daCapo(this.gioco.incarico);
      this.corpo.hidden = false;
      document.body.classList.add('in-volo');
      this.gioco.leggiComandi = (dt) => this.leggi(dt);
      this.gioco.dopoIlDisegno = (dt) => this.aggiorna(dt);
      this.disponi();
      this.aggiorna(0);
      if (this.verticale()) this.interrotto(IN_VERTICALE);
    } catch (e) {
      if (e instanceof SenzaRete) avviso([e.message], 6);
      else erroreGrave('Il volo non può cominciare', e);
    } finally {
      document.body.classList.remove('in-partenza');
    }
  }

  /** Torna alla vetrina. */
  esci(): void {
    const missione = this.gioco.incarico?.missione ?? null;
    this.chiudiCarta();
    this.mappa?.chiudi();
    this.tempo?.chiudi();
    this.togliPausa();
    this.chiudiMenu();
    this.chiudiRuota(false);
    this.finisciFaro();
    this.leve.collega(null, null);
    this.gancio.spegni();
    this.gioco.leggiComandi = this.gioco.dopoIlDisegno = null;
    this.gioco.atterra();
    this.corpo.hidden = true;
    document.body.classList.remove('in-volo');
    this.turno.azzera();
    this.radio.zitta();
    this.veglia.lascia();
    this.allUscita?.(missione);
  }

  // --- missioni

  private succede(i: Incarico, e: EventoIncarico): void {
    const s = this.gioco.sessione;
    if (!s || this.gioco.incarico !== i) return;
    if (e.tipo === 'passo') {
      this.compito.fatto(i.obiettivo.frase);
      this.segnali.bagliore('bene');
      if (!i.partita.finita) suona('acceso');
    } else if (e.tipo === 'finita') suona('compiuta');
    else if (e.tipo === 'radio') this.radio.dici(e);
    else if (e.tipo === 'perso') {
      this.avvisa({ testo: `${e.perche}: si riprova`, tono: 'grave', dura: 4 });
      suona('grave');
    } else if (e.tipo === 'ripresa') {
      this.riparte();
      this.avvisa({ testo: i.haPunto ? 'Ripartito dal punto di controllo' : 'Si ricomincia da capo', tono: 'normale' });
    } else if (e.tipo === 'esito') {
      const carta = cartaEsito(i.missione, e.voto, e.primato, i.partita.misure.tempo, {
        avanti: (m) => void this.comincia(m),
        riprova: () => this.riprova(),
        esci: () => this.esci(),
      });
      this.mostraCarta(carta);
      accendiStelle(carta);
    }
  }

  /** Comandi a zero e leve che ripartono da come sta l'elicottero adesso. */
  private riparte(): void {
    this.compito.azzera();
    this.leve.lasciaTutto();
    this.pilota.azzera();
    this.pilota.fini = false;
    this.ricollega();
  }

  /** Tutto da capo, subito e senza rileggere l'introduzione. */
  private riprova(): void {
    const { incarico, sessione: s } = this.gioco;
    if (!incarico || !s) return;
    incarico.daCapo();
    this.riparte();
    this.turno.azzera();
    this.radio.daCapo(incarico);
    this.chiudiCarta();
    this.togliPausa();
    suona('tocco');
  }

  /** Introduzione o voto: il mondo resta fermo dietro. */
  private mostraCarta(carta: HTMLElement): void {
    const s = this.gioco.sessione!;
    this.carta?.remove();
    this.fermaTutto(s);
    this.gioco.congelato = true;
    this.carta = carta;
    document.body.append(carta);
    document.body.classList.add('ferma');
  }

  private chiudiCarta(): void {
    if (!this.carta) return;
    this.carta.remove();
    this.carta = null;
    document.body.classList.toggle('ferma', !!this.pausa);
    this.gioco.congelato = this.fermo;
  }

  private verticale(): boolean {
    return innerHeight > innerWidth;
  }

  /** Impostazioni cambiate o schermo ridimensionato. */
  disponi(): void {
    const i = this.gioco.impostazioni;
    this.leve.disponi();
    this.gancio.disponi();
    const h = posto('hovering', i);
    this.hovering.style.transform = `translate(${h.x}px, ${h.y}px) translate(-50%, -50%)`;
    this.corpo.style.setProperty('--opacita', String(i.opacita));
    this.strumenti.corpo.dataset.livello = i.hud;
  }

  private cambiate(): void {
    this.gioco.sessione?.applicaImpostazioni();
    this.disponi();
  }

  private ricollega(): void {
    const s = this.gioco.sessione!;
    this.finisciFaro();
    this.leve.collega(s.volo, s.telecamere);
  }

  // --- azioni

  /** Un'azione di volo scattata da controller o tastiera. */
  scatta(a: IdAzione, da: Fonte): void {
    // dal controller la ruota resta aperta finché si tiene premuto (`segui`); chi ha la tastiera usa il pannello
    if (a === 'ruota') return da === 'tastiera' ? this.apri('pannello') : undefined;
    if (a === 'zoom') return;
    this.chiudiMenu();
    if (a === 'pausa') return this.mettiInPausa(this.perchePausa(da));
    this.azioni.fai(a);
  }

  /** Una pausa chiesta davvero non va spiegata; una arrivata mentre si premeva altro sì. */
  private perchePausa(da: Fonte): Motivo | null {
    const { premuti, collegato, schema } = this.ingressi;
    if (da === 'tastiera') return collegato ? { testo: 'tasto Esc o P di una tastiera' } : null;
    const suo = dove(schema.tasti, 'pausa')?.tasto;
    return premuti.split(', ').every((t) => !t || t.startsWith(`${suo} `)) ? null : { testo: 'azione Pausa dal controller' };
  }

  scattaMappa(a: IdAzione): void {
    this.mappa?.scatta(a);
  }

  scattaFoto(a: IdAzione): void {
    this.foto?.scatta(a);
  }

  /** A ogni fotogramma, subito dopo aver letto i comandi e a tempo vero: telecamera, ruota, faro, foto, schermo acceso. */
  segui(dt: number): void {
    const s = this.gioco.sessione;
    if (!s) return;
    const c = this.ingressi;
    this.veglia.passo(dt, !this.pausa && !this.scollegato);
    if (c.situazione === 'foto') return this.foto?.segui(dt);
    if (c.situazione === 'mappa') return this.mappa?.segui(dt);
    this.seguiRuota(s);
    if (c.situazione !== 'volo') return;
    const g = c.sguardo();
    const verso = curvaCoppia(g, 1);
    const x = verso.x * (c.scelte.invertiGuardaLati ? -1 : 1);
    const y = verso.y * (c.scelte.invertiGuardaSu ? -1 : 1);
    if (this.inFaro) s.elicottero.impianti.orientaFaro(x * CONFIG.controller.faro * dt, y * CONFIG.controller.faro * dt);
    else s.telecamere.guarda(x * c.scelte.telecamera, y * c.scelte.telecamera, dt);
    s.telecamere.avvicina(curva(g.zoom, 1, 0), dt);
  }

  private seguiRuota(s: Sessione): void {
    const c = this.ingressi;
    const vuole = c.situazione === 'volo' && c.fonte === 'controller' && c.quanto('ruota') > 0;
    if (vuole && !this.ruota.aperta) {
      this.chiudiMenu();
      this.finisciFaro();
      this.ruota.apri(RUOTA.filter((a) => esiste(a) && this.azioni.esiste(a, s)).map((id) => ({ id, nome: (id === 'riparti' && this.azioni.nome(id, s)) || AZIONI[id].nome, stato: this.azioni.stato(id, s), perche: this.azioni.perche(id, s) })));
      suona('tocco');
      this.gioco.rallenta = CONFIG.controller.ruota.rallenta;
      c.blocca({ levette: ['destra'] });
      c.sospesa = 'destra';
      // B annulla; gli altri tasti non fanno nulla, tranne quelli che pilotano finché si tengono
      c.intercetta = (t) => {
        if (t === 'B') this.chiudiRuota(false);
        return t === 'B' || !c.schema.tasti[t].tiene;
      };
    }
    if (!this.ruota.aperta) return;
    if (this.ruota.punta(c.lettore.pad?.levette.destra ?? { x: 0, y: 0 })) suona('tocco');
    if (!vuole) this.chiudiRuota(c.situazione === 'volo');
  }

  private chiudiRuota(conferma: boolean): void {
    if (!this.ruota.aperta) return;
    const c = this.ingressi;
    const { scelta } = this.ruota;
    this.ruota.chiudi();
    this.gioco.rallenta = 1;
    c.sospesa = c.intercetta = null;
    const t = dove(c.schema.tasti, 'ruota');
    c.blocca({ levette: ['destra'], tasti: t ? [t.tasto] : [] });
    if (conferma && scelta) this.azioni.fai(scelta.id);
  }

  /** La levetta (o il dito) che gira la telecamera ora muove il fascio del faro. */
  private orientaFaro(): void {
    const s = this.gioco.sessione!;
    const { impianti } = s.elicottero;
    impianti.faro = true;
    this.inFaro = true;
    this.fineFaro.hidden = false;
    this.leve.trascina = (dx, dy) => impianti.orientaFaro(dx * 70, -dy * 70);
    this.ingressi.intercetta = (t) => {
      if (t !== 'A' && t !== 'B') return false;
      this.finisciFaro();
      return true;
    };
    this.avvisa({ testo: '{guarda|Trascina con un dito|Usa @} per orientare il faro', tono: 'normale', dura: 5 });
  }

  private finisciFaro(): void {
    if (!this.inFaro) return;
    this.inFaro = false;
    this.fineFaro.hidden = true;
    this.leve.trascina = null;
    this.ingressi.intercetta = null;
    this.ingressi.blocca({ levette: ['destra', 'sinistra'] });
    suona('spento');
  }

  /** Prima della fisica: riempie i comandi dell'elicottero e muove la corda. */
  private leggi(dt: number): void {
    const s = this.gioco.sessione;
    if (!s || this.gioco.congelato) return;
    if (s.volo.distrutto) this.pilota.azzera(s.volo);
    else this.pilota.aggiorna(dt, s.volo);
    this.gancio.leggi(dt, s);
  }

  private aggiorna(dt: number): void {
    const s = this.gioco.sessione;
    if (!s) return;
    this.leve.aggiorna();
    this.strumenti.aggiorna(dt, s);
    this.gancio.aggiorna(s);
    this.compito.aggiorna(dt, s, this.gioco.incarico);
    this.segnali.aggiorna(s, this.gancio.invito(s), this.inFaro);
    const acceso = String(s.volo.comandi.hovering);
    if (this.hovering.getAttribute('aria-pressed') !== acceso) this.hovering.setAttribute('aria-pressed', acceso);
    this.buio.style.opacity = s.buio.toFixed(2);
    const { luci, faro } = s.elicottero.impianti;
    const luce = String(luci || faro);
    if (this.tastoLuci.dataset.acceso !== luce) this.tastoLuci.dataset.acceso = luce;
    this.tastoLuci.hidden = !s.elicottero.haLuci;
    if (!this.gioco.congelato) {
      if (this.turno.libero) this.suggerisci(s);
      this.segnalaPericoli(dt, s);
      this.unaAllaVolta(dt, s);
    }
    if (this.menu?.dataset.tipo === 'pannello' && this.statoPannello !== this.descriviPannello(s)) this.apri('pannello', true);
  }

  /** Pericolo, messaggio, radio o consiglio: a schermo ce n'è uno solo, e sotto l'obiettivo prende il posto dell'aiuto. */
  private unaAllaVolta(dt: number, s: Sessione): void {
    const { adesso } = this.allarmi;
    const allarme = adesso ? (adesso.tono === 'grave' ? 'grave' : 'altro') : null;
    this.radio.passo(dt, this.gioco, s, this.turno.puoParlare(allarme));
    const parla = this.radio.parlante && this.gioco.impostazioni.hud !== 'spento';
    const voce = this.turno.passo(dt, allarme, parla, this.turno.libero && !!this.messaggio.adesso);
    this.allarme.corpo.hidden = voce !== 'allarme';
    this.messaggio.corpo.hidden = voce !== 'messaggio' && voce !== 'consiglio';
    this.radio.corpo.hidden = voce !== 'radio';
    this.compito.corpo.classList.toggle('coperto', voce !== null);
  }

  private avvisa({ testo, tono, dura = 2.8, guida }: Avviso): void {
    if (guida && this.gioco.incarico) return;
    this.messaggio.scrivi(testo);
    this.messaggio.corpo.dataset.tono = tono;
    this.turno.messaggio(dura);
  }

  /** Pericoli che restano a schermo, e si sentono, finché durano. */
  private segnalaPericoli(dt: number, s: Sessione): void {
    if (this.allarmi.passo(dt, s)) {
      const a = this.allarmi.adesso;
      this.allarme.corpo.dataset.tono = a?.tono ?? 'grave';
      this.allarme.scrivi(a?.testo ?? '');
    }
    if (!this.allarmi.sforza(dt, s)) return;
    // scossa leggera e bordi rossi, una volta ogni pochi secondi
    this.segnali.bagliore('grave');
    s.telecamere.scuoti(CONFIG.controller.scosse.sovraccarico);
  }

  private leggiConsiglio(): number {
    try {
      return Number(localStorage.getItem(CHIAVE_CONSIGLI)) || 0;
    } catch {
      return 0;
    }
  }

  private suggerisci(s: Sessione): void {
    const c = this.gioco.incarico ? undefined : CONSIGLI[this.consiglio];
    let testo = '';
    if (c && !s.volo.distrutto && s.volo.motore.stato === 'acceso' && (c.quando?.(s) ?? true) && !s.operazioni.alVerricello) {
      if (c.fatto(s)) {
        this.consiglio++;
        try {
          localStorage.setItem(CHIAVE_CONSIGLI, String(this.consiglio));
        } catch {
          // senza memoria i consigli ricompaiono alla prossima partita
        }
      } else testo = c.testo(s.volo.controllo.modalita === 'realistica');
    }
    if (this.messaggio.adesso !== testo) {
      this.messaggio.scrivi(testo);
      this.messaggio.corpo.dataset.tono = 'normale';
    }
  }

  // --- pannelli a schermo

  private chiudiMenu(): void {
    this.menu?.remove();
    this.menu = null;
  }

  private apri(tipo: 'pannello' | 'telecamere' | 'luci', aggiorna = false): void {
    const s = this.gioco.sessione;
    if (!s) return;
    const gia = this.menu?.dataset.tipo;
    this.chiudiMenu();
    if (gia === tipo && !aggiorna) return;
    if (!aggiorna) suona('tocco');
    this.menu = el('div', 'tendina', ...(tipo === 'pannello' ? this.pannello(s) : tipo === 'luci' ? this.elencoLuci(s) : this.elencoTelecamere(s)));
    this.menu.dataset.tipo = tipo;
    this.corpo.append(this.menu);
  }

  private elencoTelecamere(s: Sessione): HTMLElement[] {
    const voci = (['esterna', 'abitacolo', 'gancio', 'portellone', 'cinematica', 'foto'] as const).map((t) => {
      const nome = t === 'portellone' && s.attivo === 'ch47' ? 'Rampa' : NOMI[t];
      const b = tastoVolo(nome, nome, '', () => {
        this.chiudiMenu();
        this.inquadra(t);
      }, t === 'foto' ? 'foto' : 'telecamera');
      b.setAttribute('aria-pressed', String(t === s.telecamere.tipo));
      return b;
    });
    return [...voci, this.voce('Ricentra', 'ricentra')];
  }

  /** Voce di un pannello che fa un'azione e lo chiude. */
  private voce(testo: string, a: IdAzione): HTMLButtonElement {
    return tastoVolo(testo, testo, '', () => {
      this.chiudiMenu();
      suona('tocco');
      this.azioni.fai(a);
    }, a);
  }

  /** Luci di posizione con lampeggianti, e faro di atterraggio: ognuna si accende e si spegne da sola. */
  private elencoLuci(s: Sessione): HTMLElement[] {
    const i = s.elicottero.impianti;
    const interruttore = (nome: string, campo: 'luci' | 'faro') => {
      const b = tastoVolo(nome, nome, '', () => {
        this.azioni.fai(campo);
        b.setAttribute('aria-pressed', String(i[campo]));
      }, campo);
      b.setAttribute('aria-pressed', String(i[campo]));
      return b;
    };
    return [interruttore('Luci di posizione', 'luci'), interruttore('Faro', 'faro'), this.voce('Orienta il faro', 'orientaFaro')];
  }

  /** Le azioni che il pannello mostra adesso. */
  private vociPannello(s: Sessione): IdAzione[] {
    const { corda } = s.operazioni;
    return PANNELLO.filter((a) => {
      if (!this.azioni.esiste(a, s) || this.azioni.perche(a, s) !== null) return false;
      if (a === 'emergenza') return !!corda.carico?.persona;
      // acceso si spegne dalla sua crocetta
      return a !== 'riquadro' || (!corda.riposto && !this.gioco.impostazioni.riquadro);
    });
  }

  /** Ciò che il pannello dice: se cambia, si ridisegna. */
  private descriviPannello(s: Sessione): string {
    return [...this.vociPannello(s).map((a) => this.azioni.nome(a, s)), s.puoCambiare].join();
  }

  private pannello(s: Sessione): HTMLElement[] {
    this.statoPannello = this.descriviPannello(s);
    const v = s.volo;
    const voci: HTMLElement[] = this.vociPannello(s).map((a) => this.voce(this.azioni.nome(a, s) ?? AZIONI[a].nome, a));
    if (!s.puoCambiare && !v.distrutto && !s.incarico) voci.push(el('p', 'nota', `Per cambiare elicottero${v.controllo.modalita === 'assistita' ? ' o spegnere i motori' : ''}, atterra.`));
    return voci;
  }

  private inquadra(t: Telecamera): void {
    const s = this.gioco.sessione!;
    suona('tocco');
    if (t === 'foto') {
      this.finisciFaro();
      this.primaDellaFoto = s.telecamere.tipo;
      this.leve.lasciaTutto();
      this.pilota.azzera(s.volo);
      document.body.classList.add('in-foto');
      // le leve spariscono: tutto lo schermo muove la telecamera
      this.leve.soloSguardo = true;
      this.foto = mostraFoto(this.gioco, this.ingressi, () => {
        this.foto = null;
        document.body.classList.remove('in-foto');
        this.leve.soloSguardo = false;
        this.gioco.inquadra(this.primaDellaFoto);
      });
    }
    this.gioco.inquadra(t);
  }

  // --- dita e controller

  private cambiaMezzo(f: Fonte): void {
    if (f === 'dita') return void this.chiudiRuota(false);
    // un dito rimasto su un comando che è appena svanito non deve continuare a comandare
    this.leve.lasciaTutto();
    this.gancio.lascia();
    if (f === 'controller') this.chiudiMenu();
  }

  /** Scollegato o scarico in volo: tutto fermo e comandi a zero, finché non torna o non si tocca lo schermo. */
  controllerPerso(): void {
    const s = this.gioco.sessione;
    if (!s || this.pausa || this.carta || this.scollegato) return;
    this.fermaTutto(s);
    const testo = el('p', '', 'Controller scollegato. Ricollegalo o tocca lo schermo');
    const continua = tasto('Continua', 'primario', () => this.riprendi());
    continua.hidden = true;
    this.scollegato = el('section', 'scollegato', el('div', '', testo, continua));
    this.scollegato.setAttribute('role', 'alertdialog');
    this.scollegato.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.riprendi();
    });
    document.body.append(this.scollegato);
    this.gioco.congelato = true;
  }

  controllerTrovato(): void {
    if (!this.scollegato) {
      if (this.gioco.sessione && !this.gioco.congelato) this.avvisa({ testo: 'Controller collegato', tono: 'bene' });
      return;
    }
    const [testo, continua] = this.scollegato.firstElementChild!.children as unknown as [HTMLElement, HTMLButtonElement];
    testo.replaceChildren('Controller ricollegato. Premi ', glifo('A'), ' per continuare');
    testo.classList.add('trovato');
    continua.hidden = false;
  }

  private riprendi(): void {
    this.scollegato?.remove();
    this.scollegato = null;
    this.gioco.congelato = this.fermo;
  }

  // --- mappa

  private apriMappa(): void {
    const s = this.gioco.sessione;
    if (!s || this.mappa) return;
    suona('tocco');
    this.fermaTutto(s);
    this.gioco.congelato = true;
    document.body.classList.add('ferma');
    this.mappa = mostraMappa(this.gioco, s, this.ingressi, (l) => {
      s.partiDa(l);
      this.ricollega();
      if (l.parti !== 'casa') this.avvisa({ testo: `${l.nome}: avvio dei motori…`, tono: 'normale', dura: s.volo.motore.durataAvvio });
    }, () => {
      this.mappa = null;
      document.body.classList.toggle('ferma', !!this.pausa);
      this.gioco.congelato = this.fermo;
    });
  }

  /** Il volo aspetta, ma sopra il pannello si vede il cielo che cambia. */
  private apriTempo(): void {
    const s = this.gioco.sessione;
    if (!s || this.tempo) return;
    suona('tocco');
    this.fermaTutto(s);
    this.gioco.congelato = true;
    document.body.classList.add('ferma');
    this.tempo = mostraOraMeteo(this.gioco, () => {
      this.tempo = null;
      document.body.classList.toggle('ferma', !!this.pausa);
      this.gioco.congelato = this.fermo;
    });
  }

  /** Il tempo di gioco sta fermo: pausa, introduzione o voto, mappa, ora e meteo o telecamera delle foto. */
  private get fermo(): boolean {
    return !!this.pausa || !!this.carta || !!this.mappa || !!this.tempo || this.gioco.sessione?.telecamere.tipo === 'foto';
  }

  // --- pausa

  /** Leve, corda e comandi a zero; niente ruota aperta né tasti ancora premuti. */
  private fermaTutto(s: Sessione): void {
    this.chiudiMenu();
    this.chiudiRuota(false);
    this.finisciFaro();
    this.leve.lasciaTutto();
    this.gancio.lascia();
    this.ingressi.interrompi();
    this.pilota.azzera(s.volo);
    s.operazioni.muovi(0);
  }

  /** Notifica, cambio di app, iPad girato in verticale: comandi a zero e gioco in pausa. */
  private interrotto(m: Motivo): void {
    const s = this.gioco.sessione;
    if (!s) return this.ingressi.interrompi();
    this.fermaTutto(s);
    // foto e mappa sono già a gioco fermo
    if (!this.fermo) this.mettiInPausa(m, true);
  }

  /** `motivo` = perché, se non è stato un dito sul pulsante: si legge in fondo, così uno screenshot basta a capire una pausa inattesa. */
  private mettiInPausa(motivo: Motivo | null = null, silenzio = false): void {
    const s = this.gioco.sessione;
    if (this.pausa || this.carta || !s) return;
    if (!silenzio) suona('tocco');
    const { premuti } = this.ingressi;
    const { incarico } = this.gioco;
    this.fermaTutto(s);
    this.gioco.congelato = true;
    const riprendi = tasto('Riprendi', 'primario', () => this.togliPausa());
    riprendi.dataset.indietro = '';
    const comandi = tasto('Comandi', '', () => mostraComandi(this.ingressi));
    comandi.dataset.azione = 'comandi';
    // compare solo se c'è qualcosa da vedere
    const foto = tasto('Le mie foto', '', () => void mostraAlbum());
    foto.hidden = true;
    void quanteFoto().then((n) => (foto.hidden = n === 0), () => {});
    const spiega = motivo?.muto ? ['iPadOS si è preso il controller e il gioco non lo sente più. Tocca Riprendi per continuare.'] : [];
    if (motivo?.muto && !daHome()) spiega.push('Se succede spesso prova ad aprire il gioco dalla schermata Home: in Safari tocca Condividi, poi Aggiungi alla schermata Home.');
    this.pausaMuta = !!motivo?.muto;
    this.pausa = el(
      'section',
      'pausa',
      el(
        'div',
        '',
        el('h1', '', 'In pausa'),
        ...(incarico ? [el('p', 'nota', `${numeroDi(incarico.missione)}: ${incarico.missione.titolo}${incarico.missione.lezione ? '' : `, ${minuti(incarico.partita.misure.tempo)}`}`)] : []),
        ...spiega.map((t) => el('p', 'nota', t)),
        riprendi,
        ...(incarico
          ? [
              ...(incarico.haPunto
                ? [tasto('Dal punto di controllo', '', () => {
                    incarico.riprendi();
                    this.togliPausa();
                  })]
                : []),
              tasto('Riprova da capo', '', () => this.riprova()),
            ]
          : [tasto('Riparti dalla base', '', () => {
              this.togliPausa();
              this.azioni.fai('riparti');
            })]),
        tasto('Impostazioni', '', () => mostraImpostazioni(this.gioco, this, this.ingressi, () => this.cambiate())),
        comandi,
        foto,
        tasto(!incarico ? 'Torna al menu' : incarico.missione.lezione ? 'Esci dalla lezione' : 'Esci dalla missione', '', () => this.esci()),
        ...(motivo ? [el('p', 'motivo', `Fermato da: ${motivo.testo}${premuti && !motivo.muto ? ` · premuti ${premuti}` : ''} · ${daHome() ? 'dalla Home' : 'dal browser'}`)] : []),
      ),
    );
    document.body.append(this.pausa);
    document.body.classList.add('ferma');
  }

  controllerRisentito(): void {
    if (this.pausaMuta && !document.querySelector('.pagina:not([hidden])')) this.togliPausa();
  }

  private togliPausa(): void {
    if (!this.pausa) return;
    this.pausa.remove();
    this.pausa = null;
    document.body.classList.remove('ferma');
    this.gioco.congelato = this.fermo;
  }

  /** Mostra le leve sopra qualunque schermata per spostarle. */
  mostraPerSpostare(attivo: boolean): void {
    document.body.classList.toggle('sposta-comandi', attivo);
    this.corpo.hidden = !attivo && !this.gioco.sessione;
    this.disponi();
  }
}

export function creaInterfacciaVolo(gioco: Gioco, ingressi: Ingressi): InterfacciaVolo {
  // la fisica si scarica mentre si guarda il menu: se fallisce si ritenta al momento di volare
  setTimeout(() => void gioco.prepara().catch(registraErrore), 1200);
  return new InterfacciaVolo(gioco, ingressi);
}
