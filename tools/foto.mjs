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
  // in volo: [elicottero, punto di partenza], poi ogni manovra è [comandi, passi di fisica]
  volo_decollo: { volo: ['seahawk'], manovre: [[{}, 780], [{ su: 0.7 }, 260]] },
  volo_hovering: { volo: ['seahawk', { x: 30, z: 30, altezza: 12, prua: 40 }], manovre: [[{}, 480]] },
  volo_veloce: { volo: ['seahawk', { x: 200, z: 250, altezza: 45, prua: 240 }], manovre: [[{ avanti: 1 }, 1100], [{ avanti: 1, destra: 0.6 }, 240]] },
  volo_chinook: { volo: ['ch47', { x: -300, z: 380, altezza: 40, prua: 300 }], manovre: [[{ avanti: 0.9 }, 1200], [{ avanti: 0.6, destra: -0.5 }, 260]] },
  volo_frenata: { volo: ['ch47', { x: 0, z: 200, altezza: 25, prua: 330 }], manovre: [[{ avanti: 1 }, 1200], [{ avanti: -1 }, 330]] },
  volo_abitacolo: { volo: ['seahawk', { x: 0, z: 300, altezza: 60, prua: 330 }], inquadra: 'abitacolo', manovre: [[{ avanti: 0.7 }, 900]] },
  volo_abitacolo_ch47: { volo: ['ch47', { x: 0, z: 300, altezza: 60, prua: 330 }], inquadra: 'abitacolo', manovre: [[{ avanti: 0.7 }, 900]] },
  volo_gancio: { volo: ['ch47', { x: 978, z: 618, altezza: 14, prua: 10 }], inquadra: 'gancio', manovre: [[{}, 600]] },
  volo_portellone: { volo: ['seahawk', { x: -640, z: -760, altezza: 16, prua: 10 }], inquadra: 'portellone', manovre: [[{}, 600]] },
  volo_rampa: { volo: ['ch47', { x: -100, z: 330, altezza: 40, prua: 300 }], inquadra: 'portellone', manovre: [[{ avanti: 0.6 }, 700]] },
  volo_cinematica: { volo: ['seahawk', { x: -200, z: 330, altezza: 30, prua: 300 }], inquadra: 'cinematica', manovre: [[{ avanti: 0.8 }, 900]] },
  volo_collina: { volo: ['seahawk', { x: -640, z: -700, altezza: 9, prua: 0 }], manovre: [[{}, 480]] },
  volo_alto: { volo: ['seahawk', { x: 300, z: 700, altezza: 380, prua: 330 }], manovre: [[{ avanti: 0.5 }, 600]] },
  volo_incidente: { volo: ['seahawk', { x: 0, z: -30, altezza: 6, prua: 0 }], manovre: [[{ avanti: 1 }, 420]] },
};
const scelte = parametri && !solo.length ? { indirizzo: {} } : Object.fromEntries(Object.entries(SCENE).filter(([n]) => !solo.length || solo.includes(n)));
const ignote = solo.filter((n) => !SCENE[n]);
if (ignote.length) throw new Error(`Scene sconosciute: ${ignote.join(', ')}. Ci sono: ${Object.keys(SCENE).join(', ')}`);

const b = await apri();
try {
  await b.vai(`hud=0${parametri ? `&${parametri}` : ''}`);
  for (const [nome, s] of Object.entries(scelte)) {
    await b.pagina.evaluate(async (s) => {
      if (s.volo) {
        window.__sim.imposta({ risoluzione: 1 });
        await window.__sim.vola(...s.volo);
        window.__sim.inquadra(s.inquadra ?? 'esterna');
        for (const [comandi, passi] of s.manovre) {
          window.__sim.comandi({ su: 0, gira: 0, avanti: 0, destra: 0, ...comandi });
          // la telecamera segue a scatti di un ventesimo di secondo
          for (let i = 0; i < passi; i += 6) (window.__sim.avanza(6), window.__sim.prepara());
        }
        return;
      }
      window.__sim.finisci();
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
