import { describe, expect, it } from 'vitest';
import { AZIONI, esiste, ID_AZIONI, TOCCO, type IdAzione } from '../src/input/azioni';
import { ALTERNATIVE, assegna, CLASSICO, dove, FISSI, gesti, gestiOvunque, mappaValida, RUOTA, scambiate, SIMULATORE, TASTI, type Mappa } from '../src/input/schemi';

const vive = ID_AZIONI.filter(esiste);
const SCHEMI = { classico: CLASSICO, simulatore: SIMULATORE };

describe('ogni azione si può fare con ogni mezzo', () => {
  for (const [nome, schema] of Object.entries(SCHEMI)) {
    it(`schema ${nome}: ogni azione esistente ha un comando sul controller`, () => {
      const senza = vive.filter((a) => !gestiOvunque(schema, a).length && !(ALTERNATIVE[a] && gestiOvunque(schema, ALTERNATIVE[a]).length));
      expect(senza).toEqual([]);
    });
  }
  it('ogni azione esistente ha un comando con le dita', () => {
    expect(vive.filter((a) => !TOCCO[a])).toEqual([]);
  });
  it('le azioni future hanno già il tasto riservato, ma nessun comando con le dita finché non esistono', () => {
    const future = ID_AZIONI.filter((a) => !esiste(a));
    expect(future.length).toBeGreaterThan(0);
    expect(future.filter((a) => !gestiOvunque(CLASSICO, a).length)).toEqual([]);
    expect(future.filter((a) => TOCCO[a])).toEqual([]);
  });
  it('la ruota contiene solo azioni di volo che non hanno un tasto loro', () => {
    for (const a of RUOTA) {
      expect(AZIONI[a].contesto).toBe('volo');
      for (const s of Object.values(SCHEMI)) expect(dove(s.tasti, a), a).toBeNull();
    }
    expect(new Set(RUOTA).size).toBe(RUOTA.length);
  });
});

describe('gli schemi sono quelli chiesti', () => {
  const tasto = (m: Mappa, a: IdAzione) => {
    const d = dove(m, a);
    return d && `${d.tasto} ${d.posto}`;
  };
  it('Classico', () => {
    const atteso: Partial<Record<IdAzione, string>> = {
      sali: 'RT tiene', scendi: 'LT tiene', ruotaSinistra: 'LB tiene', ruotaDestra: 'RB tiene', gancio: 'A breve', riquadro: 'B breve', emergenza: 'B lungo',
      portellone: 'X breve', cambia: 'X lungo', hovering: 'Y breve', motore: 'Y lungo', recupera: 'Su tiene', cala: 'Giu tiene', luci: 'Sinistra breve', faro: 'Sinistra lungo',
      verricello: 'Destra breve', pieghe: 'Destra lungo', fini: 'L3 breve', telecamera: 'R3 breve', zoom: 'R3 lungo', mappa: 'View breve', ruota: 'View lungo', pausa: 'Menu breve',
    };
    for (const [a, t] of Object.entries(atteso)) expect(tasto(CLASSICO.tasti, a as IdAzione), a).toBe(t);
    expect(CLASSICO.levette).toEqual({ sinistra: 'inclina', destra: 'guarda' });
  });
  it('Simulatore: cambiano solo levette, grilletti e dorsali', () => {
    expect(SIMULATORE.levette).toEqual({ sinistra: 'saliRuota', destra: 'inclina' });
    expect(['recupera', 'cala', 'finiTenuti', 'sguardo'].map((a) => tasto(SIMULATORE.tasti, a as IdAzione))).toEqual(['RT tiene', 'LT tiene', 'RB tiene', 'LB tiene']);
    for (const t of ['A', 'B', 'X', 'Y', 'Sinistra', 'Destra', 'L3', 'View', 'Menu'] as const) expect(SIMULATORE.tasti[t]).toEqual(CLASSICO.tasti[t]);
  });
  it('un tasto non ha mai insieme una funzione "finché tieni" e una breve o lunga', () => {
    for (const s of [...Object.values(SCHEMI), ...Object.values(FISSI)]) for (const t of TASTI) expect(s.tasti[t].tiene && (s.tasti[t].breve || s.tasti[t].lungo), t).toBeFalsy();
  });
  it('nel Simulatore telecamera e zoom si fanno tenendo LB', () => {
    expect(gesti(SIMULATORE, 'guarda')).toContainEqual({ pezzo: 'RS', con: 'LB' });
    expect(gesti(SIMULATORE, 'zoom')).toContainEqual({ pezzo: 'RT', con: 'LB' });
  });
});

describe('cambiare i tasti', () => {
  it('su un tasto occupato le due azioni si scambiano e nessuna si perde', () => {
    const r = assegna(CLASSICO.tasti, 'gancio', 'Y');
    expect(r.esito).toBe('fatto');
    expect(r.scambiate).toEqual(['hovering']);
    expect(dove(r.mappa, 'gancio')).toEqual({ tasto: 'Y', posto: 'breve' });
    expect(dove(r.mappa, 'hovering')).toEqual({ tasto: 'A', posto: 'breve' });
    expect(dove(r.mappa, 'motore')).toEqual({ tasto: 'Y', posto: 'lungo' });
    expect(CLASSICO.tasti.A).toEqual({ breve: 'gancio' });
  });
  it('una funzione "finché tieni" si scambia con il tasto intero', () => {
    const r = assegna(CLASSICO.tasti, 'sali', 'X');
    expect(r.esito).toBe('fatto');
    expect(r.mappa.X).toEqual({ tiene: 'sali' });
    expect(r.mappa.RT).toEqual({ breve: 'portellone', lungo: 'cambia' });
    expect(new Set(r.scambiate)).toEqual(new Set(['portellone', 'cambia']));
  });
  it('Menu e B non restano mai senza funzione', () => {
    const r = assegna(CLASSICO.tasti, 'pausa', 'R3');
    expect(r.esito).toBe('fatto'); // R3 aveva una funzione breve: finisce su Menu
    expect(r.mappa.Menu).toEqual({ breve: 'telecamera' });
    // il lungo di L3 è libero: spostandoci l'unica funzione di Menu il tasto resterebbe vuoto
    const vuota = assegna({ ...CLASSICO.tasti, L3: {}, Menu: { breve: 'pausa' }, View: { lungo: 'ruota', breve: 'mappa' } }, 'pausa', 'L3');
    expect(vuota.esito).toBe('vietato');
    expect(vuota.perche).toContain('Menu');
  });
  it('qualunque spostamento lascia una mappa valida e reversibile', () => {
    for (const s of Object.values(SCHEMI)) {
      for (const a of vive) {
        if (!dove(s.tasti, a)) continue;
        for (const t of TASTI) {
          const r = assegna(s.tasti, a, t);
          expect(mappaValida(r.mappa, s.tasti), `${a} su ${t}`).toBe(true);
        }
      }
    }
  });
  it('una mappa salvata rovinata viene rifiutata', () => {
    for (const x of [null, 7, {}, { ...CLASSICO.tasti, A: {} }, { ...CLASSICO.tasti, A: { breve: 'hovering' } }, { ...CLASSICO.tasti, A: { tiene: 'gancio' } }, { ...CLASSICO.tasti, A: { breve: 'drago' } }]) expect(mappaValida(x, CLASSICO.tasti)).toBe(false);
  });
  it('scambiando le levette si scambiano anche i loro tasti', () => {
    const s = scambiate(CLASSICO);
    expect(s.levette).toEqual({ sinistra: 'guarda', destra: 'inclina' });
    expect(s.tasti.L3).toEqual(CLASSICO.tasti.R3);
    expect(gesti(s, 'zoom')).toEqual([{ pezzo: 'LS', con: 'L3' }]);
  });
});
