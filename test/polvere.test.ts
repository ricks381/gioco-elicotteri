import { Vector2, Vector3 } from 'three/webgpu';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { CAMPO, GRIGLIA, IMPRONTA, Polvere, presenza } from '../src/fx/polvere';
import type { Superficie } from '../src/fx/superfici';
import { MondoFisico } from '../src/physics/mondo';
import { VentoRotore, ventaglio } from '../src/physics/ventoRotore';
import { Volo } from '../src/physics/volo';
import type { IdElicottero } from '../src/vehicles/dati';
import { terrenoDiProva } from './terrenoDiProva';

let mondo: MondoFisico;
beforeAll(async () => {
  mondo = await MondoFisico.crea(terrenoDiProva());
});
afterAll(() => mondo.libera());

function librato(id: IdElicottero, altezza: number): Volo {
  const v = new Volo(mondo, id, 5);
  v.riparti({ x: 0, z: 0, altezza });
  for (let i = 0; i < 480; i++) (v.passo(1 / 120), mondo.passo(), v.dopo(1 / 120));
  return v;
}

/** Vento del rotore finto, fermo sopra l'origine. */
function finto(forza = 26, lati = 0): VentoRotore {
  const s = new VentoRotore();
  Object.assign(s, { indotta: forza / 2, forza, tocca: 1, raggio: 9, suolo: 0, alto: 9, lati });
  return s;
}

describe('vento del rotore', () => {
  it('ad anello: cresce fino a un raggio, poi cala, e va sempre verso l’esterno', () => {
    expect(ventaglio(1)).toBeCloseTo(1);
    expect(ventaglio(0.3)).toBeLessThan(0.5);
    expect(ventaglio(3)).toBeLessThan(0.35);
    expect(ventaglio(9.5)).toBe(0);
    const s = finto();
    for (const [x, z] of [[9, 0], [-9, 0], [0, 14], [6, -6]] as const) {
      const v = s.raso(x, z);
      expect(v.x * x + v.y * z).toBeGreaterThan(0);
      expect(Math.abs(v.x * z - v.y * x)).toBeLessThan(1e-6);
    }
  });

  it('forza vera: 20-30 m/s vicino a terra, quasi niente sopra un diametro e mezzo', () => {
    for (const id of ['seahawk', 'ch47'] as const) {
      const basso = librato(id, 4);
      expect(basso.scia.forza, id).toBeGreaterThan(18);
      expect(basso.scia.forza, id).toBeLessThan(34);
      expect(basso.scia.soffia(basso.scia.da.x + 9, basso.scia.da.y)).toBeGreaterThan(15);
      basso.libera();
      const alto = librato(id, 40);
      expect(alto.scia.forza, id).toBe(0);
      alto.libera();
    }
  });

  it('il Chinook soffia più forte dai lati che da davanti e dietro', () => {
    const v = librato('ch47', 4);
    const m = new Vector2().addVectors(v.scia.da, v.scia.a).multiplyScalar(0.5);
    const lato = v.scia.soffia(m.x + 9.15, m.y);
    const avanti = v.scia.soffia(v.scia.da.x, v.scia.da.y - 9.15);
    expect(lato).toBeGreaterThan(avanti * 1.5);
    v.libera();
  });

  it('muovendosi la scia resta indietro', () => {
    const v = librato('seahawk', 8);
    v.letture.velocita.set(0, 0, -7);
    v.scia.aggiorna(v);
    expect(v.scia.da.y).toBeGreaterThan(v.adesso.posizione.z + 2);
    v.libera();
  });

  it('il bordo si arrotola: fuori sale, in alto torna verso l’elicottero', () => {
    const s = finto();
    const r = CONFIG.scia.rotolo;
    const a = new Vector3();
    expect(s.aria(new Vector3(9 * (r.dove + r.largo), 9 * r.alto, 0), a).y).toBeGreaterThan(2);
    expect(s.aria(new Vector3(9 * r.dove, 9 * (r.alto + r.largo), 0), a).x).toBeLessThan(-2);
    expect(s.aria(new Vector3(0, 6, 0), a).y).toBeLessThan(-10);
  });
});

function soffia(che: Superficie | ((x: number, z: number) => Superficie), secondi: number, scia = finto(), vento = new Vector3()): Polvere {
  const p = new Polvere({ che: (x, z) => (typeof che === 'string' ? che : che(x, z)), quota: () => 0 });
  for (let i = 0; i < secondi * 30; i++) p.passo(1 / 30, scia, vento, new Vector3(0.8, 0.5, 0).normalize(), new Vector3(0, 6, 0));
  return p;
}
const nuvole = (p: Polvere) => Array.from({ length: p.quante }, (_, i) => p.dati.subarray(i * CAMPO.quanti, (i + 1) * CAMPO.quanti));

describe('polvere', () => {
  it('sul deserto in pochi secondi avvolge l’elicottero; sull’asfalto quasi niente', () => {
    const sabbia = soffia('sabbia', 5);
    // visibilità = 3,9 / fittezza, tra 10 e 30 metri nell'anello: la griglia porta solo la foschia, il resto sono i grumi disegnati
    const tutto = 1 + CONFIG.polvere.grumi / CONFIG.polvere.foschia;
    let [somma, n] = [0, 0];
    for (let a = 0; a < 16; a++) for (const [r, y] of [[14, 3], [18, 4], [20, 3]] as const) (somma += sabbia.fittezza(Math.cos(a * 0.39) * r, y, Math.sin(a * 0.39) * r)), n++;
    expect(3.9 / ((somma / n) * tutto)).toBeGreaterThan(9);
    expect(3.9 / ((somma / n) * tutto)).toBeLessThan(32);
    expect(soffia('asfalto', 5).totale).toBeLessThan(sabbia.totale * 0.08);
    expect(soffia('erba', 5).totale).toBeLessThan(sabbia.totale * 0.08);
    expect(soffia('neve', 5).totale).toBeGreaterThan(sabbia.totale * 0.7);
  });

  it('cresce piano e svanisce piano, senza scatti', () => {
    expect(presenza(0, 8)).toBe(0);
    expect(presenza(8, 8)).toBe(0);
    expect(presenza(2, 8)).toBe(1);
    const p = soffia('sabbia', 5);
    const fermo = finto(0);
    fermo.indotta = 0;
    let prima = p.totale;
    for (let i = 0; i < 30 * 13; i++) {
      p.passo(1 / 30, fermo, new Vector3(), new Vector3(0, 1, 0), new Vector3(0, 6, 0));
      expect(Math.abs(p.totale - prima)).toBeLessThan(prima * 0.1 + 0.5);
      prima = p.totale;
    }
    expect(p.quante).toBe(0);
    expect(p.totale).toBe(0);
  });

  it('mai sotto terra, e col vento la nuvola va via', () => {
    const p = soffia('sabbia', 6, finto(), new Vector3(9, 0, 0));
    for (const n of nuvole(p)) expect(n[CAMPO.Y]!).toBeGreaterThan(n[CAMPO.R]! * 0.25);
    const media = nuvole(p).reduce((s, n) => s + n[CAMPO.X]!, 0) / p.quante;
    expect(media).toBeGreaterThan(8);
  });

  it('il lato verso il sole è chiaro, quello opposto è in ombra, e a terra c’è l’ombra', () => {
    const p = soffia('sabbia', 6);
    const { nx, ny, largo, alto } = GRIGLIA;
    const luce = (x: number, y: number) => p.sole[(Math.floor((0 - p.origine.z) / largo) * ny + Math.floor((y - p.origine.y) / alto)) * nx + Math.floor((x - p.origine.x) / largo)]!;
    expect(luce(30, 9)).toBeGreaterThan(luce(-20, 3) + 0.15);
    let minima = 1;
    for (let i = 0; i < p.impronta.length; i += 2) minima = Math.min(minima, p.impronta[i]!);
    expect(minima).toBeLessThan(0.75);
  });

  it('ogni terreno alza il suo: metà sabbia e metà neve danno due colori', () => {
    const p = soffia((x) => (x > 0 ? 'sabbia' : 'neve'), 3);
    const blu = nuvole(p).map((n) => n[CAMPO.TB]!);
    expect(Math.max(...blu)).toBeGreaterThan(0.8);
    expect(Math.min(...blu)).toBeLessThan(0.35);
  });

  it('i segni sul terreno restano fermi e si cancellano in un minuto', () => {
    const p = soffia('sabbia', 5);
    const { lato, passo } = IMPRONTA;
    const segno = (x: number, z: number) => p.impronta[(((Math.floor(z / passo) & (lato - 1)) * lato + (Math.floor(x / passo) & (lato - 1))) * 2) + 1]!;
    const prima = segno(11, 1);
    expect(prima).toBeGreaterThan(0.6);
    const via = finto(0);
    for (let i = 0; i < 30 * 20; i++) p.passo(1 / 30, via, new Vector3(), new Vector3(0, 1, 0), new Vector3());
    expect(segno(11, 1)).toBeCloseTo(prima - 20 / CONFIG.polvere.segni, 1);
  });

  it('un passo costa poco anche con tutta la polvere', () => {
    const p = soffia('sabbia', 8);
    const s = finto();
    // quattro misure, e vale la migliore: le altre possono contare anche il lavoro degli altri test
    const costi = [0, 1, 2, 3].map(() => {
      const t = performance.now();
      for (let i = 0; i < 15; i++) p.passo(1 / 30, s, new Vector3(), new Vector3(0.5, 0.6, 0.6).normalize(), new Vector3(0, 6, 0));
      return (performance.now() - t) / 15;
    });
    expect(Math.min(...costi)).toBeLessThan(6);
  });
});
