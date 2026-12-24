import { describe, expect, it } from 'vitest';
import { ATTESA, Guidata, PASSI } from '../src/input/guidata';
import { piuVicina } from '../src/ui/navigazione';

const DT = 1 / 60;

/** Fa rispondere la procedura: per ogni voce si dice come si muovono assi e pulsanti. */
function impara(riposo: number[], quanti: number, risposta: (voce: string, assi: number[], pulsanti: number[]) => void): Guidata {
  const g = new Guidata();
  for (let giri = 0; !g.finita && giri < 60 * 60 * 5; ) {
    const fermi = Array.from({ length: quanti }, () => 0);
    while (!g.pronta && giri++ < 60 * 60 * 5) g.passo(DT, riposo, fermi);
    const assi = [...riposo];
    const pulsanti = [...fermi];
    risposta(PASSI[g.indice]!.voce, assi, pulsanti);
    const prima = g.indice;
    while (g.indice === prima && giri++ < 60 * 60 * 5) g.passo(DT, assi, pulsanti);
  }
  return g;
}

describe('procedura guidata per controller sconosciuti', () => {
  it('impara levette invertite, grilletti che a riposo stanno a −1 e croce su un asse solo', () => {
    const tasti = ['X', 'A', 'B', 'Y', 'LB', 'RB', 'View', 'Menu', 'L3', 'R3'];
    const croce: Record<string, number> = { Su: -1, Destra: -0.43, Giu: 0.14, Sinistra: 0.71 };
    //                   LSx LSy RSx  LT  RT RSy ... croce ferma a 3,29
    const riposo = [0, 0, 0, -1, -1, 0, 0, 0, 0, 3.29];
    const posto: Record<string, [number, number]> = { LSx: [0, 1], LSy: [1, -1], RSx: [2, 1], RSy: [5, -1], LT: [3, 1], RT: [4, 1] };
    const { mappa, finita } = impara(riposo, 10, (voce, assi, pulsanti) => {
      if (voce in croce) assi[9] = croce[voce]!;
      else if (voce in posto) assi[posto[voce]![0]] = posto[voce]![1];
      else pulsanti[tasti.indexOf(voce)] = 1;
    });
    expect(finita).toBe(true);
    expect(mappa.A).toEqual({ tasto: 1 });
    expect(mappa.R3).toEqual({ tasto: 9 });
    expect(mappa.LSy).toEqual({ asse: 1, riposo: 0, pieno: -1 });
    expect(mappa.LT).toEqual({ asse: 3, riposo: -1, pieno: 1 });
    expect(mappa.Su).toEqual({ asse: 9, valore: -1 });
    expect(mappa.Sinistra).toEqual({ asse: 9, valore: 0.71 });
  });

  it('un tasto che manca si salta da solo dopo dieci secondi, e uno tenuto premuto non risponde a due domande', () => {
    const g = new Guidata();
    for (let t = 0; t < 1; t += DT) g.passo(DT, [0, 0], [0, 0]);
    for (let t = 0; t < 3; t += DT) g.passo(DT, [0, 0], [1, 0]);
    expect(g.indice).toBe(1);
    expect(g.mappa).toEqual({ A: { tasto: 0 } });
    for (let t = 0; t < ATTESA + 0.5; t += DT) g.passo(DT, [0, 0], [0, 0]);
    expect(g.indice).toBe(2);
    expect(g.mappa.B).toBeUndefined();
  });
});

describe('selezione nei menu', () => {
  const r = (x: number, y: number, l = 100, h = 56) => ({ left: x, top: y, right: x + l, bottom: y + h });

  it('va alla voce accanto, non a quella in diagonale', () => {
    const griglia = [r(120, 0), r(0, 70), r(120, 70)];
    expect(piuVicina(r(0, 0), griglia, 'destra')).toBe(0);
    expect(piuVicina(r(0, 0), griglia, 'giu')).toBe(1);
  });

  it('se di là non c’è nulla resta dov’è', () => {
    expect(piuVicina(r(0, 0), [r(120, 0), r(0, 70)], 'su')).toBe(-1);
    expect(piuVicina(r(0, 0), [r(120, 0), r(0, 70)], 'sinistra')).toBe(-1);
  });

  it('chi sta sulla stessa riga non è "sotto", anche se è un po’ più basso', () => {
    expect(piuVicina(r(0, 0), [r(120, 10), r(300, 90)], 'giu')).toBe(1);
  });

  it('da una colonna corta si raggiunge l’altra', () => {
    expect(piuVicina(r(0, 400), [r(600, 100), r(600, 170)], 'destra')).toBe(1);
  });
});
