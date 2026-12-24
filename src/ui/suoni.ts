/** Piccoli suoni di conferma dell'interfaccia, generati al momento: nessun file da scaricare. */
let contesto: AudioContext | null = null;
let attivi: () => boolean = () => true;

const SUONI = {
  /** La selezione si sposta di una voce. */
  passo: [[720, 0, 0.022, 0.022]],
  tocco: [[900, 0, 0.035, 0.05]],
  acceso: [[620, 0, 0.06, 0.09], [930, 0.07, 0.09, 0.09]],
  spento: [[620, 0, 0.06, 0.08], [415, 0.07, 0.09, 0.08]],
  bene: [[660, 0, 0.12, 0.08], [880, 0.1, 0.12, 0.08], [1320, 0.2, 0.22, 0.07]],
  attenzione: [[520, 0, 0.12, 0.11], [520, 0.18, 0.12, 0.11]],
  grave: [[300, 0, 0.2, 0.14], [230, 0.22, 0.3, 0.14]],
} as const;
export type Suono = keyof typeof SUONI;

/** Colpi: frequenze proprie del pezzo (che non sono in armonia: per questo suona "ferro"), quanto durano, e il rumore dell'urto. */
const COLPI = {
  /** Il gancio prende l'anello e la sicura scatta. */
  aggancio: { modi: [1180, 1930, 2760, 4120], dura: 0.5, forza: 0.13, urto: 0.12, volte: [0, 0.11] },
  sgancio: { modi: [760, 1410, 2230], dura: 0.35, forza: 0.12, urto: 0.14, volte: [0] },
  metallo: { modi: [140, 235, 410, 690, 1170], dura: 0.9, forza: 0.2, urto: 0.3, volte: [0] },
  legno: { modi: [190, 310, 520], dura: 0.16, forza: 0.22, urto: 0.3, volte: [0] },
  sordo: { modi: [70, 115], dura: 0.22, forza: 0.35, urto: 0.3, volte: [0] },
  /** La corda che si tende di colpo. */
  tesa: { modi: [92, 184, 277], dura: 0.4, forza: 0.16, urto: 0.08, volte: [0] },
} as const;
export type Colpo = keyof typeof COLPI;

export function colpisci(nome: Colpo, quanto = 1): void {
  if (!attivi() || contesto?.state !== 'running') return;
  const c = contesto;
  const { modi, dura, forza, urto, volte } = COLPI[nome];
  for (const da of volte) {
    const ora = c.currentTime + da;
    modi.forEach((nota, i) => {
      const o = c.createOscillator();
      const v = c.createGain();
      o.frequency.value = nota * (0.985 + Math.random() * 0.03);
      v.gain.setValueAtTime((forza * quanto) / (1 + i * 0.6), ora);
      v.gain.exponentialRampToValueAtTime(0.0006, ora + dura / (1 + i * 0.45));
      o.connect(v).connect(c.destination);
      o.start(ora);
      o.stop(ora + dura + 0.05);
    });
    const n = Math.round(c.sampleRate * 0.06);
    const rumore = c.createBuffer(1, n, c.sampleRate);
    const d = rumore.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
    const s = c.createBufferSource();
    const f = c.createBiquadFilter();
    const v = c.createGain();
    s.buffer = rumore;
    f.type = 'bandpass';
    f.frequency.value = modi[Math.min(1, modi.length - 1)]! * 1.6;
    v.gain.value = urto * quanto;
    s.connect(f).connect(v).connect(c.destination);
    s.start(ora);
  }
}

let pronti = false;
export function sveglia(): void {
  if (!pronti || !attivi()) return;
  contesto ??= new AudioContext({ latencyHint: 'interactive' });
  if (contesto.state !== 'running' && !document.hidden) void contesto.resume().catch(() => {});
}

/** I suoni sono accesi ma Safari non li lascia partire: serve un tocco dello schermo. */
export const audioBloccato = (): boolean => pronti && attivi() && contesto?.state !== 'running';

/** Safari fa partire l'audio solo dopo un tocco vero: si ritenta a ogni dito che si alza. */
export function preparaSuoni(accesi: () => boolean): void {
  attivi = accesi;
  pronti = true;
  for (const tipo of ['pointerup', 'touchend', 'keydown']) addEventListener(tipo, sveglia, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void contesto?.suspend().catch(() => {});
    else sveglia();
  });
}

export function suona(nome: Suono): void {
  if (!attivi() || contesto?.state !== 'running') return;
  const ora = contesto.currentTime;
  for (const [nota, da, dura, forza] of SUONI[nome]) {
    const o = contesto.createOscillator();
    const v = contesto.createGain();
    o.type = 'triangle';
    o.frequency.value = nota;
    v.gain.setValueAtTime(0, ora + da);
    v.gain.linearRampToValueAtTime(forza, ora + da + 0.008);
    v.gain.exponentialRampToValueAtTime(0.0008, ora + da + dura);
    o.connect(v).connect(contesto.destination);
    o.start(ora + da);
    o.stop(ora + da + dura + 0.02);
  }
}

/** Motorino elettrico o idraulico che lavora: un ronzio che sale, tiene e si ferma. `nota` = 0 per spegnerlo. */
let motorino: { nota: OscillatorNode; ingranaggi: OscillatorNode; soffio: AudioBufferSourceNode; volume: GainNode } | null = null;
export function ronza(nota: number): void {
  if (!nota || !attivi() || contesto?.state !== 'running') {
    if (motorino && contesto) {
      const { nota: n, ingranaggi, soffio, volume } = motorino;
      const fine = contesto.currentTime + 0.25;
      volume.gain.setTargetAtTime(0, contesto.currentTime, 0.06);
      n.frequency.setTargetAtTime(40, contesto.currentTime, 0.1);
      for (const x of [n, ingranaggi, soffio]) x.stop(fine);
      motorino = null;
    }
    return;
  }
  const ora = contesto.currentTime;
  if (!motorino) {
    const volume = contesto.createGain();
    const filtro = contesto.createBiquadFilter();
    filtro.type = 'lowpass';
    filtro.frequency.value = 1100;
    volume.gain.value = 0;
    volume.gain.setTargetAtTime(0.07, ora, 0.12);
    const n = contesto.createOscillator();
    n.type = 'sawtooth';
    n.frequency.value = 45;
    const ingranaggi = contesto.createOscillator();
    ingranaggi.type = 'triangle';
    ingranaggi.frequency.value = 300;
    const piano = contesto.createGain();
    piano.gain.value = 0.35;
    // fruscio dell'olio in pressione
    const rumore = contesto.createBuffer(1, contesto.sampleRate, contesto.sampleRate);
    const d = rumore.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const soffio = contesto.createBufferSource();
    soffio.buffer = rumore;
    soffio.loop = true;
    const aria = contesto.createGain();
    aria.gain.value = 0.16;
    n.connect(filtro);
    ingranaggi.connect(piano).connect(filtro);
    soffio.connect(aria).connect(filtro);
    filtro.connect(volume).connect(contesto.destination);
    for (const x of [n, ingranaggi, soffio]) x.start();
    motorino = { nota: n, ingranaggi, soffio, volume };
  }
  motorino.nota.frequency.setTargetAtTime(nota, ora, 0.15);
  motorino.ingranaggi.frequency.setTargetAtTime(nota * 6.3, ora, 0.15);
}
