import { expect, it } from 'vitest';
import { Color, Quaternion, Vector3 } from 'three/webgpu';
import { CONFIG } from '../src/config';
import { PUNTI_FUNI } from '../src/loads/attrezzo';
import { Cinghie } from '../src/loads/cinghie';
import { CARICHI, ID_CARICHI, type DatiCarico } from '../src/loads/dati';
import { Funi } from '../src/loads/funi';

it('c’è posto per disegnare la corda e le cinghie di tutti gli oggetti nello stesso momento', () => {
  const funi = new Funi(PUNTI_FUNI);
  const posto = { posizione: new Vector3(), rotazione: new Quaternion() };
  funi.inizia();
  const punti = new Float64Array((CONFIG.corda.nodi + 1) * 3).map((_, i) => (i % 3 === 1 ? -i : 0));
  expect(funi.stendi({ punti, trama: 'intrecciata', largo: 0.02, spesso: 0.02, colore: new Color(), fitta: 3 })).toBe(true);
  const saltate: string[] = [];
  for (const id of ID_CARICHI) for (const l of new Cinghie<DatiCarico>(CARICHI[id], posto).linee(1)) if (!funi.stendi(l)) saltate.push(id);
  // e quelle del Seahawk appeso al Chinook
  for (const l of new Cinghie<DatiCarico>(CARICHI.auto, posto).linee(1)) if (!funi.stendi(l)) saltate.push('elicottero');
  expect(saltate).toEqual([]);
});

it('le cinghie molle: curve morbide e sempre fuori dall’oggetto', () => {
  // quanto è spigolosa una linea: le pieghe tra un tratto e l'altro, al quadrato
  const spigoli = (p: ArrayLike<number>) => Array.from({ length: p.length / 3 - 2 }, (_, i) => {
    const v = [0, 1, 2].map((k) => new Vector3(p[(i + k) * 3], p[(i + k) * 3 + 1], p[(i + k) * 3 + 2]));
    return v[1]!.clone().sub(v[0]!).angleTo(v[2]!.clone().sub(v[1]!)) ** 2;
  }).reduce((a, b) => a + b, 0);
  let [prima, dopo] = [0, 0];
  for (const id of ID_CARICHI) {
    const dati: DatiCarico = CARICHI[id];
    const { imbraco } = new Cinghie<DatiCarico>(dati, { posizione: new Vector3(), rotazione: new Quaternion() });
    for (const t of imbraco.tiranti) {
      const tonde = imbraco.morbida(t, 1);
      prima += spigoli(t.x);
      dopo += spigoli(tonde);
      expect([...tonde.slice(0, 3), ...tonde.slice(-3)], id).toEqual([...t.x.slice(0, 3), ...t.x.slice(-3)]);
      // dove due scatole si sovrappongono (il condizionatore sul tetto dell'autobus) anche la fisica resta un po' dentro: basta non peggiorare
      const dentro = (p: ArrayLike<number>, i: number) => Math.max(...dati.scafo.map(({ centro, mezzi }) => Math.min(...[0, 1, 2].map((k) => mezzi[k]! - Math.abs(p[i + k]! - centro[k]!)))));
      for (let i = 3; i < tonde.length - 3; i += 3) expect(dentro(tonde, i), `${id} punto ${i / 3}`).toBeLessThan(Math.max(0.001, dentro(t.x, i) + 0.02));
    }
  }
  expect(dopo).toBeLessThan(prima * 0.6);
});
