import { leggiCapacita } from '../core/dispositivo';
import type { Gioco } from '../core/gioco';
import { eseguiProva } from '../core/provaAutomatica';
import { el, numero, tasto, testoVersione } from './dom';

/** Avvia la prova di 60 secondi e mostra i risultati da fotografare. */
export async function avviaProva(gioco: Gioco): Promise<void> {
  if (document.body.classList.contains('in-prova')) return;
  document.body.classList.add('in-prova');
  const stato = el('p', 'stato-prova', 'Prova in corso…');
  stato.setAttribute('role', 'status');
  document.body.append(stato);
  try {
    const risultati = await eseguiProva(gioco, (scena, s) => {
      stato.textContent = `Prova in corso, non toccare lo schermo · ${scena} · ancora ${Math.ceil(s)} s`;
    });
    const c = await leggiCapacita(gioco.motore);
    const intestazione = el('tr', '', ...['Scena', 'fps medi', 'fps minimi', 'Processore', 'Grafica', 'Triangoli', 'Disegni', 'Memoria'].map((t) => el('th', '', t)));
    const righe = risultati.map(({ scena, misure: m }) =>
      el(
        'tr',
        '',
        el('td', '', scena),
        ...(m
          ? [numero(m.fpsMedi), numero(m.fpsBassi), `${numero(m.msCpu, 1)} ms`, m.msGpu === null ? '—' : `${numero(m.msGpu, 1)} ms`, numero(m.triangoli), numero(m.disegni), `${numero(m.memoria / 1048576)} MB`]
          : ['serve WebGPU', '—', '—', '—', '—', '—', '—']
        ).map((t) => el('td', '', t)),
      ),
    );
    const pagina = el(
      'section',
      'pagina risultati',
      el('header', '', el('h1', '', 'Risultati della prova'), el('p', '', 'Fai uno screenshot di questa pagina e mandamelo.'), tasto('Chiudi', 'primario', () => pagina.remove())),
      el('table', '', el('thead', '', intestazione), el('tbody', '', ...righe)),
      el('p', 'nota', '“fps minimi” è la media dell’1% di fotogrammi più lenti: dice quanto si sentono gli scatti.'),
      el('footer', '', `${c.dispositivo} · ${c.sistema} · ${c.grafica} · ${c.scheda} · ${c.schermata}`),
      el('footer', '', testoVersione()),
    );
    document.body.append(pagina);
  } finally {
    stato.remove();
    document.body.classList.remove('in-prova');
  }
}
