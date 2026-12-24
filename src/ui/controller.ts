import { CONFIG } from '../config';
import { AZIONI, esiste, ID_AZIONI, type IdAzione } from '../input/azioni';
import type { Ingressi } from '../input/ingressi';
import { LIMITI, SCELTE_INIZIALI, schemaScelto, type NomeSchema, type ScelteController } from '../input/scelte';
import { assegna, dove, type Mappa, type Tasto } from '../input/schemi';
import { avviso } from './avviso';
import { disegnoVivo } from './disegnoController';
import { el, numero, tasto, tastoChiudi } from './dom';
import { glifo, NOMI_PEZZI } from './glifi';
import { mostraProvaController } from './provaController';
import { rigaCursore, rigaScelta } from './righe';
import { suona } from '../audio/motore';

/** Dice se il gioco vede un controller. Safari lo mostra solo dopo la prima pressione. */
export function rigaCollegamento(ingressi: Ingressi): HTMLElement {
  const nome = ingressi.lettore.pad?.id.replace(/\s*\(.*\)\s*$/, '') || 'Controller';
  return el('p', 'nota collegamento', ...(ingressi.collegato ? [`${nome}: collegato e pronto.`] : ['Collegalo in Impostazioni di iPadOS, Bluetooth. Poi ', el('b', '', 'premi un tasto del controller'), ': Safari lo mostra solo da quel momento.']));
}

/** Copia dei tasti da cui parte lo schema personalizzato. */
function creaPersonale(s: ScelteController): void {
  if (s.schema === 'personale' && s.personale) return;
  s.personale = { base: s.schema === 'simulatore' ? 'simulatore' : 'classico', tasti: structuredClone(schemaScelto(s).tasti) as Mappa };
  s.schema = 'personale';
}

/** Scheda "Controller" delle impostazioni. `rifai` la ricostruisce da capo. */
export function schedaController(ingressi: Ingressi, rifai: () => void): HTMLElement[] {
  const s = ingressi.scelte;
  const percento = (v: number) => `${numero(v * 100)}%`;
  type Cursore = keyof typeof LIMITI;
  const cursore = (nome: string, chiave: Cursore, passo: number, testo: (v: number) => string) =>
    rigaCursore(nome, LIMITI[chiave], passo, () => s[chiave], (v, fine) => {
      s[chiave] = v;
      if (fine) ingressi.salva();
    }, testo);
  type Interruttore = 'invertiInclina' | 'invertiSali' | 'invertiGuardaSu' | 'invertiGuardaLati' | 'scambiaLevette';
  const interruttore = (nome: string, chiave: Interruttore, no: string, si: string) =>
    rigaScelta<boolean>(nome, [[false, no], [true, si]], () => s[chiave], (v) => {
      s[chiave] = v;
      ingressi.cambiate();
    });
  const schema = rigaScelta<NomeSchema>('Schema', [['classico', 'Classico'], ['simulatore', 'Simulatore'], ['personale', 'Personalizzato']], () => s.schema, (v) => {
    if (v === 'personale' && !s.personale) creaPersonale(s);
    s.schema = v;
    ingressi.cambiate();
  }, (v) => ({
    classico: 'Levetta sinistra inclina, grilletti salgono e scendono, levetta destra guarda.',
    simulatore: 'Come su un elicottero vero: a sinistra si sale e si ruota, a destra si inclina.',
    personale: `I tuoi tasti, partendo dallo schema ${s.personale?.base === 'simulatore' ? 'Simulatore' : 'Classico'}.`,
  })[v]);
  return [
    rigaCollegamento(ingressi),
    disegnoVivo(ingressi),
    el(
      'div',
      'colonne',
      el(
        'div',
        '',
        el('h2', '', 'Schema e tasti'),
        schema,
        el('div', 'riga', tasto('Cambia i tasti', '', () => mostraRiassegna(ingressi, rifai)), tasto('Prova del controller', '', () => mostraProvaController(ingressi))),
        el('h2', '', 'Sensibilità'),
        cursore('Volo', 'volo', 0.05, percento),
        cursore('Rotazione', 'rotazione', 0.05, percento),
        cursore('Telecamera', 'telecamera', 0.1, percento),
        cursore('Durata del “tieni premuto”', 'tieni', 0.1, (v) => `${percento(v)}: motori in ${numero(CONFIG.controller.tempi.motore! * v, 1)} s`),
      ),
      el(
        'div',
        '',
        el('h2', '', 'Levette e grilletti'),
        cursore('Zona morta delle levette', 'mortaLevette', 0.01, (v) => `${numero(v * 100)}%: alzala se l’elicottero si muove da solo`),
        cursore('Zona morta dei grilletti', 'mortaGrilletti', 0.01, percento),
        interruttore('Inclina avanti e indietro', 'invertiInclina', 'Normale', 'Invertito'),
        interruttore('Sali e scendi', 'invertiSali', 'Normale', 'Invertito'),
        interruttore('Telecamera su e giù', 'invertiGuardaSu', 'Normale', 'Invertita'),
        interruttore('Telecamera ai lati', 'invertiGuardaLati', 'Normale', 'Invertita'),
        interruttore('Levette', 'scambiaLevette', 'Normali', 'Scambiate'),
        el('div', 'riga', tasto('Ripristina', '', () => {
          Object.assign(s, structuredClone(SCELTE_INIZIALI));
          ingressi.cambiate();
          suona('tocco');
          rifai();
          avviso(['Il controller è tornato ai valori iniziali']);
        }), ...(ingressi.lettore.pad && !ingressi.lettore.pad.standard ? [tasto('Rifai la procedura guidata', '', () => ingressi.dimenticaGuida())] : [])),
      ),
    ),
  ];
}

/** Elenco delle azioni con un tasto proprio: se ne sceglie una e si preme il tasto nuovo. */
function mostraRiassegna(ingressi: Ingressi, chiusa: () => void): void {
  const s = ingressi.scelte;
  const elenco = el('div', 'azioni-tasti');
  const riempi = () => {
    const { tasti } = schemaScelto(s);
    // con le levette scambiate anche L3 e R3 si scambiano: qui si mostra il tasto vero
    const vero = (t: Tasto): Tasto => (s.scambiaLevette && (t === 'L3' || t === 'R3') ? (t === 'L3' ? 'R3' : 'L3') : t);
    elenco.replaceChildren(
      ...ID_AZIONI.filter((a) => esiste(a) && AZIONI[a].contesto === 'volo').flatMap((a) => {
        const d = dove(tasti, a);
        if (!d) return [];
        const b = tasto('', 'azione-tasto', () => cattura(a));
        b.append(el('span', '', AZIONI[a].nome, el('small', '', d.posto === 'lungo' ? 'tieni premuto' : d.posto === 'tiene' ? 'finché tieni' : '')), glifo(vero(d.tasto)));
        b.setAttribute('aria-label', AZIONI[a].nome);
        return [b];
      }),
    );
  };
  const pagina = el(
    'section',
    'pagina riassegna',
    el('header', '', el('h1', '', 'Cambia i tasti'), el('p', '', 'Scegli un’azione, poi premi il tasto che vuoi.'), tasto('Rimetti i tasti di partenza', '', () => {
      if (s.personale) s.schema = s.personale.base;
      s.personale = null;
      ingressi.cambiate();
      suona('tocco');
      riempi();
    }), tastoChiudi(() => {
      pagina.remove();
      chiusa();
    })),
    elenco,
    el('p', 'nota', 'Ciò che non è in elenco sta nella ruota delle azioni. Le levette si scambiano con la voce “Levette”.'),
  );
  riempi();
  document.body.append(pagina);

  function cattura(a: IdAzione): void {
    if (!ingressi.collegato) return void avviso([el('b', '', 'Premi un tasto del controller'), ' e riprova: adesso il gioco non lo vede']);
    let resta = 8;
    const conto = el('p', 'nota');
    const strato = el('section', 'cattura', el('div', '', el('h1', '', `Premi il nuovo tasto per “${AZIONI[a].nome}”`), conto, el('div', '', tasto('Annulla', '', () => chiudi()))));
    strato.dataset.ascolto = 'diretto';
    strato.setAttribute('role', 'dialog');
    const mostra = () => (conto.textContent = `Per lasciare tutto com’è, aspetta ${resta} s`);
    mostra();
    document.body.append(strato);
    ingressi.blocca();
    const orologio = setInterval(() => (--resta > 0 ? mostra() : chiudi()), 1000);
    function chiudi(): void {
      clearInterval(orologio);
      ingressi.intercetta = null;
      strato.remove();
    }
    ingressi.intercetta = (premuto) => {
      const t: Tasto = s.scambiaLevette && (premuto === 'L3' || premuto === 'R3') ? (premuto === 'L3' ? 'R3' : 'L3') : premuto;
      chiudi();
      const r = assegna(schemaScelto(s).tasti, a, t);
      if (r.esito === 'vietato') {
        suona('attenzione');
        avviso([r.perche ?? 'Non si può']);
      } else if (r.esito === 'fatto') {
        const applica = () => {
          creaPersonale(s);
          s.personale!.tasti = r.mappa;
          ingressi.cambiate();
          suona('acceso');
          riempi();
        };
        const altre = r.scambiate.filter(esiste);
        if (altre.length) proponi(a, premuto, altre, applica);
        else applica();
      }
      return true;
    };
  }

  /** Il tasto è già occupato: si chiede se scambiare. */
  function proponi(a: IdAzione, t: Tasto, altre: IdAzione[], applica: () => void): void {
    const nomi = altre.map((x) => `“${AZIONI[x].nome}”`).join(' e ');
    const strato = el(
      'section',
      'cattura',
      el(
        'div',
        '',
        el('h1', '', glifo(t), ` serve già per ${nomi}`),
        el('p', '', `Scambio? ${nomi} ${altre.length > 1 ? 'andranno' : 'andrà'} dove adesso c’è “${AZIONI[a].nome}”.`),
        el('div', '', tasto('Scambia', 'primario', () => {
          strato.remove();
          applica();
        }), tasto('Lascia com’è', '', () => strato.remove())),
      ),
    );
    (strato.querySelector('.tasto:not(.primario)') as HTMLElement).dataset.indietro = '';
    strato.setAttribute('role', 'dialog');
    strato.setAttribute('aria-label', `${NOMI_PEZZI[t]} è già usato`);
    document.body.append(strato);
  }
}
