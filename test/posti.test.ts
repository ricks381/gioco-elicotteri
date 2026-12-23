import { expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three/webgpu';
import { ID_CARICHI } from '../src/loads/dati';
import { leggiPosti, postoIniziale, scriviPosti } from '../src/loads/posti';

it('un oggetto lasciato altrove si ritrova dove era, anche dopo aver chiuso il gioco', () => {
  const posti = leggiPosti(null);
  posti.set('camion', { posizione: new Vector3(-812.5, 37.25, 640), rotazione: new Quaternion().setFromAxisAngle(new Vector3(0.1, 1, 0).normalize(), 2) });
  const letti = leggiPosti(scriviPosti(posti));
  expect([...letti.keys()]).toEqual([...ID_CARICHI]);
  expect(letti.get('camion')!.posizione.distanceTo(posti.get('camion')!.posizione)).toBeLessThan(0.001);
  expect(letti.get('camion')!.rotazione.angleTo(posti.get('camion')!.rotazione)).toBeLessThan(0.002);
});

it('posti rovinati o impossibili tornano a quelli di partenza', () => {
  for (const testo of ['', 'xx', '[]', 'null', '{"cassa":[1,2,3]}', '{"cassa":[1e9,0,0,0,0,0,1]}', '{"cassa":[0,0,0,0,0,0,0]}', '{"cassa":["a",0,0,0,0,0,1]}']) {
    expect(leggiPosti(testo).get('cassa')!.posizione.toArray(), testo).toEqual(postoIniziale('cassa').posizione.toArray());
  }
});
