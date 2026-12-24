import type { Gioco } from '../core/gioco';
import { AZIONI } from '../input/azioni';
import { Fuoco, type Motivo } from '../input/fuoco';
import type { Ingressi } from '../input/ingressi';
import { avviso } from './avviso';
import { avviaGuidata } from './guidata';
import { Navigazione } from './navigazione';
import { proteggiDaSafari } from './safari';
import { doveSono } from './schermate';
import { audioBloccato, sveglia } from '../audio/motore';
import type { InterfacciaVolo } from './volo';

const ALTRO = 'un’altra app o un pannello di iPadOS';

/** Collega dita, tastiera e controller alle schermate. Nasce prima del gioco: anche una schermata d'errore si deve poter usare col controller. */
export class Regia {
  private gioco: Gioco | null = null;
  private volo: InterfacciaVolo | null = null;
  private readonly navigazione: Navigazione;
  private readonly dita = new Set<number>();
  private readonly fuoco: Fuoco;
  /** Ultima volta che il gioco ha chiesto i comandi. */
  private ultimo = 0;
  private visto = false;
  /** Avviso dell'audio: quanto si è aspettato, e come toglierlo. */
  private attesaAudio = 0;
  private togliAudio: (() => void) | null = null;
  /** Controller sconosciuti per cui si è rinunciato alla procedura guidata. */
  private readonly rinunce = new Set<string>();

  constructor(private readonly ingressi: Ingressi) {
    proteggiDaSafari(ingressi);
    this.navigazione = new Navigazione(ingressi, (x, y, z) => this.gioco?.orbita(x, y, z));
    ingressi.doveSono = () => doveSono(this.gioco?.sessione);
    ingressi.scatta = (a, da) => {
      const { contesto } = AZIONI[a];
      if (contesto === 'menu') this.navigazione.fai(a);
      else if (contesto === 'foto') this.volo?.scattaFoto(a);
      else if (contesto === 'mappa') this.volo?.scattaMappa(a);
      else this.volo?.scatta(a, da);
    };
    ingressi.alCollegamento = () => this.volo?.controllerTrovato();
    ingressi.alloScollegamento = () => this.volo?.controllerPerso();
    ingressi.alCambio.add((f) => {
      document.body.classList.toggle('senza-leve', f !== 'dita');
      document.body.classList.toggle('con-controller', f === 'controller');
    });

    // un dito sullo schermo riporta i comandi a schermo; col mouse solo se si stava usando il controller
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType !== 'mouse') this.dita.add(e.pointerId);
        else if (ingressi.fonte !== 'controller') return;
        ingressi.dita = this.dita.size;
        ingressi.usa('dita');
      },
      true,
    );
    for (const t of ['pointerup', 'pointercancel']) {
      document.addEventListener(t, (e) => {
        this.dita.delete((e as PointerEvent).pointerId);
        ingressi.dita = this.dita.size;
      }, true);
    }
    const giu = new Set<string>();
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.repeat ? giu.has(e.code) : ingressi.daTastiera(e.code, true)) {
        giu.add(e.code);
        e.preventDefault();
      }
    });
    addEventListener('keyup', (e) => {
      giu.delete(e.code);
      ingressi.daTastiera(e.code, false);
    });
    const via = () => {
      giu.clear();
      this.dita.clear();
      ingressi.dita = 0;
      ingressi.interrompi();
    };
    const interruzione = (m: Motivo) => {
      via();
      this.gioco?.alleInterruzioni?.(m);
    };
    let togliFocus: (() => void) | null = null;
    this.fuoco = new Fuoco(
      () => {
        // nessun controller in giro: il focus se n'è andato per altro
        if (!ingressi.collegato) return interruzione({ testo: ALTRO });
        interruzione({ testo: `il controller tace, senza focus${ingressi.premuti && ` (${ingressi.premuti})`}`, muto: true });
        // nei menu e nelle foto non c'è la pausa a spiegarlo
        if (ingressi.fonte === 'controller' && !document.querySelector('.pausa .nota')) togliFocus = avviso(['iPadOS si è preso il controller: tocca lo schermo per continuare'], 15);
      },
      () => {
        togliFocus?.();
        this.volo?.controllerRisentito();
      },
    );
    addEventListener('focus', () => togliFocus?.());
    addEventListener('blur', () => {
      // con le dita sui comandi non è stato un pulsante del controller. Senza dita può esserlo anche se il controller non si è ancora visto
      if (this.dita.size || document.hidden) interruzione({ testo: ALTRO });
      else this.fuoco.perso();
    });
    document.addEventListener('visibilitychange', () => {
      this.fuoco.lascia();
      via();
    });
    // il gioco non è ancora partito, o si è rotto: il controller si legge lo stesso
    ingressi.riserva(() => !this.gioco || (!this.gioco.inPausa && performance.now() - this.ultimo > 300), (dt) => this.passo(dt));
  }

  collega(gioco: Gioco, volo: InterfacciaVolo): void {
    this.gioco = gioco;
    this.volo = volo;
    gioco.leggiIngressi = (dt) => {
      this.ultimo = performance.now();
      this.passo(dt);
    };
  }

  private passo(dt: number): void {
    const c = this.ingressi;
    this.fuoco.passo(dt);
    c.passo(dt);
    this.navigazione.passo(dt);
    this.volo?.segui(dt);
    if (c.collegato !== this.visto) {
      this.visto = c.collegato;
      document.body.classList.toggle('controller-visto', this.visto);
    }
    this.seguiAudio(dt);
    const sconosciuto = c.lettore.daGuidare;
    if (!sconosciuto && c.collegato && c.lettore.pad!.id in c.guidate) this.rinunce.delete(c.lettore.pad!.id);
    if (sconosciuto && this.gioco && !this.rinunce.has(sconosciuto.id) && c.situazione !== 'niente') {
      if (c.situazione === 'volo') this.volo?.scatta('pausa', 'controller');
      avviaGuidata(c, sconosciuto.id, () => this.rinunce.add(sconosciuto.id));
    }
  }

  /** In Safari un tasto del controller può non valere come tocco: l'audio resta muto finché non si tocca lo schermo. Si continua a giocare. */
  private seguiAudio(dt: number): void {
    if (this.ingressi.lettore.mosso) sveglia();
    if (!audioBloccato()) {
      this.togliAudio?.();
      this.togliAudio = null;
      return;
    }
    if (this.ingressi.fonte !== 'controller' || this.togliAudio || this.attesaAudio < 0 || !this.gioco) return;
    this.attesaAudio += dt;
    if (this.attesaAudio < 1.2) return;
    this.attesaAudio = -1;
    this.togliAudio = avviso(['Tocca lo schermo una volta per attivare l’audio'], 15);
  }
}
