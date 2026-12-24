import { CONFIG } from '../config';
import type { Impostazioni } from '../core/impostazioni';
import { avvicina, limita } from '../physics/numeri';
import type { Volo } from '../physics/volo';
import { corridoio, curva, curvaCoppia, Rampa, type Coppia } from './curve';
import type { Ingressi } from './ingressi';

export interface Assi {
  /** Leva sinistra: ruota (destra positiva) e sali (su positivo). */
  gira: number;
  su: number;
  /** Leva destra. */
  destra: number;
  avanti: number;
}

const fermi = (): Assi => ({ gira: 0, su: 0, destra: 0, avanti: 0 });
const segno = (inverti: boolean): 1 | -1 => (inverti ? -1 : 1);

/** Trasforma le azioni di dita, tastiera e controller nei comandi dell'elicottero: riempie `Comandi` di `physics/controllo.ts`. */
export class Pilota {
  /** Assi delle leve a schermo, già da -1 a 1 ma senza curva. */
  readonly dita = fermi();
  /** Comandi fini accesi: ogni movimento si riduce, qualunque sia il mezzo. */
  fini = false;
  private readonly tasti = fermi();
  private readonly girando = new Rampa();
  private readonly salendo = new Rampa();
  /** La leva sinistra comanda direttamente il collettivo solo con le dita e in modalità realistica. */
  private collettivoADito = false;

  constructor(private readonly impostazioni: Impostazioni, private readonly ingressi: Ingressi) {}

  /** La leva sinistra resta dove viene lasciata? */
  levaResta(volo: Volo): boolean {
    return volo.controllo.modalita === 'realistica' && !volo.comandi.hovering;
  }

  /** Comandi fini attivi adesso, accesi o tenuti. */
  get fine(): boolean {
    return this.fini || this.ingressi.quanto('finiTenuti') > 0;
  }

  /** Tutte le leve al centro (interruzioni, cambio di elicottero). Il collettivo resta dov'è, come su un elicottero vero. */
  azzera(volo?: Volo): void {
    this.ingressi.tastiera.azzera();
    Object.assign(this.dita, fermi());
    Object.assign(this.tasti, fermi());
    this.girando.valore = this.salendo.valore = 0;
    if (volo) Object.assign(volo.comandi, { su: 0, gira: 0, avanti: 0, destra: 0 });
  }

  /** Accende o spegne l'hovering. Uscendo, la leva sinistra riparte dal passo che i rotori hanno adesso. */
  hovering(volo: Volo, attivo = !volo.comandi.hovering): boolean {
    volo.comandi.hovering = attivo;
    if (volo.controllo.modalita === 'realistica') {
      volo.comandi.collettivo = limita(volo.letture.passo, 0, 1);
      // la leva cambia significato: finché non la si riprende non comanda nulla
      this.dita.su = 0;
    }
    return attivo;
  }

  /** Leve a schermo e tastiera hanno la stessa curva e le stesse inversioni. */
  private daLeve(a: Assi): Assi {
    const i = this.impostazioni;
    const morta = CONFIG.comandi.zonaMorta;
    // la leva destra è un cerchio: la curva agisce sulla distanza dal centro, la direzione resta quella del dito
    const c = curvaCoppia({ x: a.destra, y: a.avanti }, i.sensibilita, morta);
    return {
      destra: c.x,
      avanti: c.y * segno(i.invertiAvanti),
      // sulla leva sinistra i due assi sono separati: chi sale non deve ruotare per sbaglio
      gira: curva(a.gira, i.sensibilita, CONFIG.comandi.zonaMortaRotazione),
      su: curva(a.su * segno(i.invertiSali), i.sensibilita, morta),
    };
  }

  /** I tasti sono tutto o niente: la leva simulata si muove in un quarto di secondo. */
  private daTastiera(dt: number): Assi {
    const t = this.ingressi.tastiera;
    const c = t.verso('inclina');
    const vuole: Assi = { destra: c.x, avanti: c.y, su: +t.tiene('sali') - +t.tiene('scendi'), gira: +t.tiene('ruotaDestra') - +t.tiene('ruotaSinistra') };
    for (const asse of ['gira', 'su', 'destra', 'avanti'] as const) this.tasti[asse] = avvicina(this.tasti[asse], vuole[asse], dt * (vuole[asse] === 0 ? 6 : 3.5));
    return this.tasti;
  }

  private daController(dt: number, volo: Volo): Assi {
    const { ingressi: c } = this;
    const { controller: k } = CONFIG;
    const s = c.scelte;
    const inclina = curvaCoppia(c.levetta('inclina'), s.volo);
    const leva: Coppia = c.levetta('saliRuota');
    const coppia = (rampa: Rampa, piu: 'sali' | 'ruotaDestra', meno: 'scendi' | 'ruotaSinistra', massimo: number, sale: number, cala: number) => {
      const v = c.quanto(piu) - c.quanto(meno);
      const proporzionale = c.analogica(v >= 0 ? piu : meno);
      return rampa.passo(dt, proporzionale ? v : v * massimo, proporzionale ? 1e-6 : sale, proporzionale ? 1e-6 : cala);
    };
    // su un tasto la sensibilità della rotazione decide quanto in fretta cresce e fin dove arriva
    const gira = corridoio(leva.x) || coppia(this.girando, 'ruotaDestra', 'ruotaSinistra', Math.min(1, s.rotazione), k.rotazioneSale / Math.max(1, s.rotazione), k.rotazioneCala);
    const su = corridoio(leva.y) || coppia(this.salendo, 'sali', 'scendi', 1, k.salitaTasto, k.salitaTasto);
    const a: Assi = { destra: inclina.x, avanti: inclina.y * segno(s.invertiInclina), gira: curva(gira, s.rotazione, 0), su: curva(su, s.volo, 0) * segno(s.invertiSali) };
    if (volo.comandi.hovering) {
      // con l'hovering la velocità ha un tetto basso: tutta la corsa della levetta serve a dosarlo, e si corregge di mezzo metro
      const { avanti, indietro, lato } = volo.carattere;
      const tetto = CONFIG.comandi.hoveringMassimo;
      a.avanti *= Math.min(1, tetto / (a.avanti > 0 ? avanti : indietro));
      a.destra *= Math.min(1, tetto / lato);
    }
    return a;
  }

  /** Da chiamare a ogni fotogramma, prima della fisica. */
  aggiorna(dt: number, volo: Volo): void {
    const { fonte } = this.ingressi;
    const tasti = this.daTastiera(dt);
    const a = fonte === 'dita' ? this.daLeve(this.dita) : fonte === 'tastiera' ? this.daLeve(tasti) : this.daController(dt, volo);
    const quanto = this.fine ? CONFIG.comandi.fini : 1;
    const k = volo.comandi;
    k.destra = a.destra * quanto;
    k.avanti = a.avanti * quanto;
    k.gira = a.gira * quanto;
    if (this.levaResta(volo)) {
      k.su = 0;
      if (fonte === 'dita') {
        if (this.collettivoADito) k.collettivo = limita((this.dita.su * segno(this.impostazioni.invertiSali) + 1) / 2, 0, 1);
      } else k.collettivo = limita(k.collettivo + a.su * quanto * CONFIG.comandi.collettivoAlSecondo * dt, 0, 1);
    } else k.su = a.su * quanto;
  }

  /** La leva sinistra a schermo è stata presa o lasciata. */
  prende(attivo: boolean): void {
    this.collettivoADito = attivo;
  }
}
