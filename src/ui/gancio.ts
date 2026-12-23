import { CONFIG } from '../config';
import type { Gioco } from '../core/gioco';
import type { Pilota } from '../core/comandi';
import type { Avviso, Sessione } from '../core/sessione';
import { salvaImpostazioni } from '../core/impostazioni';
import { el, numero } from './dom';
import { icona } from './icone';
import { posto } from './leve';
import { suona } from './suoni';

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
  private readonly nome = el('div', 'etichetta', el('strong'), el('span'));
  private readonly altezza = el('b');
  private readonly riquadro: HTMLElement;
  private readonly dito = { gancio: false, cala: false, recupera: false };
  /** Un tocco più breve di un fotogramma vale comunque. */
  private colpo = false;
  private premuto = false;
  private daQuanto = 0;
  /** Questo tocco ha già fatto il suo lavoro. */
  private fatto = false;
  private grande = false;

  constructor(private readonly gioco: Gioco, private readonly pilota: Pilota, private readonly avvisa: (a: Avviso) => void) {
    this.gancio.prepend(el('i'));
    const ingrandisci = el('button', 'ingrandisci');
    ingrandisci.type = 'button';
    ingrandisci.setAttribute('aria-label', 'Ingrandisci la vista dal gancio');
    ingrandisci.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.grande = !this.grande;
      this.riquadro.classList.toggle('grande', this.grande);
      suona('tocco');
    });
    const spegni = el('button', 'spegni', icona('chiudi'));
    spegni.type = 'button';
    spegni.setAttribute('aria-label', 'Spegni la vista dal gancio');
    spegni.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.accendiRiquadro(false);
      this.avvisa({ testo: 'Vista dal gancio spenta. La riaccendi dal pannello', tono: 'normale', dura: 4 });
    });
    this.riquadro = el('div', 'riquadro', el('i', 'croce'), this.altezza, ingrandisci, spegni);
    this.riquadro.hidden = this.nome.hidden = true;
    this.corpi = [this.nome, this.riquadro, this.gruppo];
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

  /** Prima della fisica: legge dita, tastiera e gamepad. */
  leggi(dt: number, s: Sessione): void {
    const { operazioni: o } = s;
    if (s.volo.distrutto) return o.muovi(0);
    const tiene = (t: 'gancio' | 'cala' | 'recupera') => this.dito[t] || this.pilota.tiene(t);
    o.muovi((tiene('cala') ? 1 : 0) - (tiene('recupera') ? 1 : 0));
    const premuto = tiene('gancio') || this.colpo;
    this.colpo = false;
    if (premuto && !this.premuto) {
      this.fatto = false;
      this.daQuanto = 0;
    }
    this.premuto = premuto;
    if (premuto && !this.fatto) this.agisci(dt, s);
    const quanto = premuto && !this.fatto ? Math.min(1, this.daQuanto / CONFIG.corda.tieniPerSganciare) : 0;
    this.gancio.style.setProperty('--tenuto', quanto.toFixed(2));
  }

  lascia(): void {
    Object.assign(this.dito, { gancio: false, cala: false, recupera: false });
    this.premuto = this.colpo = false;
  }

  private agisci(dt: number, s: Sessione): void {
    const { operazioni: o } = s;
    const c = o.corda;
    if (c.presa) return;
    if (c.carico) {
      // appoggiato a terra basta un tocco; per aria bisogna tenere premuto
      this.daQuanto += dt;
      if (c.altezza > 0.3 && this.daQuanto < CONFIG.corda.tieniPerSganciare) return;
      const nome = c.carico.nome;
      o.sgancia();
      this.avvisa({ testo: `${nome} sganciato`, tono: 'normale' });
      this.fatto = true;
      return;
    }
    this.fatto = true;
    if (c.riposto) {
      o.calaDaSolo();
      suona('tocco');
      this.avvisa({ testo: 'Il gancio scende. Con le frecce lo regoli', tono: 'normale' });
    } else if (c.vicino) {
      if (!o.aggancia()) this.avvisa({ testo: 'La corda non arriva: scendi un po’', tono: 'attenzione' });
    } else {
      suona('tocco');
      this.avvisa({ testo: o.fissoVicino ? 'Questo è fisso a terra: non si può sollevare' : `Niente a portata: porta il gancio entro ${numero(CONFIG.corda.portata, 1)} m da un oggetto`, tono: 'attenzione', dura: 3.5 });
    }
  }

  /** Dopo il disegno. */
  aggiorna(s: Sessione): void {
    const { operazioni: o } = s;
    const c = o.corda;
    const [stato, testo] = c.presa ? ['prende', 'Aggancio…'] : c.carico ? ['carico', 'Sgancia'] : c.riposto ? ['', 'Cala gancio'] : c.vicino ? ['pronto', 'Aggancia'] : ['', 'Aggancia'];
    if (this.gancio.dataset.stato !== stato) this.gancio.dataset.stato = stato;
    if (this.scritta.textContent !== testo) this.scritta.textContent = testo;

    const a = o.aPortata;
    const { camera } = this.gioco.motore;
    const p = a?.sopra.clone().project(camera);
    this.nome.hidden = !a || !p || Math.abs(p.z) > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1;
    if (a && p && !this.nome.hidden) {
      const troppo = a.chi.massa > a.massimo * CONFIG.corda.tolleranza;
      const [n, kg] = [this.nome.children[0]!, this.nome.children[1]!];
      const peso = troppo ? `${numero(a.chi.massa)} kg, troppo pesante` : `${numero(a.chi.massa)} kg`;
      if (n.textContent !== a.chi.nome) n.textContent = a.chi.nome;
      if (kg.textContent !== peso) kg.textContent = peso;
      this.nome.dataset.tono = troppo ? 'grave' : '';
      // sotto l'oggetto, così non copre né lui né il gancio
      this.nome.style.transform = `translate(${(((p.x + 1) / 2) * innerWidth).toFixed(1)}px, ${(((1 - p.y) / 2) * innerHeight + 26).toFixed(1)}px) translate(-50%, 0)`;
    }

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
