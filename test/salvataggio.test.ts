import { Quaternion, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { PREDEFINITE } from '../src/core/impostazioni';
import { leggiSalvataggio, scriviSalvataggio, type Dati } from '../src/core/salvataggio';
import { leggiScelte } from '../src/input/scelte';
import { risultati, segna, unisci } from '../src/missioni/archivio';

const dati: Dati = {
  missioni: { 'primo-volo': { stelle: 3, tempo: 201.5 }, decollo: { stelle: 1, tempo: 40 } },
  impostazioni: { ...PREDEFINITE, modalita: 'realistica', posti: { gancio: { x: 0.8, y: 0.5 } } },
  controller: leggiScelte('{"schema":"simulatore","zonaMorta":0.1}'),
  oggetti: new Map([['cassa', { posizione: new Vector3(10, 4, -20), rotazione: new Quaternion() }]]),
};

describe('salvataggio in un file', () => {
  it('ciò che si esporta si rilegge uguale', () => {
    const data = new Date('2026-12-25T10:00:00Z');
    const s = leggiSalvataggio(scriviSalvataggio(dati, data));
    if (typeof s === 'string') throw new Error(s);
    expect(s.data).toEqual(data);
    expect(s.missioni).toEqual(dati.missioni);
    expect(s.impostazioni).toEqual(dati.impostazioni);
    expect(s.controller).toEqual(dati.controller);
    expect([...s.oggetti.keys()]).toEqual(['cassa']);
    expect(s.oggetti.get('cassa')!.posizione.x).toBe(10);
  });

  it('un file sbagliato, tagliato, modificato o troppo nuovo si rifiuta e dice perché', () => {
    const buono = scriviSalvataggio(dati);
    expect(leggiSalvataggio('ciao')).toContain('non è un salvataggio');
    for (const t of ['null', '3', '[]', '{}', '{"gioco":"altro"}', '{"dati":{}}']) expect(leggiSalvataggio(t)).toContain('non è un salvataggio');
    expect(leggiSalvataggio(buono.slice(0, buono.length / 2))).toContain('incompleto');
    expect(leggiSalvataggio(buono.replace('201.5', '1.5'))).toContain('modificato');
    expect(leggiSalvataggio(buono.replace('"formato": 1', '"formato": 9'))).toContain('più nuova');
    expect(leggiSalvataggio(buono.replace(/"data": "[^"]+"/, '"data": "ieri"'))).toContain('rovinato');
    expect(leggiSalvataggio(' '.repeat(500_000))).toContain('non è un salvataggio');
  });

  it('importando restano sempre le stelle e i tempi migliori', () => {
    segna('primo-volo', 2, 180);
    unisci({ 'primo-volo': { stelle: 3, tempo: 300 }, porto: { stelle: 1, tempo: 400 } });
    expect(risultati()).toEqual({ 'primo-volo': { stelle: 3, tempo: 180 }, porto: { stelle: 1, tempo: 400 } });
  });
});
