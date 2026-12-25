import { describe, expect, it } from 'vitest';
import type { Sessione } from '../src/core/sessione';
import { Allarmi, cercaAllarme } from '../src/ui/allarmi';

/** Un volo con solo ciò che gli allarmi leggono: 60 m sopra una pianura, tutto a posto. */
function volo(cambi: { posato?: boolean; altezza?: number; appoggio?: number; giri?: number; motore?: string; vy?: number; distrutto?: boolean; plana?: boolean } = {}) {
  const { posato = false, altezza = 60, appoggio = 0, giri = 1, motore = 'acceso', vy = 0, distrutto = false, plana = false } = cambi;
  const v = {
    controllo: { posato },
    letture: { altezza, appoggio, vortice: 0, quota: altezza, velocita: { x: 0, y: vy, z: 0 }, potenza: 0.6 },
    motore: { stato: motore },
    giri,
    distrutto,
    plana,
    adesso: { posizione: { x: 0, y: altezza, z: 0 } },
    consumaCarburante: false,
  };
  return { volo: v, operazioni: { corda: { troppo: false, tensione: 0, capacita: 4000 } }, rilievo: { altezza: () => 0 }, rifornisce: false } as unknown as Sessione;
}

/** Tiene la stessa situazione per tot secondi e dice che cosa resta scritto. */
function dopo(a: Allarmi, s: Sessione, secondi: number): string | undefined {
  for (let t = 0; t < secondi; t += 1 / 60) a.passo(1 / 60, s);
  return a.adesso?.testo;
}

describe('avvisi di pericolo', () => {
  it('in volo tranquillo e fermi a terra non dicono nulla', () => {
    expect(cercaAllarme(volo())).toBeNull();
    expect(cercaAllarme(volo({ posato: true, altezza: 0, appoggio: 1, giri: 0, motore: 'spento' }))).toBeNull();
  });

  it('a motori spenti in aria avvisa anche quando l’assistenza ha mollato i comandi', () => {
    expect(cercaAllarme(volo({ posato: true, motore: 'spegnimento', giri: 0.86 }))?.testo).toMatch(/Motori spenti/);
  });

  it('se plana da solo non chiede di abbassare la leva', () => {
    expect(cercaAllarme(volo({ motore: 'spegnimento', plana: true }))?.testo).toMatch(/plana da solo/);
  });

  it('i giri che calano per mezzo secondo al decollo non sono un pericolo, se durano sì', () => {
    const a = new Allarmi();
    expect(dopo(a, volo({ altezza: 2, giri: 0.92 }), 0.5)).toBeUndefined();
    expect(dopo(a, volo({ altezza: 4 }), 0.2)).toBeUndefined();
    expect(dopo(a, volo({ altezza: 5, giri: 0.92 }), 0.5)).toBeUndefined();
    expect(dopo(a, volo({ altezza: 5, giri: 0.92 }), 0.5)).toMatch(/Giri bassi/);
  });

  it('scendendo troppo in fretta avvisa prima del suolo, dopo l’incidente tace', () => {
    expect(cercaAllarme(volo({ altezza: 25, vy: -14 }))?.testo).toMatch(/Scendi troppo in fretta/);
    expect(cercaAllarme(volo({ altezza: 25, vy: -14, distrutto: true }))).toBeNull();
  });
});
