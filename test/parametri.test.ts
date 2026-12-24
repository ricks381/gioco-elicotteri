import { describe, expect, it } from 'vitest';
import { leggiParametri } from '../src/core/parametri';
import { riconosci } from '../src/core/dispositivo';

describe("parametri nell'indirizzo", () => {
  it('legge l\'esempio di PROMPT.md', () => {
    const p = leggiParametri('?heli=ch47&pos=3500,3200&alt=6&hdg=90&ora=17.5&meteo=sereno&cam=esterna&carico=auto&corda=15&hud=0&seed=1');
    expect(p).toMatchObject({ heli: 'ch47', pos: [3500, 3200], alt: 6, hdg: 90, ora: 17.5, meteo: 'sereno', cam: 'esterna', carico: 'auto', corda: 15, hud: false, seed: 1 });
  });
  it('senza parametri usa i valori predefiniti', () => {
    expect(leggiParametri('')).toMatchObject({ heli: null, hdg: 0, ora: 17.5, hud: true, seed: 1, diagnosi: false, prova: false, webgl: false });
  });
  it('ignora i valori non validi invece di rompersi', () => {
    const p = leggiParametri('?heli=drago&pos=a,b&alt=ciao&ora=99&hdg=&corda=-4');
    expect(p).toMatchObject({ heli: null, pos: null, alt: null, ora: 17.5, hdg: 0, corda: null });
  });
  it('riconosce diagnosi, prova e webgl', () => {
    expect(leggiParametri('?diagnosi=1&prova=1&webgl=1')).toMatchObject({ diagnosi: true, prova: true, webgl: true, controller: false });
  });
  it('riconosce la prova del controller', () => {
    expect(leggiParametri('?controller=1')).toMatchObject({ controller: true, suoni: false });
  });
  it('riconosce la pagina dei suoni', () => {
    expect(leggiParametri('?suoni=1').suoni).toBe(true);
  });
});

describe('riconoscimento del dispositivo', () => {
  const mac = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15';
  it('un "Mac" con le dita è un iPad', () => expect(riconosci(mac, 5)).toEqual({ dispositivo: 'iPad', sistema: 'Safari 27.2' }));
  it('un Mac vero resta un computer', () => expect(riconosci(mac, 0).dispositivo).toBe('Computer'));
});
