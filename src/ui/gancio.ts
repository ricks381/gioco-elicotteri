import { CONFIG } from '../config';
import type { Gioco } from '../core/gioco';
import type { Avviso, Sessione } from '../core/sessione';
import { salvaImpostazioni } from '../core/impostazioni';
import { PartenzaLenta } from '../input/curve';
import type { Ingressi } from '../input/ingressi';
import { el, numero } from './dom';
import { icona } from './icone';
import { posto } from './leve';
import { componi } from './scritte';
import { suona } from '../audio/motore';

/** Pulsante che conta finché il dito resta giù, anche mentre altre dita tengono le leve. */
function tenuto(contenuto: string | Node, nome: string, classe: string, cambia: (giu: boolean) => void): HTMLButtonElement {
  const b = el('button', `tasto ${classe}`, contenuto);
  b.type = 'button';
  b.setAttribute('aria-label', nome);
  const su = () => {
    if (!b.classList.contains('premuto')) return;
    b.classList.remove('premuto');
    cambia(false);
  };
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    // il dito può scivolare un po' fuori senza che il comando si interrompa
    b.setPointerCapture(e.pointerId);
    b.classList.add('premuto');
    cambia(true);
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) b.addEventListener(t, su);
  return b;
}

/** Pulsante Gancio, frecce della corda, nome dell'oggetto a portata e cornice della vista dal gancio. */
export class ComandiGancio {
  readonly corpi: HTMLElement[];
  private readonly scritta = el('span');
  private readonly gancio = tenuto(this.scritta, 'Gancio', 'gancio', (giu) => {
    this.dito.gancio = giu;
    if (giu) this.colpo = true;
  });
  private readonly gruppo = el(
    'div',
    'gruppo-gancio',
    tenuto(icona('su'), 'Recupera la corda', 'freccia-corda recupera', (giu) => (this.dito.recupera = giu)),
    tenuto(icona('giu'), 'Cala la corda', 'freccia-corda cala', (giu) => (this.dito.cala = giu)),
    this.gancio,
  );
  /** Il tasto che aggancia, scritto accanto al nome quando si usa il controller. */
  private readonly invitoNome = el('em');
  private schemaScritto: Ingressi['schema'] | null = null;
  private readonly nome = el('div', 'etichetta', el('strong'), el('span'), this.invitoNome);
  private readonly altezza = el('b');
  private readonly riquadro: HTMLElement;
  private readonly dito = { gancio: false, cala: false, recupera: false };
  /** Un tocco più breve di un fotogramma vale comunque. */
  private colpo = false;
  private premuto = false;
  private daQuanto = 0;
  /** Questo tocco ha già fatto il suo lavoro. */
  private fatto = false;
  grande = false;
  private readonly partenza = new PartenzaLenta();

  constructor(private readonly gioco: Gioco, private readonly ingressi: Ingressi, private readonly avvisa: (a: Avviso) => void) {
    this.gancio.prepend(el('i'));
    const ingrandisci = el('button', 'ingrandisci');
    ingrandisci.type = 'button';
    ingrandisci.setAttribute('aria-label', 'Ingrandisci la vista dal gancio');
    ingrandisci.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.ingrandisci();
    });
    ingrandisci.dataset.azione = 'ingrandisci';
    const spegni = el('button', 'spegni', icona('chiudi'));
    spegni.type = 'button';
    spegni.setAttribute('aria-label', 'Spegni la vista dal gancio');
    spegni.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.accendiRiquadro(false);
      this.avvisa({ testo: 'Vista dal gancio spenta. La riaccendi {riquadro|dal pannello|con @}', tono: 'normale', dura: 4 });
    });
    spegni.dataset.azione = 'riquadro';
    for (const [a, b] of [['recupera', this.gruppo.children[0]], ['cala', this.gruppo.children[1]], ['gancio', this.gancio]] as const) (b as HTMLElement).dataset.azione = a;
    this.riquadro = el('div', 'riquadro', el('i', 'croce'), this.altezza, ingrandisci, spegni);
    this.riquadro.hidden = this.nome.hidden = true;
    this.corpi = [this.nome, this.riquadro, this.gruppo];
  }

  ingrandisci(): void {
    this.grande = !this.grande;
    this.riquadro.classList.toggle('grande', this.grande);
    suona('tocco');
  }

  accendiRiquadro(si: boolean): void {
    this.gioco.impostazioni.riquadro = si;
    salvaImpostazioni(this.gioco.impostazioni);
    suona(si ? 'acceso' : 'spento');
  }

  disponi(): void {
    const p = posto('gancio', this.gioco.impostazioni);
    this.gruppo.style.transform = `translate(${p.x}px, ${p.y}px)`;
  }

  /** Prima della fisica: legge dita, tastiera e controller. */
  leggi(dt: number, s: Sessione): void {
    const { operazioni: o } = s;
    if (s.volo.distrutto) return o.muovi(0);
    const c = this.ingressi;
    const dita = (this.dito.cala ? 1 : 0) - (this.dito.recupera ? 1 : 0);
    // da un grilletto la corda va in proporzione; da un tasto parte lenta e dopo mezzo secondo accelera
    const verso = c.quanto('cala') - c.quanto('recupera');
    const proporzionale = c.analogica(verso > 0 ? 'cala' : 'recupera');
    const lenta = this.partenza.passo(dt, proporzionale ? 0 : Math.sign(verso));
    o.muovi(dita || (proporzionale ? verso : lenta));
    const premuto = this.dito.gancio || c.tastiera.tiene('gancio') || this.colpo;
    this.colpo = false;
    if (premuto && !this.premuto) {
      this.fatto = false;
      this.daQuanto = 0;
    }
    this.premuto = premuto;
    if (premuto && !this.fatto) {
      this.daQuanto += dt;
      this.fatto = this.agisci(s, this.daQuanto >= CONFIG.corda.tieniPerSganciare);
    }
    const quanto = premuto && !this.fatto && s.operazioni.corda.carico ? Math.min(1, this.daQuanto / CONFIG.corda.tieniPerSganciare) : 0;
    this.gancio.style.setProperty('--tenuto', quanto.toFixed(2));
  }

  lascia(): void {
    Object.assign(this.dito, { gancio: false, cala: false, recupera: false });
    this.premuto = this.colpo = false;
  }

  /** Dal controller: agisce appena si preme, anche per sganciare in volo. */
  subito(s: Sessione): void {
    if (!s.volo.distrutto) this.agisci(s, true);
  }

  sgancia(s: Sessione): void {
    const chi = s.operazioni.corda.carico;
    if (!chi) return;
    s.operazioni.sgancia();
    this.avvisa({ testo: chi.persona ? 'Persona sganciata' : `${chi.nome} sganciato`, tono: 'normale' });
  }

  /** Fa la cosa giusta in questo momento. Restituisce true quando ha finito: per sganciare in aria con le dita bisogna tenere premuto (`sicuro`). */
  private agisci(s: Sessione, sicuro: boolean): boolean {
    const { operazioni: o } = s;
    const c = o.corda;
    if (c.presa) return false;
    if (c.carico?.persona) {
      const sale = !o.staSalendo;
      o.portaABordo(sale);
      suona('tocco');
      this.avvisa(sale ? { testo: 'Il cavo si recupera da solo: tieni fermo l’elicottero', tono: 'normale', dura: 5 } : { testo: 'Cavo fermo', tono: 'normale' });
      return true;
    }
    if (c.carico) {
      // appoggiato a terra basta un tocco
      if (c.altezza > 0.3 && !sicuro) return false;
      this.sgancia(s);
      return true;
    }
    if (o.alVerricello && c.riposto && !o.soccorso!.pronto) {
      suona('tocco');
      this.avvisa({ testo: 'Un attimo: l’addetto si sta preparando', tono: 'normale' });
    } else if (c.riposto) {
      o.calaDaSolo();
      suona('tocco');
      this.avvisa({ testo: `${o.alVerricello ? 'Il cavo' : 'Il gancio'} scende. {cala|Con le frecce lo regoli|Con @recupera e @cala lo regoli}`, tono: 'normale' });
    } else if (c.vicino) {
      if (c.vicino.impedimento) this.avvisa({ testo: c.vicino.impedimento, tono: 'attenzione', dura: 5 });
      else if (!o.aggancia()) this.avvisa({ testo: 'La corda non arriva: scendi un po’', tono: 'attenzione' });
    } else {
      suona('tocco');
      this.avvisa({ testo: o.alVerricello ? `Nessuno a portata: porta il gancio entro ${numero(CONFIG.corda.portata, 1)} m dalla persona` : o.fissoVicino ? 'Questo è fisso a terra: non si può sollevare' : `Niente a portata: porta il gancio entro ${numero(CONFIG.corda.portata, 1)} m da un oggetto`, tono: 'attenzione', dura: 3.5 });
    }
    return true;
  }

  /** Cosa farebbe adesso il tasto del gancio, se c'è qualcosa di utile da fare: serve quando il pulsante a schermo non si vede. */
  invito(s: Sessione): string {
    const { operazioni: o } = s;
    const c = o.corda;
    if (s.volo.distrutto || c.presa) return '';
    if (c.carico?.persona) return o.staSalendo ? 'Ferma il cavo' : 'Porta a bordo';
    if (c.carico) return 'Sgancia';
    if (c.riposto && o.alVerricello) return o.soccorso!.pronto ? 'Cala il cavo' : '';
    return '';
  }

  /** Dopo il disegno. */
  aggiorna(s: Sessione): void {
    const { operazioni: o } = s;
    const c = o.corda;
    const [stato, testo] = c.presa ? ['prende', 'Aggancio…'] : c.carico?.persona ? (o.staSalendo ? ['prende', 'Sale…'] : ['pronto', 'Porta a bordo']) : c.carico ? ['carico', 'Sgancia'] : c.riposto ? ['', o.alVerricello ? 'Cala cavo' : 'Cala gancio'] : c.vicino ? ['pronto', 'Aggancia'] : ['', 'Aggancia'];
    if (this.gancio.dataset.stato !== stato) this.gancio.dataset.stato = stato;
    if (this.scritta.textContent !== testo) this.scritta.textContent = testo;

    const a = o.aPortata;
    const { camera } = this.gioco.motore;
    if (!a && this.indicaPersona(s)) {
      this.vista(s);
      return;
    }
    const p = a?.sopra.clone().project(camera);
    this.nome.hidden = !a || !p || Math.abs(p.z) > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1;
    if (a && p && !this.nome.hidden) {
      const troppo = a.chi.massa > a.massimo * CONFIG.corda.tolleranza;
      const [n, kg] = [this.nome.children[0]!, this.nome.children[1]!];
      const peso = troppo ? `${numero(a.chi.massa)} kg, troppo pesante` : `${numero(a.chi.massa)} kg`;
      if (n.textContent !== a.chi.nome) n.textContent = a.chi.nome;
      if (kg.textContent !== peso) kg.textContent = peso;
      this.nome.dataset.tono = troppo ? 'grave' : '';
      this.invitoNome.hidden = troppo;
      if (this.ingressi.fonte === 'controller' && this.schemaScritto !== this.ingressi.schema) {
        this.schemaScritto = this.ingressi.schema;
        this.invitoNome.replaceChildren(...componi('{gancio||@ Aggancia}', this.ingressi));
      }
      // sotto l'oggetto, così non copre né lui né il gancio
      const x = ((p.x + 1) / 2) * innerWidth;
      const y = ((1 - p.y) / 2) * innerHeight;
      // in fondo allo schermo ci sono gli strumenti: lì il nome si mette di fianco
      this.nome.style.transform = y + 80 > innerHeight - 120 ? `translate(${(x + 34).toFixed(1)}px, ${Math.min(y - 16, innerHeight - 175).toFixed(1)}px)` : `translate(${x.toFixed(1)}px, ${(y + 26).toFixed(1)}px) translate(-50%, 0)`;
    }
    this.vista(s);
  }

  /** Col verricello pronto il nome della persona, con la distanza, resta sempre sullo schermo: indica da che parte andare. */
  private indicaPersona(s: Sessione): boolean {
    const { operazioni: o } = s;
    const r = o.soccorso;
    // in missione bastano la freccia e la colonna dell'obiettivo
    if (!r || s.obiettivo || !o.alVerricello || !r.vuole || r.fase !== 'terra' || r.salva || o.corda.presa) return false;
    const { camera } = this.gioco.motore;
    const t = r.persona.adesso.posizione;
    const q = t.clone().setY(t.y + 2.3).applyMatrix4(camera.matrixWorldInverse);
    const dietro = q.z > -0.5;
    const p = q.applyMatrix4(camera.projectionMatrix);
    let [x, y] = dietro ? [p.x < 0 ? 9 : -9, -0.2] : [p.x, p.y];
    // resta tra i comandi, senza finire sotto le dita
    x = Math.max(-0.5, Math.min(0.5, x));
    y = Math.max(-0.42, Math.min(0.55, y));
    const fuori = x !== p.x || y !== p.y;
    const metri = Math.hypot(t.x - s.volo.adesso.posizione.x, t.z - s.volo.adesso.posizione.z);
    const freccia = !fuori ? '' : x >= 0.5 ? ' a destra' : x <= -0.5 ? ' a sinistra' : '';
    const testo = `${numero(metri)} m${freccia}`;
    const [n, kg] = [this.nome.children[0]!, this.nome.children[1]!];
    if (n.textContent !== 'Persona da soccorrere') n.textContent = 'Persona da soccorrere';
    if (kg.textContent !== testo) kg.textContent = testo;
    this.nome.dataset.tono = '';
    this.invitoNome.hidden = true;
    this.nome.hidden = false;
    this.nome.style.transform = `translate(${(((x + 1) / 2) * innerWidth).toFixed(1)}px, ${(((1 - y) / 2) * innerHeight).toFixed(1)}px) translate(-50%, -100%)`;
    return true;
  }

  private vista(s: Sessione): void {
    const c = s.operazioni.corda;
    const vede = this.gioco.impostazioni.riquadro && !c.riposto && !['gancio', 'foto'].includes(s.telecamere.tipo);
    if (this.riquadro.hidden === vede) this.riquadro.hidden = !vede;
    if (vede) {
      const r = this.riquadro.getBoundingClientRect();
      this.gioco.riquadro.zona = r.width ? { x: r.left / innerWidth, y: r.top / innerHeight, l: r.width / innerWidth, a: r.height / innerHeight } : null;
      const t = `${c.carico ? 'carico' : 'gancio'} a ${numero(c.altezza, 1)} m`;
      if (this.altezza.textContent !== t) this.altezza.textContent = t;
    } else this.gioco.riquadro.zona = null;
  }

  spegni(): void {
    this.lascia();
    this.gioco.riquadro.zona = null;
    this.riquadro.hidden = this.nome.hidden = true;
  }
}
