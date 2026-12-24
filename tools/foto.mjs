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
  volo_gancio: { volo: ['ch47', { x: -566, z: 962, altezza: 26, prua: 10, mappa: true }], inquadra: 'gancio', manovre: [[{}, 600]] },
  volo_portellone: { volo: ['seahawk', { x: 330, z: -640, altezza: 24, prua: 200, mappa: true }], inquadra: 'portellone', manovre: [[{}, 600]] },
  volo_rampa: { volo: ['ch47', { x: -100, z: 330, altezza: 40, prua: 300 }], inquadra: 'portellone', manovre: [[{ avanti: 0.6 }, 700]] },
  volo_cinematica: { volo: ['seahawk', { x: -200, z: 330, altezza: 30, prua: 300 }], inquadra: 'cinematica', manovre: [[{ avanti: 0.8 }, 900]] },
  volo_collina: { volo: ['seahawk', { x: 3300, z: 2950, altezza: 9, prua: 30, mappa: true }], manovre: [[{}, 480]] },
  volo_alto: { volo: ['seahawk', { x: 300, z: 700, altezza: 380, prua: 330 }], manovre: [[{ avanti: 0.5 }, 600]] },
  // scene di controllo A-H di PROMPT.md (la E sono controllo_e2, e20, e100: ombre sulle dune a tre altezze; la F sono volo_abitacolo e volo_abitacolo_ch47)
  controllo_a: { ora: 18.5, volo: ['ch47', { x: 3360, z: 3120, altezza: 5, prua: 285, mappa: true }], hovering: true, manovre: [[{}, 480]], da: 'eli', vicino: [[-4, -1.2, 27], [0, 0.6, 0]] },
  controllo_b: { volo: ['seahawk', { x: -2800, z: -400, prua: 90, mappa: true }], manovre: [[{}, 60]], da: 'eli', vicino: [[5.5, -0.4, 5.2], [0, -0.3, 0]] },
  controllo_c: { volo: ['ch47', { x: -450, z: 880, altezza: 60, prua: 330, mappa: true }], hovering: true, corda: { appendi: 'container', cala: 14 }, manovre: [[{}, 360]], da: 'eli', vicino: [[24, 26, 24], [0, -8, 0]] },
  controllo_d: { ora: 17.9, volo: ['seahawk', { x: -1500, z: 300, altezza: 4, prua: 350, mappa: true }], hovering: true, manovre: [[{}, 480]], da: 'eli', vicino: [[14, 0.8, -4], [0, 0.2, 0]] },
  controllo_e2: { ora: 16.5, volo: ['seahawk', { x: 3360, z: 3120, altezza: 2, prua: 60, mappa: true }], hovering: true, manovre: [[{}, 360]], da: 'eli', vicino: [[-13, 9, 15], [-3, -2, 0]] },
  controllo_e20: { ora: 16.5, volo: ['seahawk', { x: 3360, z: 3120, altezza: 20, prua: 60, mappa: true }], hovering: true, manovre: [[{}, 360]], da: 'eli', vicino: [[-10, 16, 34], [16, -20, 0]] },
  controllo_e100: { ora: 16.5, volo: ['seahawk', { x: 3360, z: 3120, altezza: 100, prua: 60, mappa: true }], hovering: true, manovre: [[{}, 360]], da: 'eli', vicino: [[-20, 30, 60], [60, -100, 0]] },
  controllo_g: { ora: 8.5, meteo: 'nebbia', volo: ['seahawk', { x: 2280, z: -1360, altezza: 70, prua: 45, mappa: true }], manovre: [[{ avanti: 0.3 }, 480]] },
  controllo_h: { ora: 19.4, volo: ['ch47', { x: 60, z: 330, altezza: 40, prua: 20 }], hovering: true, manovre: [[{}, 480]] },
  // corda e carichi: `corda` come in __sim.corda, `vicino` = telecamera e punto guardato rispetto al gancio (o all'elicottero, con `da: 'eli'`)
  carichi: { camera: [[24, 9, 40], [46, 0.5, 10]] },
  corda_molle: { volo: ['seahawk', { x: 33, z: 15.5, altezza: 9, prua: 20 }], hovering: true, corda: { cala: 9 }, manovre: [[{ muovi: 1 }, 260], [{}, 120]], vicino: [[4.2, 1.6, -4.6], [0, 0.4, 0]], ogni: 24 },
  corda_oscilla: { volo: ['seahawk', { x: 0, z: 260, altezza: 32, prua: 330 }], corda: { appendi: 'auto', cala: 14 }, manovre: [[{ avanti: 0.8 }, 700], [{ avanti: -0.7 }, 200]], vicino: [[-16, 4, 13], [0, 4.5, 0]], ogni: 40 },
  corda_tesa: { volo: ['ch47', { x: 0, z: 90, altezza: 15, prua: 0 }], corda: { metti: { id: 'containerPieno', x: 0, z: 90 } }, aggancia: 13, manovre: [[{}, 60]], poi: { su: 0.35 }, vicino: [[11, 1.5, -12], [0, -1.5, 0]], ogni: 60 },
  corda_vuota: { volo: ['seahawk', { x: 200, z: 250, altezza: 45, prua: 240 }], corda: { cala: 18 }, manovre: [[{ avanti: 0.7 }, 1100]], vicino: [[13, 9, 13], [0, 8, 0]], ogni: 12 },
  corda_esterna: { volo: ['ch47', { x: 0, z: 200, altezza: 40, prua: 330 }], corda: { appendi: 'camion', cala: 15 }, manovre: [[{ avanti: 0.5 }, 900]] },
  verricello: { volo: ['seahawk', { x: -119.26, z: 62.33, altezza: 14 }], hovering: true, soccorso: true, da: 'eli', vicino: [[5, -2.4, -5.5], [1.2, -2.4, -0.3]], ogni: 60 },
  trasporto: { volo: ['ch47', { x: -11, z: 0.42, altezza: 13 }], hovering: true, trasporto: true, vicino: [[14, -1, -13], [0, -2, 0]] },
  volo_incidente: { volo: ['seahawk', { x: 0, z: -30, altezza: 6, prua: 0 }], manovre: [[{ avanti: 1 }, 420]] },
};
const scelte = parametri && !solo.length ? { indirizzo: {} } : Object.fromEntries(Object.entries(SCENE).filter(([n]) => !solo.length || solo.includes(n)));
const ignote = solo.filter((n) => !SCENE[n]);
if (ignote.length) throw new Error(`Scene sconosciute: ${ignote.join(', ')}. Ci sono: ${Object.keys(SCENE).join(', ')}`);

/** Mette la telecamera libera accanto al gancio o all'elicottero, dove si trovano in questo momento. */
const mira = ({ vicino: [da, verso], da: chi }) => {
  const { sessione } = window.__sim.gioco;
  const o = (chi === 'eli' ? sessione.volo.adesso.posizione : sessione.operazioni.attrezzo.punta).toArray();
  sessione.telecamere.tipo = 'foto';
  const l = sessione.telecamere.libera;
  const d = verso.map((x, i) => x - da[i]);
  l.posizione.set(...da.map((x, i) => x + o[i]));
  l.fov = 50;
  l.alto = Math.asin(d[1] / Math.hypot(...d));
  l.giro = Math.atan2(-d[0], -d[2]);
};

const b = await apri();
try {
  await b.vai(`hud=0${parametri ? `&${parametri}` : ''}`);
  await b.pagina.evaluate(() => (window.__ora = window.__sim.gioco.parametri.ora));
  for (const [nome, s] of Object.entries(scelte)) {
    await b.pagina.evaluate(async (s) => {
      if (s.volo) {
        window.__sim.imposta({ risoluzione: 1, ora: s.ora ?? window.__ora, meteo: s.meteo ?? window.__sim.gioco.parametri.meteo });
        await window.__sim.vola(...s.volo);
        window.__sim.inquadra(s.inquadra ?? 'esterna');
        const sim = window.__sim;
        const sessione = sim.gioco.sessione;
        const o = sessione.operazioni;
        // la corda si muove da sola solo se qualcuno la comanda a ogni passo
        let muovi = 0;
        window.passa = (n) => {
          for (let i = 0; i < n; i += 4) (o.muovi(muovi), sim.avanza(4));
        };
        const finche = (f) => {
          for (let i = 0; i < 4000 && !f(); i += 4) window.passa(4);
        };
        if (s.hovering) sessione.volo.comandi.hovering = true;
        if (s.soccorso) {
          await sim.gioco.arruolata;
          sim.corda({ verricello: true });
        }
        if (s.trasporto) sim.impianti({ pieghe: 1 }, 'seahawk');
        if (s.corda) sim.corda(s.corda);
        if (s.aggancia || s.soccorso || s.trasporto) {
          sessione.volo.comandi.hovering = true;
          window.passa(120);
          o.calaDaSolo();
          finche(() => !o.scendeDaSolo);
          window.passa(60);
          if (!o.aggancia()) throw new Error('aggancio non riuscito');
          window.passa(200);
          if (s.soccorso) (o.portaABordo(true), window.passa(260));
          if (s.trasporto) ((muovi = -1), window.passa(360), (muovi = 0), window.passa(200));
          sessione.volo.comandi.hovering = !!s.hovering;
        }
        for (const [{ muovi: m = 0, ...comandi }, passi] of s.manovre ?? []) {
          muovi = m;
          sim.comandi({ su: 0, gira: 0, avanti: 0, destra: 0, ...comandi });
          // la telecamera segue a scatti di un ventesimo di secondo
          for (let i = 0; i < passi; i += 6) (o.muovi(muovi), sim.avanza(6), sim.prepara());
        }
        if (s.poi) sim.comandi(s.poi);
        return;
      }
      window.passa = undefined;
      window.__sim.finisci();
      window.__sim.imposta({ ora: window.__ora });
      window.__sim.imposta(s.imposta || s.camera ? { parti: false, risoluzione: 1, ...s.imposta } : { risoluzione: 1 });
      if (s.camera) window.__sim.camera(...s.camera);
      if (s.parte) window.__sim.provaParte(...s.parte);
    }, s);
    for (let i = 0; i < scatti; i++) {
      if (i) await b.pagina.evaluate((n) => (window.passa ?? window.__sim.avanza)(n), s.ogni ?? passi);
      if (s.vicino) await b.pagina.evaluate(mira, s);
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
