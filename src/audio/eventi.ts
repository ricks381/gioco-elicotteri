import type { Sessione } from '../core/sessione';
import type { EventoCarico } from '../loads/operazioni';
import type { Carico } from '../physics/carico';
import { limita } from '../physics/numeri';
import type { Evento } from '../physics/volo';
import type { Ascolto } from './ascolto';
import { suona } from './motore';

/** Ciò che succede in un attimo durante il volo, tradotto in suoni. */
export function suonaEvento(ascolto: Ascolto, s: Sessione, e: Evento | EventoCarico): void {
  const qui = s.volo.adesso.posizione;
  const punta = s.operazioni.attrezzo.punta;
  /** Ciò che fa il pilota si sente sempre, anche con la telecamera lontana. */
  const mio = (nome: Parameters<typeof suona>[0], quanto = 1) => {
    const { quanto: q, lato } = ascolto.da(punta);
    suona(nome, quanto * Math.max(0.6, q), lato);
  };
  switch (e.tipo) {
    case 'atterraggio':
      ascolto.colpo('ruote', limita(0.35 + e.velocita / 3, 0, 1.4), qui);
      if (e.voto === 'perfetto') suona('bene');
      else {
        ascolto.colpo('metallo', e.voto === 'duro' ? 0.5 : 1, qui);
        suona(e.voto === 'duro' ? 'attenzione' : 'grave');
      }
      break;
    case 'incidente':
      if (e.causa === 'acqua') ascolto.colpo('spruzzo', 1.4, qui);
      ascolto.colpo('schianto', e.causa === 'acqua' ? 0.7 : 1.3, qui);
      suona('grave');
      break;
    case 'senzaCarburante':
      suona('grave');
      break;
    case 'aggancio':
      mio('aggancio');
      break;
    case 'sgancio':
      mio('sgancio');
      break;
    case 'tesa':
      mio('tesa');
      break;
    case 'botta':
      // ciò che non è un oggetto è l'altro elicottero
      if ((e.chi as Partial<Carico>).dati) ascolto.urto(e.chi as Carico, e.velocita);
      else ascolto.colpo('metallo', limita(e.velocita / 5, 0.15, 1.3), e.chi.corpo.translation());
      break;
  }
}
