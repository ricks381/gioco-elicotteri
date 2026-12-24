import { eliminaFoto, leggiFoto, type Foto } from '../core/album';
import { registraErrore } from '../core/errori';
import { condividi, nomeCondividi } from './condivisione';
import { el, tasto, tastoChiudi } from './dom';
import { suona } from '../audio/motore';

/** Foto scattate col controller: si guardano, si condividono con un tocco, si eliminano. */
export async function mostraAlbum(): Promise<void> {
  if (document.querySelector('.album')) return;
  const indirizzi: string[] = [];
  const griglia = el('div', 'griglia-foto');
  const vuoto = el('p', 'nota', 'Ancora nessuna foto. Col controller: ruota delle azioni, Modalità foto, poi A per scattare.');
  const pagina = el('section', 'pagina album', el('header', '', el('h1', '', 'Le mie foto'), el('p', '', 'Restano su questo iPad, dentro il gioco.'), tastoChiudi(() => {
    indirizzi.forEach((i) => URL.revokeObjectURL(i));
    pagina.remove();
  })), griglia, vuoto);
  vuoto.hidden = true;
  document.body.append(pagina);

  const scheda = (f: Foto): HTMLElement => {
    const data = new Date(f.data);
    const im = el('img');
    im.src = URL.createObjectURL(f.immagine);
    indirizzi.push(im.src);
    const quando = data.toLocaleString('it-IT', { dateStyle: 'medium', timeStyle: 'short' });
    im.alt = `Foto del ${quando}`;
    let sicuro = false;
    const elimina = tasto('Elimina', '', () => {
      // una pressione sola non basta: la foto non si recupera
      if (!sicuro) {
        sicuro = true;
        elimina.textContent = 'Elimina davvero?';
        return void setTimeout(() => {
          sicuro = false;
          elimina.textContent = 'Elimina';
        }, 4000);
      }
      eliminaFoto(f.id).then(() => {
        suona('spento');
        s.remove();
        vuoto.hidden = griglia.childElementCount > 0;
      }, registraErrore);
    });
    const s = el('figure', '', im, el('figcaption', '', quando), el('div', '', tasto(nomeCondividi(), 'primario', () => void condividi(f.immagine, data)), elimina));
    return s;
  };
  try {
    const foto = await leggiFoto();
    griglia.replaceChildren(...foto.map(scheda));
    vuoto.hidden = foto.length > 0;
  } catch (e) {
    registraErrore(e);
    vuoto.textContent = 'Non riesco a leggere le foto salvate: la navigazione privata di Safari non le conserva.';
    vuoto.hidden = false;
  }
}
