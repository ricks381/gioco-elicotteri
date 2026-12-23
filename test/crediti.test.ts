import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CREDITI } from '../src/ui/crediti';

it('CREDITI.md e la pagina Crediti del gioco elencano le stesse cose', () => {
  const testo = readFileSync('CREDITI.md', 'utf8');
  for (const c of CREDITI) for (const voce of [c.titolo, c.autore, c.licenza, c.link]) expect(testo, voce).toContain(voce);
  expect(testo.match(/^- \*\*/gm)).toHaveLength(CREDITI.length);
});
