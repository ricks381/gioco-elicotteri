// Fotografa le scene di controllo della versione compilata. Fallisce se il gioco scrive errori in console.
// Uso: npm run build && npm run foto -- [cartella] [nome scena...] [--sequenza=12] [--passi=30] [--parametri="heli=ch47&ora=8"]
//   --sequenza  scatta N fotogrammi invece di uno, facendo avanzare il tempo di --passi passi di fisica (120 al secondo) tra l'uno e l'altro
//   --parametri aggiunge parametri all'indirizzo e, senza nomi di scena, fotografa la scena che ne risulta
import { mkdirSync } from 'node:fs';
import { apri } from './browser.mjs';

const argomenti = process.argv.slice(2);
const opzione = (nome) => argomenti.find((a) => a.startsWith(`--${nome}=`))?.slice(nome.length + 3);
const [cartella = 'foto', ...solo] = argomenti.filter((a) => !a.startsWith('--'));
const scatti = Number(opzione('sequenza') ?? 1);
const passi = Number(opzione('passi') ?? 30);
const parametri = opzione('parametri');
mkdirSync(cartella, { recursive: true });

/** x del Seahawk = -11, x del Chinook = 12 (config.ts, vetrina). */
const SCENE = {
  insieme: { imposta: { vista: 'entrambi' } },
  seahawk: { imposta: { vista: 'seahawk' } },
  chinook: { imposta: { vista: 'ch47' } },
  seahawk_vicino: { camera: [[-14.6, 2.6, -8.2], [-11, 1.9, -3.2]] },
  seahawk_portellone: { camera: [[-5.6, 2.6, -5.4], [-11, 2, -1.2]] },
  chinook_vicino: { camera: [[7.6, 3, -13.4], [12, 2.6, -7]] },
  chinook_rampa: { camera: [[17.5, 3.2, 14.5], [12, 2, 5]] },
  seahawk_parti: { imposta: { vista: 'seahawk', parti: true } },
  chinook_parti: { imposta: { vista: 'ch47', parti: true } },
  // parti in movimento: da guardare con --sequenza=12 --passi=60
  seahawk_moto: { imposta: { vista: 'seahawk', parti: true }, parte: ['seahawk', 'Rotore principale'] },
  chinook_moto: { imposta: { vista: 'ch47', parti: true }, parte: ['ch47', 'Rampa'] },
};
const scelte = parametri && !solo.length ? { indirizzo: {} } : Object.fromEntries(Object.entries(SCENE).filter(([n]) => !solo.length || solo.includes(n)));
const ignote = solo.filter((n) => !SCENE[n]);
if (ignote.length) throw new Error(`Scene sconosciute: ${ignote.join(', ')}. Ci sono: ${Object.keys(SCENE).join(', ')}`);

const b = await apri();
try {
  await b.vai(`hud=0${parametri ? `&${parametri}` : ''}`);
  for (const [nome, s] of Object.entries(scelte)) {
    await b.pagina.evaluate((s) => {
      window.__sim.imposta(s.imposta || s.camera ? { parti: false, risoluzione: 1, ...s.imposta } : { risoluzione: 1 });
      if (s.camera) window.__sim.camera(...s.camera);
      if (s.parte) window.__sim.provaParte(...s.parte);
    }, s);
    for (let i = 0; i < scatti; i++) {
      if (i) await b.pagina.evaluate((n) => window.__sim.avanza(n), passi);
      await b.foto(`${cartella}/${nome}${scatti > 1 ? `_${String(i + 1).padStart(2, '0')}` : ''}.jpg`);
    }
    console.log('foto', nome);
  }
  const stato = await b.pagina.evaluate(() => window.__sim.stato());
  console.log(JSON.stringify({ webgpu: stato.webgpu, disegni: stato.misure.disegni, triangoli: stato.misure.triangoli, memoriaMB: Math.round(stato.misure.memoria / 1048576) }));
  if (b.errori.length) throw new Error(`Errori in console:\n${b.errori.join('\n')}`);
} finally {
  await b.chiudi();
}
