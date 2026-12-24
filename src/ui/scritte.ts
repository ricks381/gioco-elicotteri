import { AZIONI, type IdAzione } from '../input/azioni';
import type { Ingressi } from '../input/ingressi';
import { gestiOvunque, type Gesto } from '../input/schemi';
import { glifo } from './glifi';

type Pezzi = (Node | string)[];

const icone = (g: Gesto): Pezzi => [...(g.con ? [glifo(g.con), ' e '] : []), glifo(g.pezzo, g.verso)];

/** Verbo adatto a come si fa un'azione con il controller. */
function istruzione(a: IdAzione, g: Gesto): Pezzi {
  if (g.inRuota) return ['tieni premuto ', glifo(g.pezzo), ` e scegli “${AZIONI[a].nome}”`];
  if (g.con) return ['tieni ', ...icone(g)];
  if (g.pezzo === 'LS' || g.pezzo === 'RS') return ['muovi ', ...icone(g)];
  return [g.tenuto || AZIONI[a].tipo === 'tieni' ? 'tieni premuto ' : 'premi ', ...icone(g)];
}

/**
 * Compone un suggerimento con i comandi del mezzo in uso.
 * Nel testo, `{azione|con le dita|col controller}` diventa la seconda parte con le dita e la terza col controller.
 * Nella terza `@` è l'icona dell'azione, `@altra` quella di un'altra azione; se manca del tutto la frase si scrive da sola ("premi Y").
 */
export function componi(testo: string, ingressi: Ingressi): Pezzi {
  const esce: Pezzi = [];
  for (const parte of testo.split(/(\{[^}]*\})/)) {
    if (!parte.startsWith('{')) {
      if (parte) esce.push(parte);
      continue;
    }
    const [azione, dita = '', controller] = parte.slice(1, -1).split('|') as [IdAzione, string?, string?];
    const come = (a: IdAzione) => gestiOvunque(ingressi.schema, a)[0];
    const g = come(azione);
    if (ingressi.fonte !== 'controller' || !g) {
      esce.push(dita);
      continue;
    }
    const pezzi: Pezzi =
      controller === undefined
        ? istruzione(azione, g)
        : controller.split(/(@\w*)/).flatMap((x): Pezzi => {
            if (!x.startsWith('@')) return x ? [x] : [];
            const altra = come((x.slice(1) || azione) as IdAzione);
            return altra ? icone(altra) : [];
          });
    // a inizio frase la maiuscola resta
    if (typeof pezzi[0] === 'string' && /^\p{Lu}/u.test(dita)) pezzi[0] = pezzi[0][0]!.toUpperCase() + pezzi[0].slice(1);
    esce.push(...pezzi);
  }
  return esce;
}

/** Scritta che si rifà da sola quando si passa dalle dita al controller. */
export class Scritta {
  private testo = '';

  constructor(readonly corpo: HTMLElement, private readonly ingressi: Ingressi) {
    let vista = false;
    const rifai = () => {
      // una schermata chiusa non torna più: la sua scritta si dimentica
      if (vista && !corpo.isConnected) return void ingressi.alCambio.delete(rifai);
      vista ||= corpo.isConnected;
      if (this.testo.includes('{')) this.disegna();
    };
    ingressi.alCambio.add(rifai);
  }

  get adesso(): string {
    return this.testo;
  }

  scrivi(testo: string): void {
    if (testo === this.testo) return;
    this.testo = testo;
    this.disegna();
  }

  private disegna(): void {
    this.corpo.replaceChildren(...componi(this.testo, this.ingressi));
  }
}
