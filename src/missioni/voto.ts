import { CONFIG } from '../config';
import type { Misure } from './motore';
import type { Missione } from './tipi';

export type Stelle = 1 | 2 | 3;
export interface Voce {
  nome: 'Tempo' | 'Precisione' | 'Delicatezza';
  stelle: Stelle;
  /** Perché, in parole semplici. */
  perche: string;
}
export interface Voto {
  stelle: Stelle;
  voci: readonly [Voce, Voce, Voce];
  /** Cosa provare la prossima volta. */
  consiglio: string;
}

export const minuti = (s: number): string => `${Math.floor(Math.round(s) / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;
const virgola = (n: number, d = 1) => n.toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d });

function tempo(m: Missione, t: number): Voce {
  const [tre, due] = m.tempi;
  const stelle = t <= tre ? 3 : t <= due ? 2 : 1;
  const perche = stelle === 3 ? `${minuti(t)}, veloce` : `${minuti(t)}, per ${stelle === 2 ? 'tre stelle serve meno di' : 'due stelle serve meno di'} ${minuti(stelle === 2 ? tre : due)}`;
  return { nome: 'Tempo', stelle, perche };
}

function precisione({ errori }: Misure): Voce {
  const { bene, medio } = CONFIG.missioni.precisione;
  const grave = errori.length ? errori.reduce((s, e) => s + e.grave, 0) / errori.length : 0;
  const stelle = grave <= bene ? 3 : grave <= medio ? 2 : 1;
  const metri = errori.filter((e) => e.cosa !== 'cavo');
  const cavi = errori.filter((e) => e.cosa === 'cavo');
  const pezzi: string[] = [];
  if (metri.length) {
    const media = metri.reduce((s, e) => s + e.scarto, 0) / metri.length;
    pezzi.push(`${metri.length > 1 ? 'in media ' : ''}a ${virgola(media)} m dal centro del cerchio`);
  }
  if (cavi.length) pezzi.push(`il cavo ha oscillato fino a ${Math.round(Math.max(...cavi.map((e) => e.scarto)))}°`);
  return { nome: 'Precisione', stelle, perche: pezzi.join(', ') || 'niente da misurare' };
}

function delicatezza(m: Misure): Voce {
  const { perfetto, duro } = CONFIG.volo.atterraggio;
  const nome = 'Delicatezza';
  if (m.incidenti) return { nome, stelle: 1, perche: m.incidenti === 1 ? 'un incidente lungo la strada' : `${m.incidenti} incidenti lungo la strada` };
  const danni = Math.round(m.danni * 100);
  const suolo: Stelle = m.colpo <= perfetto ? 3 : m.colpo <= duro ? 2 : 1;
  const carico: Stelle = danni < 1 ? 3 : m.danni <= CONFIG.missioni.danniLievi ? 2 : 1;
  const stelle = Math.min(suolo, carico) as Stelle;
  const perche = stelle === 3 ? (m.colpo > 0 ? `contatto col suolo a ${virgola(m.colpo)} m/s, morbido` : 'nessun urto') : carico <= suolo ? `il carico ha preso un colpo: danni ${danni}%` : `hai toccato terra a ${virgola(m.colpo)} m/s: sotto ${virgola(perfetto)} è morbido`;
  return { nome, stelle, perche };
}

/** Da dove si guadagna di più la prossima volta. */
function consiglio(m: Missione, x: Misure, voci: readonly Voce[]): string {
  const peggio = [...voci].sort((a, b) => a.stelle - b.stelle)[0]!;
  if (peggio.stelle === 3) return 'Meglio di così non si può. Prova in modalità Realistica, se vuoi una sfida.';
  if (peggio.nome === 'Tempo') return 'Per fare prima tieni alta la velocità nei tratti lunghi e comincia a frenare solo quando la distanza scende sotto i 400 metri.';
  if (peggio.nome === 'Precisione') return m.naufraghi ? 'Il cavo oscilla quando ti sposti: fermati bene sopra la persona prima di tirarla su, e tieni acceso l’hovering.' : 'Negli ultimi metri accendi l’hovering e guarda dall’alto con la telecamera del gancio: vedi subito quanto manca al centro.';
  if (x.incidenti) return 'Se qualcosa va storto, lascia i comandi: in Assistita l’elicottero si ferma da solo. Poi riparti con calma.';
  return x.danni > 0 && x.colpo <= CONFIG.volo.atterraggio.perfetto ? 'Quando il carico è vicino a terra scendi a piccoli tocchi, e aspetta che smetta di dondolare.' : 'Negli ultimi dieci metri scendi a piccoli tocchi: la scala dell’altezza diventa gialla se vai troppo forte.';
}

export function vota(m: Missione, x: Misure): Voto {
  const voci = [tempo(m, x.tempo), precisione(x), delicatezza(x)] as const;
  const somma = voci.reduce((s, v) => s + v.stelle, 0);
  // tre stelle quasi piene; due se al massimo una cosa su tre è andata male; una se si è arrivati in fondo comunque
  const male = voci.filter((v) => v.stelle === 1).length;
  return { stelle: somma >= 8 ? 3 : male <= 1 ? 2 : 1, voci, consiglio: consiglio(m, x, voci) };
}
