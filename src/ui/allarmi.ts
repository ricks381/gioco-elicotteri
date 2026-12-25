import { suona } from '../audio/motore';
import type { Suono } from '../audio/ricette';
import { CONFIG } from '../config';
import type { Sessione } from '../core/sessione';
import { terrenoVicino } from '../physics/terreno';
import { numero } from './dom';

export interface Allarme {
  testo: string;
  tono: 'grave' | 'bene' | 'attenzione';
  /** Ognuno ha il suo suono, che torna ogni tanti secondi finché dura. */
  suono?: Suono;
  ogni?: number;
  /** Secondi che deve durare prima di dirlo: sotto, è solo un attimo. */
  aspetta?: number;
}

/** Il pericolo più grave in questo momento, o null. L'ordine è quello d'importanza. */
export function cercaAllarme(s: Sessione): Allarme | null {
  const v = s.volo;
  const l = v.letture;
  const { corda } = s.operazioni;
  // non basta `posato`: a motori spenti l'assistenza molla i comandi anche per aria, e proprio lì serve l'avviso
  const inVolo = l.appoggio < 0.1 && l.altezza > 1;
  if (v.distrutto) return null;
  if (l.vortice > 0.25) return { testo: 'Cadi nella tua stessa aria: {inclina|spingi avanti la leva destra|spingi avanti @}', tono: 'grave', suono: 'vortice', ogni: 1.6 };
  if (inVolo && v.plana) return { testo: 'Motori spenti: plana da solo, scegli dove posarti', tono: 'grave', suono: 'giriBassi', ogni: 2.4 };
  if (inVolo && v.motore.stato !== 'acceso') return { testo: 'Motori spenti: {scendi|abbassa la leva sinistra|tieni @} e plana', tono: 'grave', suono: 'giriBassi', ogni: 1.8 };
  if (inVolo && v.giri < CONFIG.volo.giriBassi) return { testo: 'Giri bassi: chiedi meno potenza', tono: 'grave', suono: 'giriBassi', ogni: 1.3, aspetta: CONFIG.volo.giriBassiPer };
  const p = v.adesso.posizione;
  const pericolo = inVolo && terrenoVicino({ x: p.x, z: p.z, quota: l.quota, altezza: l.altezza, vx: l.velocita.x, vy: l.velocita.y, vz: l.velocita.z }, (x, z) => s.rilievo.altezza(x, z));
  if (pericolo) return { testo: pericolo === 'giu' ? 'Scendi troppo in fretta: {sali|leva sinistra in su|tieni @}' : 'Terreno davanti: {sali|leva sinistra in su|tieni @}', tono: 'grave', suono: 'terreno', ogni: 1.4 };
  if (corda.troppo && corda.tensione > corda.capacita * 3) return { testo: `Troppo pesante: il gancio regge ${numero(corda.capacita)} kg`, tono: 'grave', suono: 'sovraccarico', ogni: 2.6 };
  if (v.consumaCarburante && v.carburante <= 0 && !inVolo && !s.sulPiazzale) return { testo: 'Serbatoio vuoto: {riparti|scegli Riparti dalla base dal pannello}', tono: 'attenzione' };
  if (v.consumaCarburante && v.carburante < v.carattere.carburante * 0.08) return { testo: 'Carburante quasi finito: torna alla base', tono: 'grave', suono: 'carburante', ogni: 20 };
  if (s.rifornisce) return { testo: 'Rifornimento in corso', tono: 'bene' };
  return null;
}

/** Tiene il pericolo in corso e ne ripete il suono, ogni volta un po' più piano: si fa notare senza stancare. */
export class Allarmi {
  adesso: Allarme | null = null;
  private prossimo = 0;
  private volte = 0;
  private resta = 0;
  private sforzo = 0;
  private durato = 0;

  /** Dice se il testo da mostrare è cambiato. */
  passo(dt: number, s: Sessione): boolean {
    let nuovo = cercaAllarme(s);
    this.durato = nuovo?.aspetta ? this.durato + dt : 0;
    if (nuovo?.aspetta && this.durato < nuovo.aspetta && nuovo.testo !== this.adesso?.testo) nuovo = null;
    this.resta -= dt;
    this.prossimo -= dt;
    // un pericolo che va e viene non deve far lampeggiare la scritta
    if (!nuovo && this.adesso?.suono && this.resta > 0) return false;
    const cambiato = nuovo?.testo !== this.adesso?.testo;
    if (nuovo?.suono !== this.adesso?.suono) [this.volte, this.prossimo] = [0, Math.min(this.prossimo, 0.4)];
    this.adesso = nuovo;
    if (nuovo?.suono) {
      this.resta = 1.2;
      if (this.prossimo <= 0) {
        suona(nuovo.suono, Math.max(0.5, 1 - this.volte * 0.12));
        this.volte++;
        this.prossimo = nuovo.ogni!;
      }
    }
    return cambiato;
  }

  /** Motore oltre il massimo o carico troppo pesante: vero una volta ogni quattro secondi, finché dura. */
  sforza(dt: number, s: Sessione): boolean {
    const { corda } = s.operazioni;
    const troppo = !s.volo.distrutto && (s.volo.letture.potenza > 1.02 || (corda.troppo && corda.tensione > corda.capacita * 3));
    if (!troppo) {
      this.sforzo = 0;
      return false;
    }
    const prima = this.sforzo;
    this.sforzo += dt;
    // il primo mezzo secondo può essere solo un colpo di vento
    if (Math.floor((prima - 0.5) / 4) === Math.floor((this.sforzo - 0.5) / 4)) return false;
    // se il pericolo ha già la sua voce non serve la seconda
    if (!this.adesso?.suono) suona('sovraccarico', 0.8);
    return true;
  }

  azzera(): void {
    this.adesso = null;
    this.prossimo = this.volte = this.resta = this.sforzo = this.durato = 0;
  }
}
