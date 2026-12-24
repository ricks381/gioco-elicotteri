import { CONFIG } from '../config';
import { registraErrore } from '../core/errori';
import { type Canale, filaVuota, NOMI_CANALI, type Strato, STRATI, type Volume } from './canali';
import type { Messaggio } from './processore';
import indirizzo from './processore?worker&url';
import type { Suono } from './ricette';

/** Scelte dell'utente che riguardano l'audio. */
export interface ScelteAudio {
  suoni: boolean;
  /** Suonare anche se l'iPad è in modalità silenziosa: in cambio si ferma la musica di altre app. */
  sempre: boolean;
  volumi: Readonly<Record<Volume, number>>;
}

let contesto: AudioContext | null = null;
let banco: AudioWorkletNode | null = null;
let scelte: () => ScelteAudio = () => ({ suoni: true, sempre: true, volumi: { generale: 1, elicottero: 1, ambiente: 1, avvisi: 1 } });
let pronti = false;
let fila = filaVuota();
/** Una pagina sta facendo sentire qualcosa: il gioco intanto non comanda i suoni. */
let inProva = false;
let strati: Partial<Record<Strato, number>> | null = null;
/** Per accorgersi che Safari dice "sto suonando" ma il tempo dell'audio è fermo: succede dopo certe telefonate. */
const battito = { suo: -1, nostro: 0 };

const manda = (m: Messaggio): void => banco?.port.postMessage(m);

/** Collega il banco a un contesto audio, vero o fuori dal tempo reale. */
export async function collega(c: BaseAudioContext): Promise<AudioWorkletNode> {
  await c.audioWorklet.addModule(indirizzo);
  const n = new AudioWorkletNode(c, 'banco', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
  n.connect(c.destination);
  return n;
}

function modalita(): void {
  // solo Safari ce l'ha: "playback" suona anche in modalità silenziosa, "ambient" la rispetta e non ferma la musica delle altre app
  const sessione = (navigator as { audioSession?: { type: string } }).audioSession;
  if (sessione) sessione.type = scelte().sempre ? 'playback' : 'ambient';
}

function crea(): void {
  modalita();
  const c = new AudioContext({ latencyHint: CONFIG.suoni.anticipo });
  contesto = c;
  battito.suo = -1;
  collega(c)
    .then((n) => {
      if (contesto !== c) return;
      banco = n;
      n.onprocessorerror = () => {
        registraErrore(new Error('Il calcolo dei suoni si è fermato'));
        rifai();
      };
      manda({ volumi: scelte().volumi });
      if (strati) manda({ strati });
      manda(fila);
    })
    .catch((e: unknown) => {
      // senza suoni si gioca lo stesso
      registraErrore(e);
    });
  // finita una telefonata lo stato cambia da solo: si riparte subito, senza aspettare un tocco
  c.addEventListener('statechange', () => contesto === c && c.state !== 'running' && c.state !== 'closed' && setTimeout(sveglia, 250));
}

let rifatti = 0;
/** Butta il contesto audio rotto e ne crea uno nuovo, ma non all'infinito. */
function rifai(): void {
  if (rifatti++ > 6) return;
  void contesto?.close().catch(() => {});
  contesto = banco = null;
  sveglia();
}

export function sveglia(): void {
  if (!pronti || !scelte().suoni) return;
  if (!contesto) crea();
  if (contesto!.state === 'running') return;
  Object.assign(battito, { suo: -1, nostro: performance.now() });
  if (!document.hidden) void contesto!.resume().catch(() => {});
}

/** I suoni sono accesi ma Safari non li lascia partire: serve un tocco dello schermo. */
export const audioBloccato = (): boolean => pronti && scelte().suoni && contesto?.state !== 'running';

/** Safari fa partire l'audio solo dopo un tocco vero: si ritenta a ogni dito che si alza, e quando si torna da un'altra app. */
export function preparaSuoni(leggi: () => ScelteAudio): void {
  scelte = leggi;
  pronti = true;
  for (const tipo of ['pointerup', 'touchend', 'keydown']) addEventListener(tipo, sveglia, { passive: true });
  for (const tipo of ['focus', 'pageshow']) addEventListener(tipo, () => contesto && sveglia());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void contesto?.suspend().catch(() => {});
    else if (contesto) sveglia();
  });
}

/** Volumi, modalità silenziosa o interruttore cambiati nelle impostazioni. */
export function scelteCambiate(): void {
  const s = scelte();
  manda({ volumi: s.volumi });
  if (contesto) modalita();
  if (s.suoni) sveglia();
  else void contesto?.suspend().catch(() => {});
}

/** Gli ultimi suoni brevi chiesti, anche se l'audio è spento: li leggono le prove. */
export const suonati: Suono[] = [];

/** Un suono breve. `quanto` = forza, `lato` = da -1 (sinistra) a 1 (destra). */
export function suona(nome: Suono, quanto = 1, lato = 0): void {
  if (suonati.push(nome) > 40) suonati.shift();
  if (quanto > 0.002 && scelte().suoni && contesto?.state === 'running') manda({ suona: nome, quanto, lato });
}

/** A ogni fotogramma: lo stato di tutto ciò che suona di continuo. */
export function racconta(nuova: Float32Array): void {
  if (!inProva) spedisci(nuova);
}

/** Fa sentire questi valori al posto del gioco, finché non si passa `null`. */
export function prova(nuova: Float32Array | null): void {
  inProva = !!nuova;
  if (nuova) spedisci(nuova);
}

function spedisci(nuova: Float32Array): void {
  const ora = performance.now();
  fila = nuova;
  if (!scelte().suoni || contesto?.state !== 'running') return;
  manda(nuova);
  if (ora - battito.nostro < 2500) return;
  if (banco && contesto.currentTime === battito.suo) rifai();
  battito.suo = contesto?.currentTime ?? -1;
  battito.nostro = ora;
}

/** Solo per la pagina di ascolto: quali strati dell'elicottero si sentono. `null` = tutti. */
export function soloStrati(quali: Partial<Record<Strato, number>> | null): void {
  strati = quali;
  manda({ strati: quali ?? Object.fromEntries(STRATI.map((s) => [s, 1])) });
}

/** Per disegnare onda e volume nella pagina di ascolto. */
export function ascoltatore(): AnalyserNode | null {
  if (!contesto || !banco) return null;
  const a = contesto.createAnalyser();
  banco.connect(a);
  return a;
}

export const statoAudio = () => ({ inProva, valori: Object.fromEntries(NOMI_CANALI.map((n, i) => [n, fila[i]!])) as Record<Canale, number>, suonati, stato: contesto?.state ?? 'spento', pronto: !!banco, campioni: contesto?.sampleRate ?? 0, ritardo: contesto?.outputLatency ?? contesto?.baseLatency ?? 0, tempo: contesto?.currentTime ?? 0, rifatti });
