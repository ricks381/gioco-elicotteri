import { suona } from '../audio/motore';
import type { Sessione } from '../core/sessione';
import type { Ingressi } from '../input/ingressi';
import { ELICOTTERI, type IdElicottero } from '../vehicles/dati';
import { LEZIONI, MISSIONI } from '../missioni/dati';
import type { Incarico } from '../missioni/incarico';
import type { Missione } from '../missioni/tipi';
import { minuti, type Voto } from '../missioni/voto';
import { limita } from '../physics/numeri';
import { distanza, el, numero, tasto } from './dom';
import { rigaScelta } from './righe';
import { Scritta } from './scritte';

/** "Lezione 2 di 5" o "Missione 1". */
export function numeroDi(m: Missione): string {
  return m.lezione ? `Lezione ${LEZIONI.indexOf(m) + 1} di ${LEZIONI.length}` : `Missione ${MISSIONI.indexOf(m) + 1}`;
}
/** Ciò che viene dopo: la lezione o la missione seguente. Finite le lezioni, la prima missione. */
export function dopo(m: Missione): Missione | null {
  const lista = m.lezione ? [...LEZIONI, MISSIONI[0]!] : MISSIONI;
  return lista[lista.indexOf(m) + 1] ?? null;
}

/** Una fila di stelle, piene quelle guadagnate. */
export function stelle(piene: number, su = 3): HTMLElement {
  const fila = el('span', 'stelle');
  fila.setAttribute('role', 'img');
  fila.setAttribute('aria-label', `${piene} ${piene === 1 ? 'stella' : 'stelle'} su ${su}`);
  for (let i = 0; i < su; i++) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', i < piene ? 'stella piena' : 'stella');
    s.innerHTML = '<path d="M12 2.2l2.95 6.35 6.95.82-5.13 4.76 1.36 6.87L12 17.6 5.87 21l1.36-6.87L2.1 9.37l6.95-.82z"/>';
    fila.append(s);
  }
  return fila;
}

/** Un consiglio nuovo deve durare almeno tanto prima di prendere il posto dell'altro: niente scritte che tremano. */
const FERMO = 0.35;
/** Quanto resta la spunta verde di un passo riuscito. */
const FATTO = 1.2;

/** L'obiettivo durante il volo: che cosa fare, da che parte, quanto manca e come. */
export class Compito {
  readonly corpo: HTMLElement;
  private readonly freccia = el('i', 'verso');
  private readonly frase = el('b');
  private readonly lontano = el('span', 'lontano');
  private readonly aiuto: Scritta;
  private readonly piena = el('i');
  private readonly avanza = el('div', 'avanza', this.piena);
  private daScrivere = 0;
  private resta = 0;
  private nuovo = { testo: '', da: 0 };

  constructor(ingressi: Ingressi) {
    this.aiuto = new Scritta(el('p'), ingressi);
    this.corpo = el('div', 'compito', el('div', 'capo-compito', this.freccia, this.frase, this.lontano), this.aiuto.corpo, this.avanza);
    this.corpo.setAttribute('role', 'status');
    this.corpo.hidden = true;
  }

  /** Il passo appena riuscito resta un attimo, con la spunta. */
  fatto(frase: string): void {
    this.resta = FATTO;
    this.corpo.classList.add('fatto');
    this.frase.textContent = `✓ ${frase}`;
    this.freccia.hidden = this.lontano.hidden = this.avanza.hidden = this.aiuto.corpo.hidden = true;
  }

  /** Da capo: ciò che si leggeva non vale più. */
  azzera(): void {
    this.resta = this.daScrivere = 0;
    this.nuovo = { testo: '', da: 0 };
    this.aiuto.scrivi('');
  }

  aggiorna(dt: number, s: Sessione, i: Incarico | null): void {
    this.corpo.hidden = !i || s.telecamere.tipo === 'foto';
    if (!i) return;
    if ((this.resta -= dt) > 0) return;
    const { obiettivo: o, partita } = i;
    if (partita.finita) return void (this.corpo.hidden = true);
    const p = s.operazioni.corda.carico?.corpo.translation() ?? s.volo.adesso.posizione;
    const metri = o.dove ? Math.hypot(o.dove.x - p.x, o.dove.z - p.z) : 0;
    const dentro = !o.dove || metri <= o.raggio;
    if (o.dove && !dentro) {
      const q = s.volo.adesso.posizione;
      const giro = ((Math.atan2(o.dove.x - q.x, q.z - o.dove.z) - s.volo.letture.prua) * 180) / Math.PI;
      this.freccia.style.transform = `rotate(${giro.toFixed(0)}deg)`;
    }
    if (o.quanto !== null) this.piena.style.transform = `scaleX(${limita(o.quanto, 0, 1).toFixed(3)})`;
    this.seguiAiuto(dt, o.aiuto);
    this.daScrivere -= dt;
    if (this.daScrivere > 0) return;
    this.daScrivere = 0.1;
    this.corpo.classList.remove('fatto');
    this.aiuto.corpo.hidden = !this.aiuto.adesso;
    this.avanza.hidden = o.quanto === null;
    this.freccia.hidden = !o.dove;
    this.freccia.classList.toggle('dentro', dentro);
    const frase = o.conto ? `${o.frase} (${o.conto})` : o.frase;
    if (this.frase.textContent !== frase) this.frase.textContent = frase;
    const quanto = !o.dove || dentro ? '' : metri < 100 ? `${numero(metri)} m` : distanza(metri);
    this.lontano.hidden = !quanto;
    if (this.lontano.textContent !== quanto) this.lontano.textContent = quanto;
  }

  private seguiAiuto(dt: number, testo: string): void {
    if (testo === this.aiuto.adesso) return void (this.nuovo.testo = testo);
    if (testo !== this.nuovo.testo) this.nuovo = { testo, da: 0 };
    this.nuovo.da += dt;
    if (this.nuovo.da >= FERMO || !this.aiuto.adesso) this.aiuto.scrivi(testo);
  }
}

/** Due righe prima di cominciare: basta un tocco dovunque, o A. Dove si può, si sceglie anche con che cosa volare. */
export function cartaIntro(i: Incarico, via: () => void, cambiato: () => void): HTMLElement {
  const m = i.missione;
  let partito = false;
  const parti = () => {
    if (partito) return;
    partito = true;
    suona('tocco');
    via();
  };
  const b = tasto('Comincia', 'primario', parti);
  b.dataset.primo = '';
  const quale = m.scelta
    ? rigaScelta<IdElicottero>('Elicottero', [['seahawk', ELICOTTERI.seahawk.nome], ['ch47', ELICOTTERI.ch47.nome]], () => i.elicottero, (v) => {
        i.scegli(v);
        cambiato();
      })
    : '';
  if (quale) quale.addEventListener('click', (e) => e.stopPropagation());
  const carta = el('section', 'carta presenta', el('div', '', el('p', 'occhiello', numeroDi(m)), el('h1', '', m.titolo), ...m.intro.map((t) => el('p', '', t)), quale, b));
  carta.addEventListener('click', parti);
  return carta;
}

export interface AzioniEsito {
  avanti: (m: Missione) => void;
  riprova: () => void;
  esci: () => void;
}

/** Fine: com'è andata, perché, e che cosa provare la prossima volta. */
export function cartaEsito(m: Missione, voto: Voto, primato: { stelle: boolean; tempo: boolean }, tempo: number, fai: AzioniEsito): HTMLElement {
  const prossima = dopo(m);
  const bottoni = el('div', 'bottoni');
  if (prossima) {
    const b = tasto(prossima.lezione || !m.lezione ? `Avanti: ${prossima.titolo}` : `Prima missione: ${prossima.titolo}`, 'primario', () => fai.avanti(prossima));
    b.dataset.primo = '';
    bottoni.append(b);
  }
  const ancora = tasto(m.lezione ? 'Ripeti' : 'Riprova', prossima ? '' : 'primario', fai.riprova);
  if (!prossima) ancora.dataset.primo = '';
  const via = tasto('Torna al menu', '', fai.esci);
  via.dataset.indietro = '';
  bottoni.append(ancora, via);

  if (m.lezione) {
    const n = LEZIONI.indexOf(m) + 1;
    const punti = el('div', 'punti', ...LEZIONI.map((_, i) => el('i', i < n ? 'pieno' : '')));
    punti.setAttribute('aria-hidden', 'true');
    return el('section', 'carta esito lezione', el('div', '', el('p', 'occhiello', numeroDi(m)), el('h1', '', `${m.titolo}: fatto`), punti, el('p', '', prossima?.lezione ? `Ora tocca a “${prossima.titolo}”: ${prossima.sunto.toLowerCase()}.` : 'Sai fare tutto ciò che serve. Le missioni ti aspettano.'), bottoni));
  }
  const nuovo = [primato.stelle && 'stelle', primato.tempo && 'tempo'].filter(Boolean).join(' e ');
  return el(
    'section',
    'carta esito',
    el(
      'div',
      '',
      el('p', 'occhiello', `${numeroDi(m)}: ${m.titolo}`),
      el('h1', '', voto.voci.every((v) => v.stelle === 3) ? 'Perfetto' : ['', 'Missione compiuta', 'Ben fatto', 'Ottimo volo'][voto.stelle]!),
      stelle(voto.stelle),
      el('div', 'voci', ...voto.voci.map((v) => el('div', '', el('b', '', v.nome), stelle(v.stelle), el('span', '', v.perche)))),
      ...(m.radio ? [el('p', 'citazione', el('b', '', m.radio.chi), m.radio.fine)] : []),
      el('p', 'consiglio', voto.consiglio),
      ...(nuovo ? [el('p', 'primato', `Nuovo record: ${nuovo} (${minuti(tempo)})`)] : []),
      bottoni,
    ),
  );
}

/** Le stelle si accendono una alla volta, ognuna con la sua nota. */
export function accendiStelle(carta: HTMLElement): void {
  carta.querySelectorAll('.carta > div > .stelle .piena').forEach((_, i) => setTimeout(() => carta.isConnected && suona('stella'), 450 + i * 380));
}
