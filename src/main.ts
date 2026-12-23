import './ui/stile.css';
import { ascoltaErrori, erroreGrave } from './core/errori';
import { Gioco } from './core/gioco';
import { creaMotore } from './core/motore';
import { leggiParametri } from './core/parametri';
import { creaSim } from './core/sim';
import { mostraDiagnosi } from './ui/diagnosi';
import { controllaVersione, creaMenu } from './ui/menu';
import { avviaProva } from './ui/prova';

ascoltaErrori();

// niente zoom della pagina, né con due dita né con il doppio tocco
for (const tipo of ['gesturestart', 'gesturechange', 'dblclick', 'contextmenu']) document.addEventListener(tipo, (e) => e.preventDefault(), { passive: false });

async function avvia(): Promise<void> {
  const parametri = leggiParametri(location.search);
  const barra = document.querySelector<HTMLElement>('.avvio progress')! as HTMLProgressElement;
  const tela = document.querySelector<HTMLCanvasElement>('#gioco')!;
  const motore = await creaMotore(tela, { forzaWebGL: parametri.webgl, fuoriSchermo: parametri.fuorischermo });
  const gioco = new Gioco(motore, parametri);
  await gioco.carica((f) => (barra.value = f));
  if (parametri.hud) creaMenu(gioco);
  gioco.avvia();
  document.querySelector('.avvio')!.remove();
  window.__sim = creaSim(gioco);
  controllaVersione();
  if (parametri.diagnosi) await mostraDiagnosi(gioco);
  if (parametri.prova) await avviaProva(gioco);
}

avvia().catch((e: unknown) => {
  document.querySelector('.avvio')?.remove();
  erroreGrave('Il gioco non è partito', e);
});
