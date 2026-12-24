import { afterAll, beforeAll, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { CARICHI } from '../src/loads/dati';
import { Carico } from '../src/physics/carico';
import { MondoFisico } from '../src/physics/mondo';
import { Volo } from '../src/physics/volo';
import { Rilievo } from '../src/world/rilievo';

const DT = 1 / CONFIG.fisica.passiAlSecondo;
const PRATO = 14;
/** Come il piazzale: una lastra che sporge di 6 cm dal prato. */
const SPORGE = 0.06;
let mondo: MondoFisico;
beforeAll(async () => {
  mondo = await MondoFisico.crea(new Rilievo(640, 64, new Float32Array(65 * 65).fill(PRATO)));
  mondo.aggiungi({ forma: 'scatola', x: 0, y: PRATO + SPORGE - 0.5, z: 0, mezzi: [40, 0.5, 40] });
  mondo.aggiorna();
});
afterAll(() => mondo.libera());

it('un oggetto al suo posto di partenza si appoggia sul cemento, non sul prato che c’è sotto', () => {
  const k = new Carico(mondo, 'cassa', CARICHI.cassa);
  k.metti({ x: 10, z: 0 });
  const da = k.adesso.posizione.clone();
  expect(da.y).toBeCloseTo(PRATO + SPORGE + 0.02, 2);
  let lontano = 0;
  for (let i = 0; i < 3 / DT; i++) {
    k.passo(DT);
    mondo.passo();
    k.dopo(DT);
    lontano = Math.max(lontano, k.adesso.posizione.distanceTo(da));
  }
  // si assesta soltanto: nessuna spinta verso l'alto, e le cinghie possono restare ferme
  expect(lontano).toBeLessThan(CONFIG.carichi.assesta);
  expect(k.fermo).toBe(true);
  k.libera();
});

it('un elicottero al suo posto poggia sul cemento e si muove appena', () => {
  for (const id of ['seahawk', 'ch47'] as const) {
    const v = new Volo(mondo, id, 3);
    v.riparti({ x: -10, z: 0 });
    expect(v.adesso.posizione.y + v.dati.suolo, id).toBeCloseTo(PRATO + SPORGE, 2);
    v.libera();
  }
});
