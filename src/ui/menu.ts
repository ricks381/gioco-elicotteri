import type { Gioco, Vista } from '../core/gioco';
import type { Ingressi } from '../input/ingressi';
import { LEZIONI, MISSIONI } from '../missioni/dati';
import { ELICOTTERI, ID_ELICOTTERI } from '../vehicles/dati';
import { mostraAlbum } from './album';
import { mostraComandi } from './comandi';
import { mostraCrediti } from './crediti';
import { mostraDiagnosi } from './diagnosi';
import { el, numero, tasto, testoVersione } from './dom';
import { fatte, mostraElenco } from './elenco';
import { mostraImpostazioni } from './impostazioni';
import { avviaProva } from './prova';
import { mostraProvaController } from './provaController';
import { mostraSuoni } from './suoni';
import type { InterfacciaVolo } from './volo';
import { mostraVoloLibero } from './voloLibero';

/** Spazio occupato a sinistra dal menu (stile.css), in punti. */
const LARGHEZZA_MENU = 330;
/** In Volo libero l'elicottero sta più in basso del centro, di questa frazione dello schermo: sopra resta il cielo. */
const CIELO_LIBERO = 0.13;

const VISTE: [Vista, string][] = [['seahawk', 'Seahawk'], ['entrambi', 'Entrambi'], ['ch47', 'Chinook']];

/** Menu della vetrina: a sinistra che cosa fare, al centro l'elicottero scelto. */
export function creaMenu(gioco: Gioco, volo: InterfacciaVolo, ingressi: Ingressi): void {
  const targa = el('div', 'targa');
  const scelta = el('div', 'scelta');
  scelta.setAttribute('role', 'group');
  scelta.dataset.schede = '';
  scelta.setAttribute('aria-label', 'Elicottero da guardare');
  const tasti = VISTE.map(([vista, nome]) => {
    const b = tasto(nome, '', () => {
      gioco.guarda(vista);
      if (vista === 'entrambi' && gioco.partiVisibili) gioco.mostraParti(false);
    });
    scelta.append(b);
    return [vista, b] as const;
  });

  /** In Volo libero l'elicottero sale sopra il pannello, altrimenti si sposta a destra del menu. */
  const ricentra = () => {
    if (gioco.sessione) return;
    const libero = document.querySelector<HTMLElement>('.pagina.libero');
    // l'elicottero sta subito sopra il pannello, e il cielo su tutto il resto
    if (libero) gioco.motore.spostaCentro(0, libero.offsetHeight * 0.5 - innerHeight * CIELO_LIBERO);
    else gioco.motore.spostaCentro(LARGHEZZA_MENU / 2);
  };

  /** Voce del menu, con a destra quanto si è già fatto. */
  const voce = (testo: string, tocco: () => void, nota?: () => string) => {
    const b = tasto(testo, 'voce', tocco);
    const n = el('small');
    b.append(n);
    return Object.assign(b, { scrivi: () => (n.textContent = nota?.() ?? '') });
  };
  const libero = voce('Volo libero', () => mostraVoloLibero(gioco, volo, ricentra));
  libero.classList.add('primario');
  libero.dataset.primo = '';
  const voci = [
    libero,
    voce('Missioni', () => mostraElenco('missioni', volo), () => `${fatte.stelle()} di ${MISSIONI.length * 3} ★`),
    voce('Addestramento', () => mostraElenco('lezioni', volo), () => (fatte.lezioni() ? `${fatte.lezioni()} di ${LEZIONI.length} ✓` : 'inizia da qui')),
    voce('Impostazioni', () => mostraImpostazioni(gioco, volo, ingressi, () => {})),
    voce('Comandi', () => mostraComandi(ingressi)),
    voce('Altro', () => apri(true)),
  ];
  const principali = el('div', 'principali', ...voci);

  const indietro = (tocco: () => void) => {
    const b = voce('Indietro', tocco);
    b.dataset.indietro = '';
    return b;
  };
  const altre = el(
    'div',
    'altre',
    indietro(() => apri(false)),
    voce('Parti mobili', () => {
      // l'elenco riguarda un elicottero alla volta
      if (gioco.vista === 'entrambi') gioco.guarda('seahawk');
      gioco.mostraParti(true);
    }),
    voce('Le mie foto', () => void mostraAlbum()),
    voce('Ascolta i suoni', () => mostraSuoni(gioco)),
    voce('Prova del controller', () => mostraProvaController(ingressi)),
    voce('Diagnosi', () => void mostraDiagnosi(gioco)),
    voce('Prova 60 s', () => void avviaProva(gioco)),
    voce('Crediti', mostraCrediti),
  );
  altre.hidden = true;
  const parti = el('div', 'parti');
  parti.hidden = true;
  const apri = (si: boolean) => {
    altre.hidden = !si;
    principali.hidden = si;
  };

  function aggiorna(): void {
    ricentra();
    for (const v of voci) v.scrivi();
    for (const [vista, b] of tasti) b.setAttribute('aria-pressed', String(vista === gioco.vista));
    const id = ID_ELICOTTERI.find((x) => x === gioco.vista);
    targa.hidden = !id;
    if (id) {
      const { reale: r, sigla, nome, rotori } = ELICOTTERI[id];
      targa.replaceChildren(el('h1', '', `${sigla} ${nome}`), el('p', '', `Al gancio solleva ${numero(r.gancio)} kg. Pesa ${numero(r.pesoVuoto)} kg a vuoto, ha ${id === 'ch47' ? 'due rotori' : 'un rotore'} da ${numero(rotori[0]!.diametro, 1)} m.`));
    }
    const conParti = gioco.partiVisibili && !!id;
    if (!parti.hidden && !conParti) apri(true);
    parti.hidden = !conParti;
    if (!conParti) return;
    altre.hidden = principali.hidden = true;
    parti.replaceChildren(
      indietro(() => gioco.mostraParti(false)),
      el('p', '', 'Scegli una parte: la telecamera ci va e la mostra.'),
      el('div', 'elenco-parti', ...ELICOTTERI[id].parti.map((g) => {
        const b = tasto(g.nome, 'parte', () => gioco.provaParte(id, g));
        b.style.setProperty('--colore', `#${g.colore.toString(16).padStart(6, '0')}`);
        return b;
      })),
    );
  }

  const interfaccia = el('div', 'interfaccia', el('nav', 'menu', principali, altre, parti, el('p', 'versione', testoVersione())), el('div', 'barra', targa, scelta), el('p', 'invito-controller', 'Hai un controller? Premi un tasto del controller'));
  document.body.append(interfaccia);
  gioco.alCambio = aggiorna;
  // tornando da una missione si ritrova l'elenco, con le stelle appena prese
  volo.allUscita = (m) => {
    aggiorna();
    if (m) mostraElenco(m.lezione ? 'lezioni' : 'missioni', volo, m);
  };
  aggiorna();
}

/** Se online c'è una versione più nuova, propone di aggiornare. */
export function controllaVersione(): void {
  const controlla = async () => {
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}versione.json`, { cache: 'no-store' });
      if (!r.ok || document.querySelector('.nuova-versione')) return;
      const nuova = (await r.json()) as typeof __VERSIONE__;
      if (nuova.data > __VERSIONE__.data && nuova.codice !== __VERSIONE__.codice) {
        document.body.append(tasto('C’è una versione nuova: aggiorna', 'primario nuova-versione', () => location.replace(`${location.pathname}?v=${nuova.codice}`)));
      }
    } catch {
      // senza rete si continua con la versione già aperta
    }
  };
  void controlla();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void controlla();
  });
}
