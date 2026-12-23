/** Piccoli suoni di conferma dell'interfaccia, generati al momento: nessun file da scaricare. */
let contesto: AudioContext | null = null;
let attivi: () => boolean = () => true;

const SUONI = {
  tocco: [[900, 0, 0.035, 0.05]],
  acceso: [[620, 0, 0.06, 0.09], [930, 0.07, 0.09, 0.09]],
  spento: [[620, 0, 0.06, 0.08], [415, 0.07, 0.09, 0.08]],
  bene: [[660, 0, 0.12, 0.08], [880, 0.1, 0.12, 0.08], [1320, 0.2, 0.22, 0.07]],
  attenzione: [[520, 0, 0.12, 0.11], [520, 0.18, 0.12, 0.11]],
  grave: [[300, 0, 0.2, 0.14], [230, 0.22, 0.3, 0.14]],
} as const;
export type Suono = keyof typeof SUONI;

/** Safari fa partire l'audio solo dopo un tocco vero: si ritenta a ogni dito che si alza. */
export function preparaSuoni(accesi: () => boolean): void {
  attivi = accesi;
  const sveglia = () => {
    if (!attivi()) return;
    contesto ??= new AudioContext({ latencyHint: 'interactive' });
    if (contesto.state !== 'running' && !document.hidden) void contesto.resume().catch(() => {});
  };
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
