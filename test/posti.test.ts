import { expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three/webgpu';
import { CONFIG } from '../src/config';
import { CARICHI, ID_CARICHI } from '../src/loads/dati';
import { leggiPosti, OGGETTI, postoIniziale, scriviPosti, type Posto } from '../src/loads/posti';
import { BASE, LUOGHI } from '../src/world/luoghi';

it('un oggetto lasciato altrove si ritrova dove era, anche dopo aver chiuso il gioco', () => {
  const posti = new Map(OGGETTI.map((o): [string, Posto] => [o.id, postoIniziale(o)]));
  posti.set('camion', { posizione: new Vector3(-812.5, 37.25, 640), rotazione: new Quaternion().setFromAxisAngle(new Vector3(0.1, 1, 0).normalize(), 2) });
  const letti = leggiPosti(scriviPosti(posti));
  expect([...letti.keys()]).toEqual(OGGETTI.map((o) => o.id));
  expect(letti.get('camion')!.posizione.distanceTo(posti.get('camion')!.posizione)).toBeLessThan(0.001);
  expect(letti.get('camion')!.rotazione.angleTo(posti.get('camion')!.rotazione)).toBeLessThan(0.002);
});

it('posti rovinati o impossibili tornano a quelli di partenza', () => {
  for (const testo of ['', 'xx', '[]', 'null', '{"cassa":[1,2,3]}', '{"cassa":[1e9,0,0,0,0,0,1]}', '{"cassa":[0,0,0,0,0,0,0]}', '{"cassa":["a",0,0,0,0,0,1]}']) {
    expect(leggiPosti(testo).get('cassa'), testo).toBeNull();
  }
});

it('ogni tipo di oggetto esiste nella mappa, con nomi unici e dentro i confini', () => {
  expect(new Set(OGGETTI.map((o) => o.id)).size).toBe(OGGETTI.length);
  expect(new Set(OGGETTI.map((o) => o.cosa))).toEqual(new Set(ID_CARICHI));
  const bordo = LUOGHI.lato / 2 - CONFIG.confini.avviso;
  for (const o of OGGETTI) {
    expect(CARICHI[o.cosa], o.id).toBeDefined();
    expect(Math.max(Math.abs(o.x), Math.abs(o.z)), o.id).toBeLessThan(bordo);
  }
});

it('sul piazzale c’è posto tra un oggetto e l’altro', () => {
  const raggio = (o: (typeof OGGETTI)[number]) => Math.max(...CARICHI[o.cosa].scafo.map((s) => Math.hypot(Math.abs(s.centro[0]) + s.mezzi[0], Math.abs(s.centro[2]) + s.mezzi[2])));
  const casa = OGGETTI.filter((o) => o.casa);
  for (const a of casa) for (const b of casa) if (a.id < b.id) expect(Math.hypot(a.x - b.x, a.z - b.z) - Math.min(raggio(a), 6) - Math.min(raggio(b), 6), `${a.id} e ${b.id}`).toBeGreaterThan(-0.5);
  expect(casa.every((o) => o.x > BASE.x + 25)).toBe(true);
});
