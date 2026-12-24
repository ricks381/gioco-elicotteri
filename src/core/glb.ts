import * as THREE from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { scarica } from './errori';

/** Le texture dei modelli restano compresse anche nella memoria della scheda video. */
let texture: KTX2Loader | null = null;

/** Scarica un modello. `nome` serve al messaggio d'errore: "Non riesco a scaricare …". */
export async function leggiGlb(file: string, nome: string, renderer: THREE.WebGPURenderer, avanzamento: (byte: number) => void): Promise<THREE.Group> {
  texture ??= new KTX2Loader().detectSupport(renderer);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(texture);
  return (await scarica(nome, loader.loadAsync(import.meta.env.BASE_URL + file, (e) => avanzamento(e.loaded)))).scene;
}

/** Scarica una texture compressa. */
export function leggiKtx2(file: string, renderer: THREE.WebGPURenderer, avanzamento: (byte: number) => void): Promise<THREE.CompressedTexture> {
  texture ??= new KTX2Loader().detectSupport(renderer);
  return texture.loadAsync(import.meta.env.BASE_URL + file, (e) => avanzamento(e.loaded));
}
