import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

/** La luce del momento, uguale per tutto ciò che la calcola da sé (polvere, spruzzi, nuvole, mare): la scrive `Cielo`. */
export const luce = {
  /** Direzione verso chi illumina: il sole di giorno, la luna di notte. */
  verso: uniform(new THREE.Vector3(0, 1, 0)),
  /** Luce diretta, già con la sua forza. */
  diretta: uniform(new THREE.Color(1, 1, 1)),
  /** Luce media che arriva dal cielo tutto intorno. */
  cielo: uniform(new THREE.Color(1, 1, 1)),
  /** 0 = giorno, 1 = notte. */
  notte: uniform(0),
  /** Terra e strade bagnate, da 0 a 1. */
  bagnato: uniform(0),
  /** Pioggia che cade, da 0 a 1. */
  pioggia: uniform(0),
};
