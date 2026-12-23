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
