import type { IdAzione } from './azioni';
import type { Coppia } from './curve';

/** Schermata viva: decide cosa fa ogni tasto. */
export type Situazione = 'volo' | 'menu' | 'vetrina' | 'foto' | 'mappa' | 'niente';

/** Azione di un tasto; `x` e `y` = verso, per quelle che si spingono in una direzione. */
interface Voce {
  a: IdAzione;
  x?: number;
  y?: number;
}

const quattro = (a: IdAzione, su: string, giu: string, sinistra: string, destra: string): Record<string, Voce> => ({ [su]: { a, y: 1 }, [giu]: { a, y: -1 }, [sinistra]: { a, x: -1 }, [destra]: { a, x: 1 } });

const VOLO: Record<string, Voce> = {
  KeyW: { a: 'sali' }, KeyS: { a: 'scendi' }, KeyA: { a: 'ruotaSinistra' }, KeyD: { a: 'ruotaDestra' },
  ...quattro('inclina', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'),
  KeyH: { a: 'hovering' }, KeyN: { a: 'fini' }, KeyC: { a: 'telecamera' }, KeyP: { a: 'pausa' }, Escape: { a: 'pausa' }, KeyM: { a: 'mappa' }, KeyE: { a: 'ruota' },
  KeyG: { a: 'gancio' }, KeyF: { a: 'cala' }, KeyR: { a: 'recupera' }, KeyV: { a: 'riquadro' }, KeyO: { a: 'portellone' }, KeyL: { a: 'luci' }, KeyK: { a: 'faro' },
};
const MENU: Record<string, Voce> = {
  ArrowUp: { a: 'menuSu' }, ArrowDown: { a: 'menuGiu' }, ArrowLeft: { a: 'menuSinistra' }, ArrowRight: { a: 'menuDestra' },
  Enter: { a: 'conferma' }, NumpadEnter: { a: 'conferma' }, Space: { a: 'conferma' }, Escape: { a: 'indietro' }, KeyP: { a: 'chiudi' }, PageUp: { a: 'schedaPrima' }, PageDown: { a: 'schedaDopo' },
};
const FOTO: Record<string, Voce> = {
  ...quattro('fotoMuovi', 'KeyW', 'KeyS', 'KeyA', 'KeyD'),
  ...quattro('fotoGuarda', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'),
  KeyE: { a: 'fotoSale' }, KeyQ: { a: 'fotoScende' }, KeyZ: { a: 'fotoInclinaSinistra' }, KeyX: { a: 'fotoInclinaDestra' },
  Equal: { a: 'fotoAvvicina' }, Minus: { a: 'fotoAllontana' }, KeyI: { a: 'fotoNascondi' }, Enter: { a: 'fotoScatta' }, Space: { a: 'fotoScatta' }, Escape: { a: 'fotoEsci' },
};
const MAPPA: Record<string, Voce> = {
  ...quattro('mappaCursore', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'),
  Equal: { a: 'mappaAvvicina' }, Minus: { a: 'mappaAllontana' }, Enter: { a: 'mappaDestinazione' }, Space: { a: 'mappaDestinazione' }, KeyP: { a: 'mappaParti' }, KeyM: { a: 'mappaChiudi' }, Escape: { a: 'mappaChiudi' },
};
const PER: Record<Situazione, Record<string, Voce>> = { volo: VOLO, menu: MENU, vetrina: MENU, foto: FOTO, mappa: MAPPA, niente: {} };

/** Tasti premuti adesso, già tradotti in azioni. */
export class Tastiera {
  private readonly premuti = new Map<string, Voce>();

  /** Restituisce l'azione se il tasto è del gioco in questa schermata. */
  tasto(codice: string, giu: boolean, dove: Situazione): Voce | null {
    if (!giu) {
      const era = this.premuti.get(codice) ?? null;
      this.premuti.delete(codice);
      return era;
    }
    const v = PER[dove][codice];
    if (!v) return null;
    this.premuti.set(codice, v);
    return v;
  }

  tiene(a: IdAzione): boolean {
    for (const v of this.premuti.values()) if (v.a === a) return true;
    return false;
  }

  verso(a: IdAzione): Coppia {
    const c = { x: 0, y: 0 };
    for (const v of this.premuti.values()) if (v.a === a) (c.x += v.x ?? 0), (c.y += v.y ?? 0);
    return c;
  }

  azzera(): void {
    this.premuti.clear();
  }
}
