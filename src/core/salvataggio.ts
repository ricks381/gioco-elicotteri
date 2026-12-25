import { leggiScelte, type ScelteController } from '../input/scelte';
import { leggiPosti, scriviPosti, type Posto } from '../loads/posti';
import { leggiArchivio, type Archivio } from '../missioni/archivio';
import { leggiImpostazioni, type Impostazioni } from './impostazioni';

/** Tutto ciò che il gioco ricorda, messo insieme. Senza grafica e senza Safari: legge e scrive solo testo. */
export interface Dati {
  missioni: Archivio;
  impostazioni: Impostazioni;
  controller: ScelteController;
  oggetti: Map<string, Posto>;
}

export interface Salvataggio extends Dati {
  data: Date;
}

const GIOCO = 'elicotteri';
/** Si alza solo se il formato cambia in modo che le versioni vecchie non lo capiscano. */
const FORMATO = 1;
/** Un salvataggio pesa qualche migliaio di lettere: un file più grande è un'altra cosa. */
export const PESO_MASSIMO = 400_000;

/** Somma di controllo: se il file è tagliato o cambiato non torna più. */
function somma(testo: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < testo.length; i++) h = Math.imul(h ^ testo.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}

export function scriviSalvataggio(d: Dati, data = new Date()): string {
  const dati = { missioni: d.missioni, impostazioni: d.impostazioni, controller: d.controller, oggetti: JSON.parse(scriviPosti(d.oggetti)) as unknown };
  return JSON.stringify({ gioco: GIOCO, formato: FORMATO, data: data.toISOString(), somma: somma(JSON.stringify(dati)), dati }, null, 1);
}

/** Legge un file. Se non va bene torna il perché, da mostrare così com'è: non si tocca nulla di ciò che c'è già. */
export function leggiSalvataggio(testo: string): Salvataggio | string {
  const estraneo = 'Questo file non è un salvataggio del gioco';
  if (testo.length > PESO_MASSIMO) return estraneo;
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(testo) as Record<string, unknown>;
  } catch {
    return testo.includes(`"${GIOCO}"`) ? 'Il file è incompleto: esportalo di nuovo' : estraneo;
  }
  if (typeof v !== 'object' || v === null || v.gioco !== GIOCO) return estraneo;
  if (typeof v.formato !== 'number' || v.formato > FORMATO) return 'Il file viene da una versione più nuova: ricarica la pagina e riprova';
  const { dati } = v;
  if (typeof dati !== 'object' || dati === null || v.somma !== somma(JSON.stringify(dati))) return 'Il file è rovinato o è stato modificato: non lo uso';
  const data = new Date(String(v.data));
  if (Number.isNaN(data.getTime())) return 'Il file è rovinato o è stato modificato: non lo uso';
  // ogni parte passa dagli stessi controlli di quando si legge dalla memoria dell'iPad
  const parte = (nome: string) => JSON.stringify((dati as Record<string, unknown>)[nome] ?? {});
  const oggetti = new Map([...leggiPosti(parte('oggetti'))].filter((o): o is [string, Posto] => o[1] !== null));
  return { data, missioni: leggiArchivio(parte('missioni')), impostazioni: leggiImpostazioni(parte('impostazioni')), controller: leggiScelte(parte('controller')), oggetti };
}
