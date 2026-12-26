import { CONFIG } from '../config';
import type { Sessione } from '../core/sessione';
import { limita } from '../physics/numeri';
import { distanza, el, numero } from './dom';

const GRADI = 180 / Math.PI;
/** Punti per grado sulla bussola e punti per metro sulla scala dell'altezza. */
const PER_GRADO = 4;
const CARDINALI: Record<number, string> = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SO', 270: 'O', 315: 'NO' };
/** Metri mostrati dalla scala dell'altezza. */
const SCALA = 40;

/** Scrive solo se il testo cambia: evita di rifare l'impaginazione a ogni fotogramma. */
function scrivi(e: HTMLElement, testo: string): void {
  if (e.textContent !== testo) e.textContent = testo;
}

/** Strumenti di volo: velocità a sinistra dell'elicottero, altezza a destra, bussola in alto, motore in basso. */
export class Strumenti {
  readonly corpo: HTMLElement;
  private readonly velocita = el('b');
  private readonly altezza = el('b');
  private readonly quota = el('span');
  private readonly verticale = el('span');
  private readonly nastro = el('div', 'nastro');
  private readonly prua = el('b', 'prua');
  private readonly ago = el('i', 'ago');
  private readonly suolo = el('i', 'suolo');
  private readonly potenza = this.barra('Potenza');
  private readonly giri = this.barra('Giri');
  private readonly carburante = this.barra('Carburante');
  private readonly vento = el('span');
  private readonly freccia = el('i', 'freccia');
  private readonly carico = this.barra('Carico');
  private readonly lunghezza = el('b');
  private readonly sotto = el('span');
  private readonly oscilla = el('span');
  private readonly corda = el('div', 'corda', el('div', '', this.lunghezza, el('span', '', 'm corda')), this.sotto, this.oscilla, this.carico.corpo);
  private readonly mirino = el('div', 'mirino', el('b'));
  /** Verso e distanza della destinazione scelta sulla mappa. */
  private readonly meta = el('div', 'meta');
  private readonly tacca = el('i', 'tacca-meta');
  /** Terra o acqua sotto le ruote. */
  private readonly daCosa = el('span', '', 'm dal suolo');
  private daScrivere = 0;

  constructor() {
    for (let g = -180; g < 540; g += 15) {
      const t = el('i', '', CARDINALI[(g + 360) % 360] ?? ((g + 360) % 30 === 0 ? String((g + 360) % 360) : ''));
      t.style.left = `${g * PER_GRADO}px`;
      this.nastro.append(t);
    }
    this.nastro.append(this.tacca);
    this.tacca.hidden = this.meta.hidden = true;
    const scala = el('div', 'scala', this.suolo, this.ago);
    for (let m = 0; m <= SCALA; m += 10) {
      const t = el('i', 'tacca');
      t.style.bottom = `${(m / SCALA) * 100}%`;
      scala.append(t);
    }
    this.corpo = el(
      'div',
      'strumenti',
      el('div', 'bussola', this.nastro, this.prua),
      this.meta,
      el('div', 'velocita', this.velocita, el('span', '', 'km/h')),
      el('div', 'altezza', scala, el('div', '', this.altezza, this.daCosa, this.verticale, this.quota)),
      el('div', 'motore', this.potenza.corpo, this.giri.corpo, this.carburante.corpo, el('div', 'vento', el('span', 'nome', 'Vento'), el('div', '', this.freccia, this.vento))),
      this.corda,
      this.mirino,
    );
    this.corpo.setAttribute('aria-hidden', 'true');
  }

  private barra(nome: string) {
    const testo = el('span', 'valore');
    const piena = el('i');
    return { corpo: el('div', 'barretta', el('span', 'nome', nome), testo, el('div', 'fondo', piena)), testo, piena };
  }

  private riempi(b: ReturnType<Strumenti['barra']>, quanto: number, testo: string, tono: '' | 'attento' | 'grave'): void {
    b.piena.style.transform = `scaleX(${limita(quanto, 0, 1).toFixed(3)})`;
    scrivi(b.testo, testo);
    if (b.corpo.dataset.tono !== tono) b.corpo.dataset.tono = tono;
  }

  aggiorna(dt: number, s: Sessione): void {
    const v = s.volo;
    const l = v.letture;
    const prua = (l.prua * GRADI + 720) % 360;
    this.nastro.style.transform = `translateX(${(-prua * PER_GRADO).toFixed(1)}px)`;
    // la scala mostra gli ultimi metri: il terreno sale verso l'ago, che si colora se si scende troppo in fretta
    const alto = Math.max(0, l.altezza);
    this.ago.style.bottom = `${(limita(alto / SCALA, 0, 1) * 100).toFixed(1)}%`;
    const { perfetto, duro } = CONFIG.volo.atterraggio;
    const scende = -l.verticale;
    const vicino = alto < SCALA * 0.6 && alto > 0.15;
    const tono = vicino && scende > duro ? 'grave' : vicino && scende > perfetto ? 'attento' : '';
    if (this.corpo.dataset.discesa !== tono) this.corpo.dataset.discesa = tono;

    const d = s.obiettivo ?? s.destinazione;
    // in missione nome e distanza stanno già nell'obiettivo
    const scritta = !!d && !s.incarico;
    const p = v.adesso.posizione;
    const verso = d ? (Math.atan2(d.x - p.x, p.z - d.z) * GRADI + 360) % 360 : 0;
    // la bussola va da -180 a 540: si usa la copia più vicina alla prua
    const lato = d ? ((verso - prua + 540) % 360) - 180 : 0;
    if (this.tacca.hidden === !!d) this.tacca.hidden = !d;
    if (this.meta.hidden === scritta) this.meta.hidden = !scritta;
    if (d) this.tacca.style.left = `${((prua + lato) * PER_GRADO).toFixed(1)}px`;

    // le cifre cambiano dodici volte al secondo: di più non si leggono
    this.daScrivere -= dt;
    if (this.daScrivere > 0) return;
    this.daScrivere = 1 / 12;
    scrivi(this.prua, `${String(Math.round(prua) % 360).padStart(3, '0')}°`);
    if (scritta) scrivi(this.meta, `${lato < -40 ? '◀ ' : ''}${d.nome} · ${distanza(Math.hypot(d.x - p.x, d.z - p.z))}${lato > 40 ? ' ▶' : ''}`);
    scrivi(this.velocita, numero(l.suolo * 3.6));
    scrivi(this.altezza, numero(alto, alto < 10 ? 1 : 0));
    const acqua = l.suAcqua;
    const daCosa = acqua ? 'm dall’acqua' : 'm dal suolo';
    scrivi(this.daCosa, daCosa);
    scrivi(this.quota, `quota ${numero(l.quota)} m`);
    const su = Math.abs(l.verticale) < 0.05 ? 0 : l.verticale;
    scrivi(this.verticale, `${su > 0 ? '▲' : su < 0 ? '▼' : '■'} ${numero(Math.abs(su), 1)} m/s`);
    this.riempi(this.potenza, l.potenza, `${numero(Math.max(0, l.potenza) * 100)}%`, l.potenza > 1.02 ? 'grave' : l.potenza > 0.92 ? 'attento' : '');
    const inVolo = !v.controllo.posato;
    this.riempi(this.giri, v.giri, `${numero(v.giri * 100)}%`, inVolo && v.giri < CONFIG.volo.giriBassi ? 'grave' : '');
    const pieno = v.carburante / v.carattere.carburante;
    this.riempi(this.carburante, pieno, v.consumaCarburante ? `${numero(v.carburante)} kg` : 'infinito', pieno < 0.08 ? 'grave' : pieno < 0.2 ? 'attento' : '');
    const w = l.vento;
    const forza = Math.hypot(w.x, w.z) * 3.6;
    scrivi(this.vento, forza < 1 ? 'calmo' : `${numero(forza)} km/h`);
    this.freccia.hidden = forza < 1;
    // la freccia indica dove va il vento rispetto al muso
    this.freccia.style.transform = `rotate(${((Math.atan2(w.x, -w.z) - l.prua) * GRADI).toFixed(0)}deg)`;
    const { corda } = s.operazioni;
    this.corda.hidden = corda.riposto;
    if (!corda.riposto) {
      const sotto = corda.altezza;
      scrivi(this.lunghezza, numero(corda.lunghezza, corda.lunghezza < 10 ? 1 : 0));
      scrivi(this.sotto, sotto < 0.05 ? `${corda.carico ? 'carico' : 'gancio'} ${acqua ? 'in acqua' : 'a terra'}` : `${corda.carico ? 'carico' : 'gancio'} a ${numero(sotto, sotto < 10 ? 1 : 0)} m`);
      scrivi(this.oscilla, `oscilla ${numero(corda.inclinazione)}°`);
      const kg = corda.carico?.massa ?? 0;
      this.carico.corpo.hidden = !corda.carico;
      scrivi(this.carico.corpo.firstElementChild as HTMLElement, `max ${numero(corda.capacita)} kg`);
      this.riempi(this.carico, kg / corda.capacita, `${numero(kg)} kg`, corda.troppo ? 'grave' : corda.sforzo > 0.9 ? 'attento' : '');
    }
    const gancio = s.telecamere.tipo === 'gancio';
    this.mirino.hidden = !gancio;
    if (gancio) scrivi(this.mirino.firstElementChild as HTMLElement, corda.riposto ? `${numero(alto, 1)} ${daCosa}` : `${corda.carico ? 'carico' : 'gancio'} a ${numero(corda.altezza, 1)} m`);
  }
}
