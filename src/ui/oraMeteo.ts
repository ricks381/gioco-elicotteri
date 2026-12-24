import { CONFIG } from '../config';
import type { Gioco } from '../core/gioco';
import { METEO, NOMI_METEO, type IdMeteo } from '../world/meteo';
import { el, tasto, tastoChiudi } from './dom';
import { rigaCursore, rigaScelta } from './righe';
import { suona } from '../audio/motore';

export interface SchermoTempo {
  chiudi(): void;
}

/** Momenti della giornata da scegliere con un tocco. */
const MOMENTI: readonly [string, number][] = [['Alba', 7.25], ['Mezzogiorno', 13.25], ['Tramonto', 18.75], ['Notte', 22.5]];

const SPIEGA: Record<IdMeteo, string> = {
  sereno: 'Sole e poche nuvole.',
  nuvoloso: 'Cielo coperto, ombre tenui.',
  pioggia: 'Piove: strade bagnate, gocce sui vetri, vento moderato.',
  vento: 'Vento a 54 km/h con raffiche: mare grosso, attento in hovering.',
  nebbia: 'Banchi di nebbia nelle valli: salendo se ne esce.',
  sabbia: 'Solo nel deserto: vento forte e pochi metri di vista. Fuori, aria velata.',
};
const SCORRE: Record<keyof typeof CONFIG.cielo.scorre, string> = {
  fermo: 'Resta sempre questa ora.',
  lento: 'Sei minuti di gioco ogni minuto vero.',
  veloce: 'Un’ora di gioco ogni minuto vero.',
};

export const testoOra = (h: number): string => {
  const minuti = Math.round(h * 60) % 1440;
  return `${Math.floor(minuti / 60)}:${String(minuti % 60).padStart(2, '0')}`;
};

/** Il cursore dell'ora, e i momenti della giornata da scegliere con un tocco. */
export function sceltaOra(gioco: Gioco): { ore: HTMLElement; momenti: HTMLElement } {
  const ore = rigaCursore('Ora', [0, 24], 0.25, () => gioco.oraGiorno, (v) => gioco.ora(v), testoOra);
  const cursore = ore.querySelector('input')!;
  const momenti = el('div', 'momenti', ...MOMENTI.map(([nome, ora]) => tasto(nome, '', () => {
    cursore.value = String(ora);
    cursore.dispatchEvent(new Event('input'));
    suona('tocco');
  })));
  return { ore, momenti };
}

export const sceltaMeteo = (gioco: Gioco): HTMLElement =>
  rigaScelta('Meteo', METEO.map((m) => [m, NOMI_METEO[m]] as [IdMeteo, string]), () => gioco.meteo.quale, (m) => gioco.cambiaMeteo(m), (m) => SPIEGA[m]);

/** Pannello in basso: sopra si vede il cielo che cambia mentre si sceglie. */
export function mostraOraMeteo(gioco: Gioco, allaChiusura: () => void = () => {}): SchermoTempo {
  const { ore, momenti } = sceltaOra(gioco);
  const chiudi = () => {
    if (!pagina.isConnected) return;
    pagina.remove();
    gioco.sceglieTempo = false;
    allaChiusura();
  };
  const pagina = el(
    'section',
    'pagina tempo',
    el('header', '', el('h1', '', 'Ora e meteo'), momenti, tastoChiudi(chiudi, 'Fatto')),
    ore,
    sceltaMeteo(gioco),
    rigaScelta('Il tempo scorre', [[CONFIG.cielo.scorre.fermo, 'Fermo'], [CONFIG.cielo.scorre.lento, 'Lento'], [CONFIG.cielo.scorre.veloce, 'Veloce']], () => gioco.scorre, (v) => (gioco.scorre = v), (v) => SCORRE[(Object.keys(SCORRE) as (keyof typeof SCORRE)[]).find((k) => CONFIG.cielo.scorre[k] === v)!]),
  );
  gioco.sceglieTempo = true;
  document.body.append(pagina);
  return { chiudi };
}
