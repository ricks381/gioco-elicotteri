import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { ParticelleProva } from '../fx/particelleProva';
import { ELICOTTERI, ID_ELICOTTERI } from '../vehicles/dati';
import type { Gioco, Misure } from './gioco';

export interface Risultato {
  scena: string;
  /** null se la scena non si può provare su questo dispositivo. */
  misure: Misure | null;
}

interface Scena {
  nome: string;
  risoluzione: number;
  /** Prepara la scena e restituisce come smontarla e cosa fare a ogni fotogramma. */
  prepara?: (g: Gioco) => { smonta: () => void; avanza?: () => void };
  soloWebGPU?: boolean;
  camera: (t: number) => { p: THREE.Vector3; b: THREE.Vector3 };
}

const attorno = (cx: number, raggio: number, alto: number, giro: number, inizio: number, guarda = 2.2) => (t: number) => {
  const a = inizio + t * giro;
  return { p: new THREE.Vector3(cx + Math.sin(a) * raggio, alto, Math.cos(a) * raggio), b: new THREE.Vector3(cx, guarda, 0) };
};

const nuvola = (quante: number) => (g: Gioco) => {
  const n = new ParticelleProva(g.motore.renderer, quante);
  n.oggetto.position.x = CONFIG.vetrina.postoChinook;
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

const P = CONFIG.prova;
const { postoSeahawk: S, postoChinook: C } = CONFIG.vetrina;
const mila = (n: number) => n.toLocaleString('it-IT');

export const SCENE: readonly Scena[] = [
  { nome: 'Due elicotteri, risoluzione 1,0', risoluzione: 1, camera: attorno(0.5, 34, 7, 0.09, -2.6) },
  { nome: 'Due elicotteri, risoluzione 1,5', risoluzione: 1.5, camera: attorno(0.5, 34, 7, 0.09, -1.7) },
  { nome: `${ELICOTTERI.seahawk.nome} da vicino, risoluzione 2,0`, risoluzione: 2, camera: attorno(S, 7.5, 2.4, 0.16, -2.9, 2) },
  { nome: `${P.copie * 2 + 2} elicotteri, risoluzione 1,5`, risoluzione: 1.5, prepara: copie, camera: attorno(0, 62, 16, 0.05, -3.3, 0) },
  { nome: `${mila(P.particelleMedie)} particelle, risoluzione 1,5`, risoluzione: 1.5, soloWebGPU: true, prepara: nuvola(P.particelleMedie), camera: attorno(C, 30, 5, 0.09, -2.4) },
  { nome: `${mila(P.particelleAlte)} particelle, risoluzione 1,5`, risoluzione: 1.5, soloWebGPU: true, prepara: nuvola(P.particelleAlte), camera: attorno(C, 30, 5, 0.09, -1.5) },
];

/** Esegue tutte le scene una dopo l'altra. `mostra` riceve il nome della scena e i secondi rimasti. */
export async function eseguiProva(g: Gioco, mostra: (scena: string, secondi: number) => void): Promise<Risultato[]> {
  const risultati: Risultato[] = [];
  g.guarda('entrambi', true);
  g.giraDaSola(false);
  g.mostraParti(false);
  for (const [i, s] of SCENE.entries()) {
    const restanti = (SCENE.length - i) * P.secondiPerScena;
    if (s.soloWebGPU && !g.motore.webgpu) {
      risultati.push({ scena: s.nome, misure: null });
      continue;
    }
    g.motore.risoluzione(s.risoluzione);
    const pezzi = s.prepara?.(g);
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
        const { p, b } = s.camera(t);
        g.telecamera(p, b);
        pezzi?.avanza?.();
        mostra(s.nome, Math.max(0, restanti - t));
        if (t >= P.secondiPerScena) finita(g.misure());
      };
    });
    g.primaDiDisegnare = null;
    pezzi?.smonta();
    risultati.push({ scena: s.nome, misure });
  }
  g.motore.risoluzione(CONFIG.disegno.risoluzione);
  g.guarda('entrambi', true);
  return risultati;
}
