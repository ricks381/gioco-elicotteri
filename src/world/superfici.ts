import * as THREE from 'three/webgpu';
import { scarica } from '../core/errori';
import { leggiKtx2 } from '../core/glb';

/** Gli strati degli edifici, nell'ordine in cui stanno nei file `public/mondo/edifici-*.ktx2` (vedi `tools/mondo/superfici.mjs`). */
export const STRATI = ['intonaco', 'tegole', 'pietra', 'legno', 'lamiera', 'cemento', 'asfalto', 'ciottoli'] as const;

/** Superfici vere impilate in due texture: colore, e rilievo (inclinazione in R e G, ruvidità in B, altezza in A). */
export interface Superfici {
  colore: THREE.CompressedArrayTexture;
  rilievo: THREE.CompressedArrayTexture;
}

export const FILE_SUPERFICI = {
  terreno: ['mondo/terreno-colore.ktx2', 'mondo/terreno-rilievo.ktx2'],
  edifici: ['mondo/edifici-colore.ktx2', 'mondo/edifici-rilievo.ktx2'],
} as const;

export async function caricaSuperfici(pila: keyof typeof FILE_SUPERFICI, renderer: THREE.WebGPURenderer, letto: (file: number) => (byte: number) => void): Promise<Superfici> {
  const [colore, rilievo] = await scarica('le superfici del terreno', Promise.all(FILE_SUPERFICI[pila].map((f, i) => leggiKtx2(f, renderer, letto(i)))));
  for (const t of [colore!, rilievo!]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
  }
  colore!.anisotropy = 4;
  return { colore: colore as THREE.CompressedArrayTexture, rilievo: rilievo as THREE.CompressedArrayTexture };
}
