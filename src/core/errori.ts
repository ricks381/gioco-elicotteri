/** Raccoglie gli errori e, se il gioco non può continuare, mostra un messaggio leggibile invece dello schermo nero. */
const ultimi: string[] = [];

const testo = (e: unknown): string => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

export function registraErrore(e: unknown): void {
  const ora = new Date().toLocaleTimeString('it-IT');
  ultimi.push(`${ora} ${testo(e).slice(0, 300)}`);
  if (ultimi.length > 10) ultimi.shift();
}

/** Se uno scaricamento non riesce, dice quale file manca e cosa fare. */
export const scarica = <T>(cosa: string, file: Promise<T>): Promise<T> =>
  file.catch((e: unknown) => {
    throw new Error(`Non riesco a scaricare ${cosa}. Controlla la connessione a internet. (${testo(e)})`);
  });

export const ultimiErrori = (): readonly string[] => ultimi;

export function erroreGrave(titolo: string, e: unknown): void {
  registraErrore(e);
  document.querySelector('.guasto')?.remove();
  const v = __VERSIONE__;
  const pannello = document.createElement('section');
  pannello.className = 'guasto';
  pannello.setAttribute('role', 'alert');
  const h = document.createElement('h1');
  h.textContent = titolo;
  const p = document.createElement('p');
  p.textContent = 'Fai uno screenshot di questa pagina e mandamelo, poi tocca Riprova.';
  const pre = document.createElement('pre');
  pre.textContent = `${testo(e)}\n\nVersione ${v.numero} (${v.codice})\n${navigator.userAgent}`;
  const b = document.createElement('button');
  b.className = 'tasto primario';
  b.textContent = 'Riprova';
  b.onclick = () => location.reload();
  pannello.append(h, p, pre, b);
  document.body.append(pannello);
}

/** Copre lo schermo, che senza scheda video è nero, mentre il gioco si riprende da solo. Restituisce come toglierla. */
export function copri(titolo: string, spiega: string): () => void {
  const velo = document.createElement('section');
  velo.className = 'ripresa';
  velo.setAttribute('role', 'status');
  const h = document.createElement('h1');
  h.textContent = titolo;
  const p = document.createElement('p');
  p.textContent = spiega;
  velo.append(h, p);
  document.body.append(velo);
  return () => velo.remove();
}

export function ascoltaErrori(): void {
  addEventListener('error', (ev) => registraErrore(ev.error ?? ev.message));
  addEventListener('unhandledrejection', (ev) => registraErrore(ev.reason));
  const originale = console.error.bind(console);
  console.error = (...a: unknown[]) => {
    registraErrore(a.map(testo).join(' '));
    originale(...a);
  };
}
