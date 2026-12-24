import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { ParticelleProva } from '../fx/particelleProva';
import { ELICOTTERI, ID_ELICOTTERI } from '../vehicles/dati';
import { BASE } from '../world/luoghi';
import type { Gioco, Misure } from './gioco';

export interface Risultato {
  scena: string;
  /** null se la scena non si può provare su questo dispositivo. */
  misure: Misure | null;
}

interface Pezzi {
  smonta: () => void;
  avanza?: (t: number) => void;
}

interface Scena {
  nome: string;
  risoluzione: number;
  /** Prepara la scena e restituisce come smontarla e cosa fare a ogni fotogramma. */
  prepara?: (g: Gioco) => Pezzi | Promise<Pezzi>;
  soloWebGPU?: boolean;
  /** Nelle scene di volo la telecamera è quella del gioco. */
  camera?: (t: number) => { p: THREE.Vector3; b: THREE.Vector3 };
}

const attorno = (cx: number, raggio: number, alto: number, giro: number, inizio: number, guarda = 2.2) => (t: number) => {
  const a = inizio + t * giro;
  return { p: new THREE.Vector3(BASE.x + cx + Math.sin(a) * raggio, BASE.y + alto, BASE.z + Math.cos(a) * raggio), b: new THREE.Vector3(BASE.x + cx, BASE.y + guarda, BASE.z) };
};

const nuvola = (quante: number) => (g: Gioco) => {
  const n = new ParticelleProva(g.motore.renderer, quante);
  n.oggetto.position.set(BASE.x + CONFIG.vetrina.postoChinook, BASE.y, BASE.z);
  g.motore.scena.add(n.oggetto);
  return { smonta: () => n.libera(), avanza: () => n.avanza() };
};

/** Copie dei due elicotteri disegnate a istanze, per arrivare al limite di triangoli previsto. */
function copie(g: Gioco): { smonta: () => void } {
  const gruppo = new THREE.Group();
  const n = CONFIG.prova.copie;
  for (const id of ID_ELICOTTERI) {
    const radice = g.elicotteri.get(id)!.radice;
    radice.updateWorldMatrix(true, true);
    radice.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const im = new THREE.InstancedMesh(o.geometry as THREE.BufferGeometry, o.material as THREE.Material, n);
      for (let i = 0; i < n; i++) {
        const sposta = new THREE.Matrix4().makeTranslation(((i % 3) - 1) * 48, 0, 30 + Math.floor(i / 3) * 27);
        im.setMatrixAt(i, sposta.multiply(o.matrixWorld));
      }
      im.frustumCulled = false;
      gruppo.add(im);
    });
  }
  g.motore.scena.add(gruppo);
  return {
    smonta: () => {
      gruppo.removeFromParent();
      for (const o of gruppo.children) (o as THREE.InstancedMesh).dispose();
    },
  };
}

/** Volo guidato vero, con fisica e telecamera esterna: basso tra campi, cipressi e colline. */
async function voloBasso(g: Gioco): Promise<Pezzi> {
  const s = await g.vola('seahawk', { x: 420, z: -300, altezza: 28, prua: 240 });
  s.telecamere.scegli('esterna');
  g.leggiComandi = null;
  return {
    avanza: (t) => Object.assign(s.volo.comandi, { avanti: 0.85, destra: 0.45 * Math.sin(t * 0.7) }),
    smonta: () => g.atterra(),
  };
}

/** Corda calata tra gli oggetti del piazzale, con la vista dal gancio accesa: il mondo si disegna due volte. */
async function cordaCalata(g: Gioco): Promise<Pezzi> {
  const s = await g.vola('seahawk', { x: BASE.x + 33, z: BASE.z + 15, altezza: 10, prua: 20 });
  // anche le persone del verricello devono essere già pronte, se no si misura il loro arrivo
  await g.arruolata;
  s.telecamere.scegli('esterna');
  s.operazioni.calaSubito(8);
  g.leggiComandi = null;
  // stessa misura del riquadro nei comandi di volo (`.riquadro` in stile.css)
  g.riquadro.zona = { x: 24 / innerWidth, y: 24 / innerHeight, l: 240 / innerWidth, a: 180 / innerHeight };
  return {
    avanza: (t) => Object.assign(s.volo.comandi, { avanti: 0.12 * Math.sin(t * 0.9), destra: 0.12 * Math.cos(t * 0.9) }),
    smonta: () => {
      g.riquadro.zona = null;
      g.atterra();
    },
  };
}

const P = CONFIG.prova;
const { postoSeahawk: S, postoChinook: C } = CONFIG.vetrina;
const mila = (n: number) => n.toLocaleString('it-IT');

export const SCENE: readonly Scena[] = [
  { nome: 'Volo basso sui campi, risoluzione 1,5', risoluzione: 1.5, prepara: voloBasso },
  { nome: 'Corda calata e vista dal gancio, risoluzione 1,5', risoluzione: 1.5, prepara: cordaCalata },
  { nome: 'Due elicotteri, risoluzione 1,5', risoluzione: 1.5, camera: attorno(0.5, 34, 7, 0.09, -1.7) },
  { nome: `${ELICOTTERI.seahawk.nome} da vicino, risoluzione 2,0`, risoluzione: 2, camera: attorno(S, 7.5, 2.4, 0.16, -2.9, 2) },
  { nome: `${P.copie * 2 + 2} elicotteri, risoluzione 1,5`, risoluzione: 1.5, prepara: copie, camera: attorno(0, 62, 16, 0.05, -3.3, 0) },
  { nome: `${mila(P.particelle)} particelle, risoluzione 1,5`, risoluzione: 1.5, soloWebGPU: true, prepara: nuvola(P.particelle), camera: attorno(C, 30, 5, 0.09, -2.4) },
];

/** Esegue tutte le scene una dopo l'altra. `mostra` riceve il nome della scena e i secondi rimasti. */
export async function eseguiProva(g: Gioco, mostra: (scena: string, secondi: number) => void): Promise<Risultato[]> {
  const risultati: Risultato[] = [];
  const prepara = () => {
    g.guarda('entrambi', true);
    g.giraDaSola(false);
    g.mostraParti(false);
  };
  g.risoluzioneAutomatica = false;
  prepara();
  for (const [i, s] of SCENE.entries()) {
    const restanti = (SCENE.length - i) * P.secondiPerScena;
    if (s.soloWebGPU && !g.motore.webgpu) {
      risultati.push({ scena: s.nome, misure: null });
      continue;
    }
    g.motore.risoluzione(s.risoluzione);
    const pezzi = await s.prepara?.(g);
    const misure = await new Promise<Misure>((finita) => {
      let t = 0;
      let misura = false;
      g.primaDiDisegnare = (dt) => {
        // i fotogrammi lentissimi di preparazione non devono far saltare il tempo della scena
        t += Math.min(dt, 0.5);
        if (!misura && t >= P.secondiScarto) {
          misura = true;
          g.azzeraMisure();
        }
        if (s.camera) {
          const { p, b } = s.camera(t);
          g.telecamera(p, b);
        }
        pezzi?.avanza?.(t);
        mostra(s.nome, Math.max(0, restanti - t));
        if (t >= P.secondiPerScena) finita(g.misure());
      };
    });
    g.primaDiDisegnare = null;
    pezzi?.smonta();
    prepara();
    risultati.push({ scena: s.nome, misure });
  }
  g.risoluzioneAutomatica = true;
  g.motore.risoluzione(CONFIG.disegno.risoluzione);
  return risultati;
}
