import { C, type Canale, filaVuota, type Strato, type Volume } from '../audio/canali';
import { ecoTerreno, GiriTurbina } from '../audio/ascolto';
import { colpiAlSecondo } from '../audio/elicottero';
import { CONTINUI_DA_SENTIRE, LUOGHI_DA_SENTIRE, passaggio, type Valori } from '../audio/esempi';
import { ascoltatore, audioBloccato, prova, scelteCambiate, soloStrati, suona, sveglia } from '../audio/motore';
import type { Suono } from '../audio/ricette';
import { CONFIG } from '../config';
import type { Gioco } from '../core/gioco';
import { type Impostazioni, salvaImpostazioni } from '../core/impostazioni';
import { Turbina } from '../physics/turbina';
import { ELICOTTERI, type IdElicottero } from '../vehicles/dati';
import { distanza, el, numero, tasto, tastoChiudi } from './dom';
import { rigaCursore, rigaScelta } from './righe';

/** I suoni brevi, con il nome da scrivermi se uno non convince. */
const BREVI: readonly [string, readonly [Suono, string][]][] = [
  ['Avvisi', [['giriBassi', 'Giri bassi'], ['sovraccarico', 'Sovraccarico'], ['terreno', 'Terreno vicino'], ['carburante', 'Carburante'], ['vortice', 'Cade nella sua aria'], ['bene', 'Fatto bene'], ['stella', 'Una stella'], ['compiuta', 'Missione compiuta'], ['attenzione', 'Attenzione'], ['grave', 'Grave']]],
  ['Gancio, urti e ruote', [['aggancio', 'Aggancio'], ['sgancio', 'Sgancio'], ['tesa', 'Corda che si tende'], ['metallo', 'Urto di metallo'], ['legno', 'Urto di legno'], ['sordo', 'Urto sordo'], ['spruzzo', 'Tuffo in acqua'], ['ruote', 'Ruote a terra'], ['fineCorsa', 'Porta che si chiude'], ['schianto', 'Schianto']]],
];
const VERSI: readonly [Suono, string][] = [['gabbiano', 'Gabbiano'], ['campana', 'Campana'], ['tuono', 'Tuono'], ['sirena', 'Sirena di nave']];

const riempi = (v: Valori): Float32Array => {
  const f = filaVuota();
  for (const k in v) f[C[k as Canale]] = v[k as Canale]!;
  return f;
};

/** Elicottero fermo in volo a pochi metri: serve a sentire i volumi. */
export const FERMO: Valori = { giri: 1, turbina: 0.95, sforzo: 0.55, spinta: 1, pedali: 0.35, distanza: 26, eco: 7 };

let ultima: 'Elicottero' | 'Effetti e avvisi' | 'Luoghi' = 'Elicottero';

/** Pagina per ascoltare ogni suono da solo: strati dell'elicottero, effetti, avvisi e luoghi. */
export function mostraSuoni(gioco: Gioco): void {
  if (document.querySelector('.prova-suoni')) return;
  const stato = {
    id: 'seahawk' as IdElicottero,
    strato: 'tutti' as Strato | 'tutti',
    da: 'fuori' as 'fuori' | 'cabina' | 'aperta',
    giri: 1,
    sforzo: 0.55,
    lontano: 26,
    aria: 0,
    schiocco: 0,
    /** Suono continuo o luogo acceso in questo momento. */
    continuo: null as Valori | null,
  };
  // la stessa turbina del gioco: accensione e spegnimento si sentono come in volo
  const crea = () => {
    const t = new Turbina(1, 6);
    t.pronto();
    return t;
  };
  let motore = crea();
  const turbina = new GiriTurbina();
  turbina.subito(true);
  let sfila = -1;

  const colpi = el('b');
  const messaggio = el('p', 'nota centro');
  const onda = el('canvas');
  onda.width = 900;
  onda.height = 150;

  const attiva = (gruppo: HTMLElement, quale: HTMLElement | null) => {
    for (const b of gruppo.querySelectorAll('button')) if (b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', String(b === quale));
  };
  /** Pulsanti che restano accesi finché il suono dura: uno alla volta. */
  const accesi = (voci: Record<string, readonly [string, Valori]>): HTMLElement => {
    const griglia = el('div', 'griglia-suoni');
    for (const [nome, valori] of Object.values(voci)) {
      const b = tasto(nome, '', () => {
        const spegni = stato.continuo === valori;
        stato.continuo = spegni ? null : valori;
        attiva(corpo, spegni ? null : b);
      });
      b.setAttribute('aria-pressed', 'false');
      griglia.append(b);
    }
    return griglia;
  };
  const unaVolta = (voci: readonly [Suono, string][]) => el('div', 'griglia-suoni', ...voci.map(([s, nome]) => tasto(nome, '', () => suona(s))));

  const strato = () => {
    soloStrati(stato.strato === 'tutti' ? null : { [stato.strato]: 1 });
    apri('Elicottero');
  };
  const cursore = (nome: string, chiave: 'sforzo' | 'giri' | 'aria' | 'schiocco', max: number, testo: (v: number) => string) =>
    rigaCursore(nome, [0, max], 0.01, () => stato[chiave], (v) => {
      stato[chiave] = v;
      if (chiave === 'giri' && motore.stato !== 'acceso') motore = crea();
    }, testo);
  const cento = (v: number) => `${numero(v * 100)}%`;

  const schedaElicottero = () => {
    const due = ELICOTTERI[stato.id].volo.rotori.length > 1;
    return [
      el(
        'div',
        'colonne',
        el(
          'div',
          '',
          rigaScelta<IdElicottero>('Elicottero', [['seahawk', 'Seahawk'], ['ch47', 'Chinook']], () => stato.id, (v) => {
            stato.id = v;
            strato();
          }),
          rigaScelta<typeof stato.da>('Ascolta da', [['fuori', 'Fuori'], ['cabina', 'Cabina'], ['aperta', 'Porta aperta']], () => stato.da, (v) => (stato.da = v)),
          el('h2', '', 'Uno strato alla volta'),
          el('div', 'griglia-suoni', ...([['tutti', 'Tutti insieme'], ['pale', due ? 'Pale davanti' : 'Colpi delle pale'], ['coda', due ? 'Pale dietro' : 'Rotore di coda'], ['turbina', 'Turbina'], ['trasmissione', 'Ingranaggi'], ['vento', 'Vento']] as const).map(([s, nome]) => {
            const b = tasto(nome, '', () => {
              stato.strato = s;
              // il vento senza velocità non c'è: si mette da solo un valore che si sente
              if (s === 'vento' && stato.aria < 20) stato.aria = 55;
              strato();
            });
            b.setAttribute('aria-pressed', String(s === stato.strato));
            return b;
          })),
        ),
        el(
          'div',
          '',
          cursore('Giri', 'giri', 1.1, cento),
          cursore('Sforzo', 'sforzo', 1.2, cento),
          rigaCursore('Distanza', [0, 1], 0.01, () => Math.log(stato.lontano / 6) / Math.log(1500 / 6), (v) => (stato.lontano = 6 * (1500 / 6) ** v), () => (stato.lontano < 100 ? `${numero(stato.lontano)} m` : distanza(stato.lontano))),
          cursore('Velocità', 'aria', 80, (v) => `${numero(v * 3.6)} km/h`),
          cursore('Schiocco in virata', 'schiocco', 1, cento),
        ),
      ),
      el(
        'div',
        'riga azioni-suoni',
        tasto('Accendi i motori', '', () => {
          motore = new Turbina(1, 6);
          motore.durataAvvio = CONFIG.volo.avvioCompleto;
          turbina.subito(false);
          motore.accendi();
        }),
        tasto('Spegni i motori', '', () => motore.spegni()),
        tasto('Passaggio veloce', '', () => {
          if (motore.stato !== 'acceso') motore = crea();
          sfila = 0;
        }),
        el('p', 'nota', 'Colpi al secondo per rotore: ', colpi),
      ),
    ];
  };

  const schede = el('div', 'scelta schede');
  schede.dataset.schede = '';
  const corpo = el('div', 'corpo-scheda');
  function apri(quale: typeof ultima): void {
    ultima = quale;
    stato.continuo = null;
    for (const b of schede.children) b.setAttribute('aria-pressed', String(b.textContent === quale));
    corpo.replaceChildren(
      ...(quale === 'Elicottero'
        ? schedaElicottero()
        : quale === 'Luoghi'
          ? [el('h2', '', 'Il luogo attorno a te'), accesi(LUOGHI_DA_SENTIRE), el('h2', '', 'Ogni tanto si sente'), unaVolta(VERSI)]
          : [
              ...BREVI.flatMap(([titolo, voci]) => [el('h2', '', titolo), unaVolta(voci)]),
              el('h2', '', 'Che durano: tocca per accendere e spegnere'),
              accesi({ ...CONTINUI_DA_SENTIRE, radio: ['Fruscio della radio', { radio: 1 }] }),
            ]),
    );
  }
  schede.append(...(['Elicottero', 'Effetti e avvisi', 'Luoghi'] as const).map((n) => tasto(n, '', () => {
    apri(n);
    pagina.scrollTop = 0;
  })));

  let vivo = true;
  const pagina = el(
    'section',
    'pagina prova-suoni',
    el('header', '', el('h1', '', 'Suoni'), schede, tastoChiudi(() => {
      vivo = false;
      soloStrati(null);
      prova(null);
      pagina.remove();
    })),
    messaggio,
    onda,
    corpo,
  );
  apri(ultima);
  document.body.append(pagina);
  sveglia();

  let orecchio: AnalyserNode | null = null;
  let prima = performance.now();
  const campioni = new Float32Array(2048);
  const penna = onda.getContext('2d')!;
  const gira = (ora: number) => {
    if (!vivo) return;
    const dt = Math.min(0.1, Math.max(0, (ora - prima) / 1000));
    prima = ora;
    motore.passo(dt, motore.stato === 'acceso' ? stato.sforzo : 0.02, true);
    turbina.passo(dt, motore.stato, motore.durataAvvio, stato.sforzo);
    const giri = motore.stato === 'acceso' ? stato.giri : motore.giri;
    let v: Valori = stato.continuo ?? {};
    if (ultima === 'Elicottero') {
      const dentro = stato.da === 'fuori' ? 0 : 1;
      const d = dentro ? 4 : stato.lontano;
      const { volo } = ELICOTTERI[stato.id];
      v = {
        ...FERMO,
        tipo: stato.id === 'ch47' ? 1 : 0,
        giri,
        turbina: turbina.giri,
        starter: turbina.starter,
        sforzo: stato.sforzo,
        spinta: Math.min(1.5, stato.sforzo / 0.55) * giri,
        schiocco: stato.schiocco,
        aria: stato.aria,
        distanza: d,
        dietro: volo.rotori.length > 1 ? 0.6 * (volo.rotori[1]!.centro[2] - volo.rotori[0]!.centro[2]) : 0,
        dentro,
        aperto: stato.da === 'aperta' ? 1 : 0,
        eco: ecoTerreno(d, 12, 2),
      };
      if (sfila >= 0) {
        Object.assign(v, passaggio(sfila));
        sfila = sfila + dt > 20 ? -1 : sfila + dt;
      }
      colpi.textContent = numero(colpiAlSecondo(giri * CONFIG.suoni[stato.id].rotori[0].giri, CONFIG.suoni[stato.id].pale), 1);
    }
    prova(riempi(v));
    messaggio.replaceChildren(
      ...(!gioco.impostazioni.suoni
        ? ['I suoni sono spenti nelle Impostazioni.']
        : audioBloccato()
          ? ['Tocca lo schermo una volta per sentire i suoni.']
          : ['Se un suono non ti convince, scrivimi il suo nome e che cosa non va.']),
    );
    orecchio ??= ascoltatore();
    disegnaOnda(penna, orecchio, campioni);
    requestAnimationFrame(gira);
  };
  requestAnimationFrame(gira);
}

/** L'onda che sta uscendo dagli altoparlanti: i colpi delle pale si vedono uno per uno. */
function disegnaOnda(p: CanvasRenderingContext2D, da: AnalyserNode | null, campioni: Float32Array<ArrayBuffer>): void {
  const { width: w, height: h } = p.canvas;
  p.clearRect(0, 0, w, h);
  p.strokeStyle = '#ffb52e';
  p.lineWidth = 3;
  p.beginPath();
  if (da) da.getFloatTimeDomainData(campioni);
  for (let i = 0; i < campioni.length; i += 2) p.lineTo((i / campioni.length) * w, h / 2 - (da ? campioni[i]! : 0) * h * 0.55);
  p.stroke();
}

const NOMI_VOLUMI: Record<Volume, string> = { generale: 'Volume generale', elicottero: 'Elicottero', ambiente: 'Ambiente', avvisi: 'Avvisi e radio' };

/** Scheda "Suoni" delle impostazioni. Muovendo un volume si sente subito quello che cambia. */
export function schedaSuoni(gioco: Gioco, salva: () => void): HTMLElement[] {
  const i = gioco.impostazioni;
  let fine: ReturnType<typeof setTimeout> | undefined;
  const cambia = <K extends keyof Impostazioni>(chiave: K, v: Impostazioni[K]) => {
    i[chiave] = v;
    salva();
    scelteCambiate();
  };
  const assaggio = (quale: Volume) => {
    if (quale === 'avvisi') return suona('attenzione');
    prova(riempi(quale === 'ambiente' ? LUOGHI_DA_SENTIRE.riva[1] : FERMO));
    clearTimeout(fine);
    fine = setTimeout(() => prova(null), 2600);
  };
  const volume = (quale: Volume) =>
    rigaCursore(NOMI_VOLUMI[quale], [0, 1], 0.05, () => i.volumi[quale], (v, su) => {
      i.volumi[quale] = v;
      scelteCambiate();
      if (su) salvaImpostazioni(i);
      if (su || quale !== 'avvisi') assaggio(quale);
    }, (v) => (v ? `${numero(v * 100)}%` : 'Muto'));
  return [
    el(
      'div',
      'colonne',
      el('div', '', el('h2', '', 'Volumi'), volume('generale'), volume('elicottero'), volume('ambiente'), volume('avvisi')),
      el(
        'div',
        '',
        el('h2', '', 'Audio'),
        rigaScelta('Suoni', [[true, 'Accesi'], [false, 'Spenti']], () => i.suoni, (v) => cambia('suoni', v)),
        rigaScelta('iPad in silenzioso', [[true, 'Suona'], [false, 'Resta muto']], () => i.sempre, (v) => cambia('sempre', v), (v) => (v ? 'Il gioco suona lo stesso, ma ferma la musica delle altre app.' : 'Il gioco tace col silenzioso e la musica delle altre app continua.')),
        el('div', 'riga', el('p', 'nota', 'Ogni strato dell’elicottero, ogni effetto e ogni luogo, uno per uno.'), tasto('Ascolta i suoni', '', () => mostraSuoni(gioco))),
      ),
    ),
  ];
}
