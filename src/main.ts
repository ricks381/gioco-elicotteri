import './ui/stile.css';
import { CONFIG } from './config';
import { limita } from './physics/numeri';
import { ascoltaErrori, erroreGrave } from './core/errori';
import { Gioco } from './core/gioco';
import { creaMotore } from './core/motore';
import { ID_CARICHI } from './loads/dati';
import { LUOGHI, postoElicottero } from './world/luoghi';
import { leggiParametri } from './core/parametri';
import { trovaMissione } from './missioni/dati';
import { creaSim } from './core/sim';
import { Ingressi } from './input/ingressi';
import { mostraDiagnosi } from './ui/diagnosi';
import { controllaVersione, creaMenu } from './ui/menu';
import { avviaProva } from './ui/prova';
import { mostraProvaController } from './ui/provaController';
import { Regia } from './ui/regia';
import { preparaSuoni } from './audio/motore';
import { mostraSuoni } from './ui/suoni';
import { creaInterfacciaVolo } from './ui/volo';

ascoltaErrori();

// niente zoom della pagina, né con due dita né con il doppio tocco
for (const tipo of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu']) document.addEventListener(tipo, (e) => e.preventDefault(), { passive: false });

const parametri = leggiParametri(location.search);
const ingressi = new Ingressi();
// prima del gioco: anche se non parte, la schermata d'errore si usa col controller
const regia = parametri.hud ? new Regia(ingressi) : null;

async function avvia(): Promise<void> {
  const barra = document.querySelector<HTMLElement>('.avvio progress')! as HTMLProgressElement;
  const tela = document.querySelector<HTMLCanvasElement>('#gioco')!;
  const motore = await creaMotore(tela, { forzaWebGL: parametri.webgl, fuoriSchermo: parametri.fuorischermo });
  const gioco = new Gioco(motore, parametri);
  await gioco.carica((f) => (barra.value = f));
  const volo = regia ? creaInterfacciaVolo(gioco, ingressi) : null;
  if (volo) {
    preparaSuoni(() => gioco.impostazioni);
    creaMenu(gioco, volo, ingressi);
    regia!.collega(gioco, volo);
  }
  gioco.avvia();
  document.querySelector('.avvio')!.remove();
  window.__sim = creaSim(gioco, volo);
  controllaVersione();
  if (parametri.diagnosi) await mostraDiagnosi(gioco);
  if (parametri.controller && regia) mostraProvaController(ingressi);
  if (parametri.suoni && volo) mostraSuoni(gioco);
  const missione = trovaMissione(parametri.missione);
  if (parametri.prova) await avviaProva(gioco);
  else if (missione && volo) await volo.comincia(missione);
  // un indirizzo con posizione, altezza o telecamera porta direttamente in volo
  else if (parametri.pos || parametri.alt !== null || parametri.cam || parametri.carico || parametri.corda) {
    const id = parametri.heli ?? 'seahawk';
    const bordo = LUOGHI.lato / 2 - CONFIG.confini.avviso;
    const casa = postoElicottero(id);
    const [x, z] = parametri.pos ?? [casa.x, casa.z];
    // con un carico appeso serve almeno lo spazio per la corda
    const chi = ID_CARICHI.find((c) => c === parametri.carico);
    const corda = parametri.corda ?? (chi ? 15 : 0);
    const alt = parametri.alt ?? (corda ? corda + 10 : null);
    const dove = parametri.pos || alt !== null ? { x: limita(x, -bordo, bordo), z: limita(z, -bordo, bordo), altezza: alt ?? 0, prua: parametri.hdg } : undefined;
    await (volo ?? gioco).vola(id, dove);
    const { operazioni } = gioco.sessione!;
    if (chi) operazioni.appendiSubito(chi, corda);
    else if (corda) operazioni.calaSubito(corda);
    if (parametri.cam) gioco.inquadra(parametri.cam);
  }
}

avvia().catch((e: unknown) => {
  document.querySelector('.avvio')?.remove();
  erroreGrave('Il gioco non è partito', e);
});
