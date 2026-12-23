import { CONFIG } from '../config';
import { Pilota, type Azione } from '../core/comandi';
import { erroreGrave, registraErrore } from '../core/errori';
import type { Gioco } from '../core/gioco';
import type { Avviso, Sessione } from '../core/sessione';
import type { Carico } from '../physics/carico';
import type { Telecamera } from '../core/telecamere';
import { ELICOTTERI, type IdElicottero } from '../vehicles/dati';
import { mostraComandi } from './comandi';
import { el, numero, tasto } from './dom';
import { mostraFoto } from './foto';
import { ComandiGancio } from './gancio';
import { icona } from './icone';
import { mostraImpostazioni } from './impostazioni';
import { Leve, posto } from './leve';
import { Strumenti } from './strumenti';
import { colpisci, ronza, suona } from './suoni';

const NOMI: Record<Telecamera, string> = { esterna: 'Esterna', abitacolo: 'Abitacolo', gancio: 'Gancio', portellone: 'Portellone', cinematica: 'Cinematica', foto: 'Foto' };

/** Pulsante da usare in volo: risponde appena il dito tocca, anche mentre altre dita tengono le leve (in Safari "click" allora non arriva). */
function tastoVolo(contenuto: string | Node, nome: string, classe: string, tocco: () => void): HTMLButtonElement {
  const b = el('button', `tasto ${classe}`.trim(), contenuto);
  b.type = 'button';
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
  { testo: (r) => (r ? 'Alza piano la leva sinistra: è il collettivo' : 'Spingi in su la leva sinistra per decollare'), fatto: (s) => s.volo.letture.altezza > 4 },
  { testo: () => 'Con la leva destra inclini l’elicottero: spingila avanti per partire', fatto: (s) => s.volo.letture.suolo > 9 },
  { testo: () => 'Tocca Hovering per fermarti sul posto', fatto: (s) => s.volo.comandi.hovering },
  { testo: () => 'Per sollevare un oggetto tocca Cala gancio', fatto: (s) => !s.operazioni.corda.riposto, quando: (s) => s.volo.letture.suolo < 5 && s.volo.letture.altezza > 6 && vicinoAgliOggetti(s) },
  { testo: () => 'Porta il gancio sopra l’oggetto: quando si illumina, tocca Aggancia', fatto: (s) => s.operazioni.corda.carico !== null, quando: (s) => !s.operazioni.corda.riposto },
];
const CHIAVE_CONSIGLI = 'elicotteri.consigli';

/** Tutto ciò che sta sopra l'immagine durante il volo. */
export class InterfacciaVolo {
  readonly pilota: Pilota;
  readonly leve: Leve;
  private readonly strumenti = new Strumenti();
  private readonly corpo: HTMLElement;
  private readonly hovering: HTMLButtonElement;
  private readonly gancio: ComandiGancio;
  private readonly tastoLuci = tastoVolo(icona('luci'), 'Luci', 'piccolo', () => this.apri('luci'));
  private readonly messaggio = el('p', 'messaggio');
  private readonly allarme = el('p', 'messaggio allarme');
  private readonly buio = el('div', 'buio');
  private menu: HTMLElement | null = null;
  private pausa: HTMLElement | null = null;
  private restaMessaggio = 0;
  private consiglio = this.leggiConsiglio();
  private primaDellaFoto: Telecamera = 'esterna';
  private statoPannello = '';
  private lavorava = 0;
  private veglia: { release(): Promise<void> } | null = null;

  constructor(private readonly gioco: Gioco) {
    const i = gioco.impostazioni;
    this.pilota = new Pilota(i);
    this.leve = new Leve(this.pilota, i);
    this.leve.alTocco = () => this.chiudiMenu();
    this.hovering = tastoVolo('Hovering', 'Hovering', 'hovering', () => this.cambiaHovering());
    this.gancio = new ComandiGancio(gioco, this.pilota, (a) => this.avvisa(a));
    this.messaggio.setAttribute('role', 'status');
    this.allarme.setAttribute('role', 'alert');
    this.corpo = el(
      'div',
      'volo',
      this.leve.superficie,
      this.strumenti.corpo,
      el('div', 'messaggi', this.allarme, this.messaggio),
      this.hovering,
      ...this.gancio.corpi,
      el(
        'div',
        'angolo',
        tastoVolo(icona('pannello'), 'Motore ed elicottero', 'piccolo', () => this.apri('pannello')),
        this.tastoLuci,
        tastoVolo(icona('telecamera'), 'Telecamera', 'piccolo', () => this.apri('telecamere')),
        tastoVolo(icona('pausa'), 'Pausa', 'piccolo', () => this.mettiInPausa()),
      ),
      this.buio,
    );
    this.corpo.hidden = true;
    document.body.append(this.corpo);

    this.pilota.azione = (a) => this.azione(a);
    this.pilota.alCambioFonte = (f) => document.body.classList.toggle('senza-leve', f !== 'dita');
    const daTastiera = (giu: boolean) => (e: KeyboardEvent) => {
      if (!this.gioco.sessione || e.metaKey || e.ctrlKey || e.altKey || e.repeat || document.querySelector('.pagina, .scatto')) return;
      if (this.pausa && giu && !['Escape', 'KeyP'].includes(e.code)) return;
      if (this.pilota.tasto(e.code, giu)) e.preventDefault();
    };
    addEventListener('keydown', daTastiera(true));
    addEventListener('keyup', daTastiera(false));
    addEventListener('resize', () => this.disponi());
    matchMedia('(orientation: portrait)').addEventListener('change', (e) => e.matches && this.interrotto());
    document.addEventListener('visibilitychange', () => !document.hidden && this.gioco.sessione && void this.sveglio());
    gioco.alleInterruzioni = () => this.interrotto();
    this.disponi();
  }

  /** Decolla: carica la fisica se serve e passa dalla vetrina al volo. */
  async vola(id: IdElicottero, dove?: { x: number; z: number; altezza: number; prua: number }): Promise<void> {
    if (document.body.classList.contains('in-partenza')) return;
    document.body.classList.add('in-partenza');
    try {
      const s = await this.gioco.prepara();
      s.avvisa = (a) => this.avvisa(a);
      s.alEvento = (e) => {
        if (e.tipo === 'atterraggio') suona(e.voto === 'perfetto' ? 'bene' : e.voto === 'duro' ? 'attenzione' : 'grave');
        else if (e.tipo === 'incidente' || e.tipo === 'senzaCarburante') suona('grave');
        else if (e.tipo === 'aggancio') colpisci('aggancio');
        else if (e.tipo === 'sgancio') colpisci('sgancio');
        else if (e.tipo === 'tesa') colpisci('tesa');
        else if (e.tipo === 'botta') colpisci((e.chi as Partial<Carico>).dati?.suono ?? 'metallo', Math.min(1, e.velocita / 6));
        if (e.tipo === 'incidente') this.pilota.azzera(s.volo);
      };
      this.togliPausa();
      await this.gioco.vola(id, dove);
      this.leve.collega(s.volo, s.telecamere);
      this.corpo.hidden = false;
      document.body.classList.add('in-volo');
      this.gioco.leggiComandi = (dt) => this.leggi(dt);
      this.gioco.dopoIlDisegno = (dt) => this.aggiorna(dt);
      this.disponi();
      this.aggiorna(0);
      if (this.verticale()) this.interrotto();
      void this.sveglio();
    } catch (e) {
      erroreGrave('Il volo non può cominciare', e);
    } finally {
      document.body.classList.remove('in-partenza');
    }
  }

  /** Torna alla vetrina. */
  esci(): void {
    this.togliPausa();
    this.chiudiMenu();
    this.leve.collega(null, null);
    this.gancio.spegni();
    this.gioco.leggiComandi = this.gioco.dopoIlDisegno = null;
    this.gioco.atterra();
    this.corpo.hidden = true;
    document.body.classList.remove('in-volo');
    this.restaMessaggio = 0;
    ronza((this.lavorava = 0));
    void this.veglia?.release().catch(() => {});
    this.veglia = null;
  }

  /** Lo schermo non si spegne mentre si vola col gamepad. */
  private async sveglio(): Promise<void> {
    try {
      this.veglia = await (navigator as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen') ?? null;
    } catch {
      // risparmio energetico attivo: si continua lo stesso
    }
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
    const acceso = String(s.volo.comandi.hovering);
    if (this.hovering.getAttribute('aria-pressed') !== acceso) this.hovering.setAttribute('aria-pressed', acceso);
    this.buio.style.opacity = s.buio.toFixed(2);
    const { portellone, porta, pieghe, luci, faro } = s.elicottero.impianti;
    const lavora = this.gioco.congelato ? 0 : !pieghe.ferma ? 88 : !portellone.ferma || !porta.ferma ? 120 : Math.abs(s.operazioni.corda.velocita) > 0.1 ? 150 : 0;
    if (lavora !== this.lavorava) ronza((this.lavorava = lavora));
    const luce = String(luci || faro);
    if (this.tastoLuci.dataset.acceso !== luce) this.tastoLuci.dataset.acceso = luce;
    this.tastoLuci.hidden = !s.elicottero.haLuci;
    if (!this.gioco.congelato) {
      this.restaMessaggio -= dt;
      if (this.restaMessaggio <= 0) this.suggerisci(s);
      this.controllaAllarmi(s);
    }
    if (this.menu?.dataset.tipo === 'pannello' && this.statoPannello !== this.descriviPannello(s)) this.apri('pannello', true);
  }

  private avvisa({ testo, tono, dura = 2.8 }: Avviso): void {
    this.messaggio.textContent = testo;
    this.messaggio.dataset.tono = tono;
    this.restaMessaggio = dura;
  }

  /** Pericoli che restano a schermo finché durano. */
  private controllaAllarmi(s: Sessione): void {
    const v = s.volo;
    const l = v.letture;
    let testo = '';
    if (v.distrutto) testo = '';
    else if (s.operazioni.corda.troppo && s.operazioni.corda.tensione > s.operazioni.corda.capacita * 3) testo = `Troppo pesante: il gancio regge ${numero(s.operazioni.corda.capacita)} kg`;
    else if (l.vortice > 0.25) testo = 'Cadi nella tua stessa aria: spingi avanti la leva destra';
    else if (!v.controllo.posato && l.altezza > 1 && v.motore.stato !== 'acceso') testo = 'Motori spenti: abbassa la leva sinistra e plana';
    else if (!v.controllo.posato && v.giri < CONFIG.volo.giriBassi && l.altezza > 0.5) testo = 'Giri bassi: chiedi meno potenza';
    else if (v.consumaCarburante && v.carburante < v.carattere.carburante * 0.08) testo = 'Carburante quasi finito: torna alla base';
    else if (s.rifornisce) testo = 'Rifornimento in corso';
    if (this.allarme.textContent === testo) return;
    if (testo && !s.rifornisce) suona('attenzione');
    this.allarme.dataset.tono = s.rifornisce ? 'bene' : 'grave';
    this.allarme.textContent = testo;
  }

  private leggiConsiglio(): number {
    try {
      return Number(localStorage.getItem(CHIAVE_CONSIGLI)) || 0;
    } catch {
      return 0;
    }
  }

  private suggerisci(s: Sessione): void {
    const c = CONSIGLI[this.consiglio];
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
    if (this.messaggio.textContent !== testo) {
      this.messaggio.textContent = testo;
      this.messaggio.dataset.tono = 'normale';
    }
  }

  private azione(a: Azione): void {
    if (this.gioco.sessione?.telecamere.tipo === 'foto') return;
    if (a === 'pausa') return this.pausa ? this.togliPausa() : this.mettiInPausa();
    if (this.pausa) return;
    if (a === 'hovering') this.cambiaHovering();
    else if (a === 'pannello') this.apri('pannello');
    else {
      const giro = this.telecamereDisponibili().filter((t) => t !== 'foto');
      this.inquadra(giro[(giro.indexOf(this.gioco.sessione!.telecamere.tipo) + 1) % giro.length]!);
    }
  }

  private cambiaHovering(): void {
    const s = this.gioco.sessione;
    if (!s || s.volo.distrutto) return;
    const acceso = this.pilota.hovering(s.volo);
    suona(acceso ? 'acceso' : 'spento');
    this.avvisa({ testo: acceso ? 'Hovering attivo: resta fermo, spostamenti lenti e precisi' : 'Hovering spento', tono: 'normale' });
  }

  private telecamereDisponibili(): Telecamera[] {
    return ['esterna', 'abitacolo', 'gancio', 'portellone', 'cinematica', 'foto'];
  }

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
    return this.telecamereDisponibili().map((t) => {
      const nome = t === 'portellone' && s.attivo === 'ch47' ? 'Rampa' : NOMI[t];
      const b = tastoVolo(nome, nome, '', () => {
        this.chiudiMenu();
        this.inquadra(t);
      });
      b.setAttribute('aria-pressed', String(t === s.telecamere.tipo));
      return b;
    });
  }

  /** Luci di posizione con lampeggianti, e faro di atterraggio: ognuna si accende e si spegne da sola. */
  private elencoLuci(s: Sessione): HTMLElement[] {
    const i = s.elicottero.impianti;
    const voce = (nome: string, campo: 'luci' | 'faro') => {
      const b = tastoVolo(nome, nome, '', () => {
        i[campo] = !i[campo];
        suona(i[campo] ? 'acceso' : 'spento');
        b.setAttribute('aria-pressed', String(i[campo]));
      });
      b.setAttribute('aria-pressed', String(i[campo]));
      return b;
    };
    return [voce('Luci di posizione', 'luci'), voce('Faro', 'faro')];
  }

  /** Ciò da cui dipendono i pulsanti del pannello: se cambia, il pannello si ridisegna. */
  private descriviPannello(s: Sessione): string {
    const { portellone, porta, pieghe } = s.elicottero.impianti;
    const { operazioni: o } = s;
    const r = o.soccorso;
    return [r && [r.vuole, r.attivo, r.fase, r.puoSmettere, r.puoSganciare, r.occupato].join(), !!o.corda.carico, o.corda.riposto, o.inDisordine, this.gioco.impostazioni.riquadro, s.attivo, s.puoCambiare, s.volo.motore.stato, s.volo.controllo.posato, s.volo.distrutto, s.puoRipiegare, s.puoAprire, portellone.meta, porta.meta, pieghe.meta, pieghe.t === 0].join();
  }

  private pannello(s: Sessione): HTMLElement[] {
    this.statoPannello = this.descriviPannello(s);
    const v = s.volo;
    const o = s.operazioni;
    const r = o.soccorso;
    const fai = (testo: string, cosa: () => void) =>
      tastoVolo(testo, testo, '', () => {
        this.chiudiMenu();
        suona('tocco');
        cosa();
      });
    const voci: HTMLElement[] = [];
    const gira = v.motore.stato === 'acceso' || v.motore.stato === 'avviamento';
    const { impianti, dati } = s.elicottero;
    const { pieghe, prontoAlVolo } = impianti;
    if (!v.distrutto && !gira && prontoAlVolo) voci.push(fai('Accendi i motori', () => s.accendi()));
    // in volo si spengono solo in modalità realistica, per provare l'autorotazione
    else if (gira && !v.distrutto && (v.controllo.posato || v.controllo.modalita === 'realistica')) voci.push(fai(v.controllo.posato ? 'Spegni i motori' : 'Spegni i motori in volo', () => v.motore.spegni()));
    if (s.puoAprire) {
      for (const { chiave, nome } of dati.aperture) {
        // chi lavora al portellone non si chiude fuori
        if (chiave === 'portellone' && s.attivo === 'seahawk' && r?.occupato) continue;
        const corsa = impianti[chiave];
        voci.push(fai(`${corsa.meta ? 'Chiudi' : 'Apri'} ${nome}`, () => (corsa.meta = corsa.meta ? 0 : 1)));
      }
    }
    if (s.attivo === 'seahawk' && r && !v.distrutto && prontoAlVolo) {
      if (r.fase === 'bordo' && s.puoCambiare) voci.push(fai('Fai scendere la persona', () => r.faiScendere()));
      if (!r.vuole && !r.attivo && s.puoAprire && !o.corda.carico && !o.corda.presa && r.fase !== 'sale' && r.fase !== 'scende') {
        voci.push(fai('Usa il verricello', () => {
          o.usaVerricello();
          this.avvisa({ testo: 'Si apre il portellone e l’addetto si prepara…', tono: 'normale', dura: 5 });
        }));
      }
      if (r.puoSganciare) voci.push(fai('Sgancia la persona', () => o.sgancia()));
      if (r.puoSmettere) voci.push(fai('Torna al gancio', () => r.smetti()));
    }
    if (s.puoRipiegare) voci.push(fai(pieghe.meta ? 'Apri pale e coda' : 'Ripiega pale e coda', () => (pieghe.meta = pieghe.meta ? 0 : 1)));
    if (!s.operazioni.corda.riposto && !this.gioco.impostazioni.riquadro) voci.push(fai('Accendi vista dal gancio', () => this.gancio.accendiRiquadro(true)));
    if (s.operazioni.inDisordine) voci.push(fai('Rimetti a posto gli oggetti', () => {
      s.operazioni.riordina();
      this.avvisa({ testo: 'Gli oggetti sono tornati al loro posto, a est del piazzale', tono: 'bene' });
    }));
    if (s.puoCambiare) {
      const altro: IdElicottero = s.attivo === 'ch47' ? 'seahawk' : 'ch47';
      voci.push(
        fai(`Passa al ${ELICOTTERI[altro].nome}`, () => {
          this.pilota.azzera(v);
          s.cambia(altro);
          this.leve.collega(s.volo, s.telecamere);
        }),
      );
    }
    voci.push(fai('Riparti dalla base', () => this.riparti()));
    if (!s.puoCambiare && !v.distrutto) voci.push(el('p', 'nota', `Per cambiare elicottero${v.controllo.modalita === 'assistita' ? ' o spegnere i motori' : ''}, atterra.`));
    return voci;
  }

  private riparti(): void {
    const s = this.gioco.sessione!;
    s.allaBase();
    this.leve.collega(s.volo, s.telecamere);
  }

  private inquadra(t: Telecamera): void {
    const s = this.gioco.sessione!;
    suona('tocco');
    if (t === 'foto') {
      this.primaDellaFoto = s.telecamere.tipo;
      this.leve.lasciaTutto();
      this.pilota.azzera(s.volo);
      document.body.classList.add('in-foto');
      // le leve spariscono: tutto lo schermo muove la telecamera
      this.leve.soloSguardo = true;
      mostraFoto(this.gioco, () => {
        document.body.classList.remove('in-foto');
        this.leve.soloSguardo = false;
        this.gioco.inquadra(this.primaDellaFoto);
      });
    }
    this.gioco.inquadra(t);
  }

  // --- pausa

  /** Notifica, cambio di app, iPad girato in verticale: comandi a zero e gioco in pausa. */
  private interrotto(): void {
    const s = this.gioco.sessione;
    if (!s) return;
    this.leve.lasciaTutto();
    this.gancio.lascia();
    this.pilota.azzera(s.volo);
    if (s.telecamere.tipo !== 'foto') this.mettiInPausa(true);
  }

  private mettiInPausa(silenzio = false): void {
    if (this.pausa || !this.gioco.sessione) return;
    if (!silenzio) suona('tocco');
    this.chiudiMenu();
    this.leve.lasciaTutto();
    this.gancio.lascia();
    this.pilota.azzera(this.gioco.sessione.volo);
    this.gioco.congelato = true;
    ronza((this.lavorava = 0));
    const cambiate = () => {
      this.gioco.sessione?.applicaImpostazioni();
      this.disponi();
    };
    this.pausa = el(
      'section',
      'pausa',
      el(
        'div',
        '',
        el('h1', '', 'In pausa'),
        tasto('Riprendi', 'primario', () => this.togliPausa()),
        tasto('Riparti dalla base', '', () => {
          this.togliPausa();
          this.riparti();
        }),
        tasto('Impostazioni', '', () => mostraImpostazioni(this.gioco, this, cambiate)),
        tasto('Comandi', '', mostraComandi),
        tasto('Torna al menu', '', () => this.esci()),
      ),
    );
    document.body.append(this.pausa);
    document.body.classList.add('ferma');
  }

  private togliPausa(): void {
    if (!this.pausa) return;
    this.pausa.remove();
    this.pausa = null;
    document.body.classList.remove('ferma');
    this.gioco.congelato = this.gioco.sessione?.telecamere.tipo === 'foto';
  }

  /** Mostra le leve sopra qualunque schermata per spostarle col dito. */
  mostraPerSpostare(attivo: boolean): void {
    document.body.classList.toggle('sposta-comandi', attivo);
    this.corpo.hidden = !attivo && !this.gioco.sessione;
    this.disponi();
  }
}

export function creaInterfacciaVolo(gioco: Gioco): InterfacciaVolo {
  // la fisica si scarica mentre si guarda il menu: se fallisce si ritenta al momento di volare
  setTimeout(() => void gioco.prepara().catch(registraErrore), 1200);
  return new InterfacciaVolo(gioco);
}
