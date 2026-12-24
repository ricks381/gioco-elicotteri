import * as THREE from 'three/webgpu';
import { abs, color, float, floor, fract, hash, max, mix, mx_noise_float, normalMap, positionLocal, positionWorld, cameraPosition, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import { CONFIG } from '../config';
import { scarica } from '../core/errori';
import type { Ostacolo } from '../physics/mondo';
import { BASE } from './luoghi';
import { MaterialeOpaco } from './opaco';

type Nodo = ReturnType<typeof float>;

/** Il piazzale di casa in lastre di cemento, dove aspettano gli elicotteri, e le maniche a vento di tutta la mappa. */
export class Campo {
  readonly gruppo = new THREE.Group();
  readonly ostacoli: Ostacolo[] = [];
  private readonly manica = new THREE.Group();
  private readonly anelli: THREE.Object3D[] = [];

  private constructor(private readonly mappe: THREE.Texture[]) {
    const p = CONFIG.piazzale;
    // il cemento sporge di pochi centimetri: è una scatola anche per la fisica
    const cemento = this.cemento();
    const piano = new THREE.Mesh(new THREE.PlaneGeometry(p.lunghezza, p.larghezza).rotateX(-Math.PI / 2).translate(0, p.sporge, 0), cemento);
    const bordo = new THREE.Mesh(new THREE.BoxGeometry(p.lunghezza, 1, p.larghezza).translate(0, p.sporge - 0.504, 0), new THREE.MeshStandardMaterial({ color: 0x6d6a63, roughness: 0.95 }));
    piano.receiveShadow = bordo.receiveShadow = true;
    piano.name = 'piazzale';
    this.gruppo.add(bordo, piano);
    this.ostacoli.push({ forma: 'scatola', x: 0, y: p.sporge - 0.5, z: 0, mezzi: [p.lunghezza / 2, 0.5, p.larghezza / 2] });

    for (const m of [piano, bordo]) m.position.set(BASE.x, BASE.y, BASE.z);
    for (const o of this.ostacoli) Object.assign(o, { x: o.x + BASE.x, y: o.y + BASE.y, z: o.z + BASE.z });
  }

  static async crea(): Promise<Campo> {
    const loader = new THREE.TextureLoader();
    const mappe = await Promise.all(
      ['colore', 'normali', 'ruvidita'].map(async (n) => {
        const t = await scarica('il cemento del piazzale', loader.loadAsync(`${import.meta.env.BASE_URL}texture/cemento_${n}.webp`));
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        if (n === 'colore') t.colorSpace = THREE.SRGBColorSpace;
        return t;
      }),
    );
    return new Campo(mappe);
  }

  /** Cemento a lastre con fughe, macchie e segnaletica dipinta. */
  private cemento(): THREE.MeshStandardNodeMaterial {
    const p = CONFIG.piazzale;
    const [colore, normali, ruvidita] = this.mappe;
    const suolo = positionLocal.xz;
    const uv = suolo.div(p.texture);
    const lastra = floor(suolo.div(p.lastra));
    const caso = hash(lastra.x.mul(57).add(lastra.y.mul(131)).add(4096));
    // distanza dal bordo della lastra: disegna le fughe e lo sporco che vi si raccoglie
    const q = abs(fract(suolo.div(p.lastra)).sub(0.5)).mul(p.lastra);
    const bordo = float(p.lastra / 2).sub(max(q.x, q.y));
    const lontano = smoothstep(60, 260, positionWorld.distance(cameraPosition));
    const fuga = smoothstep(p.fuga * 0.5, p.fuga, bordo).oneMinus().mul(lontano.oneMinus());
    const macchie = mx_noise_float(vec3(suolo.mul(0.11), 0)).mul(0.5).add(mx_noise_float(vec3(suolo.mul(0.55), 7)).mul(0.25));

    const m = new MaterialeOpaco();
    m.riflesso = 0.35;
    const grana = texture(colore!, uv.add(vec2(caso, caso.mul(3.1)))).rgb;
    const chiaro = grana.mul(color(0xe9f0ff)).mul(float(1.75).add(caso.sub(0.5).mul(0.32)).add(macchie.mul(0.55)));
    const sporco = smoothstep(0, 0.35, bordo).mul(0.14).add(0.86);
    const base = mix(chiaro.mul(mix(sporco, float(1), lontano)), vec3(0.03), fuga.mul(0.85));

    // segnaletica gialla: un cerchio di sosta per ogni posto e la linea che li unisce
    const v = CONFIG.vetrina;
    const riga = (d: Nodo, larga: number): Nodo => smoothstep(larga / 2 - 0.02, larga / 2 + 0.02, abs(d)).oneMinus() as Nodo;
    const cerchio = (x: number) => riga(suolo.sub(vec2(x, 0)).length().sub(10.4) as Nodo, 0.18);
    const mezza = step(abs(suolo.y.sub(24)), float(0.09)).mul(step(abs(suolo.x), float(p.lunghezza / 2 - 8)));
    const raccordi = max(step(abs(suolo.x.sub(v.postoSeahawk)), float(0.09)), step(abs(suolo.x.sub(v.postoChinook)), float(0.09))).mul(step(10.4, suolo.y)).mul(step(suolo.y, 24));
    const consumo = smoothstep(-0.25, 0.35, macchie.add(texture(ruvidita!, uv.mul(0.31)).g.sub(0.5))).mul(0.45).add(0.5);
    const segni = max(max(cerchio(v.postoSeahawk), cerchio(v.postoChinook)), max(mezza, raccordi)).mul(consumo);
    m.colorNode = mix(base, color(0xd9a21c), segni);
    m.roughnessNode = texture(ruvidita!, uv).g.mul(0.35).add(0.6);
    m.normalNode = normalMap(texture(normali!, uv), vec2(0.7));
    return m;
  }

  private readonly tela = this.stoffa();

  private stoffa(): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.85 });
    m.colorNode = mix(color(0xe2541b), color(0xf1ede2), step(0.5, uniform(0).onObjectUpdate(({ object }) => (object!.userData.banda as number) % 2)));
    return m;
  }

  /** Manica a vento: cinque anelli di stoffa che si alzano e si piegano con il vento vero. */
  manicaAVento(x: number, y: number, z: number, scala = 1): void {
    const palo = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 7, 10).translate(0, 3.5, 0), new THREE.MeshStandardMaterial({ color: 0xdedcd3, roughness: 0.6 }));
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.scale.setScalar(scala);
    palo.castShadow = true;
    const testa = new THREE.Group();
    testa.position.y = 6.8;
    g.add(palo, testa);
    let sopra: THREE.Object3D = testa;
    for (let i = 0; i < 5; i++) {
      const anello = new THREE.Group();
      anello.position.x = i === 0 ? 0.1 : 0.72;
      const [r1, r2] = [0.46 - i * 0.055, 0.46 - (i + 1) * 0.055];
      const pezzo = new THREE.Mesh(new THREE.CylinderGeometry(r2, r1, 0.74, 14, 1, true).rotateZ(-Math.PI / 2).translate(0.36, 0, 0), this.tela);
      pezzo.userData.banda = i;
      pezzo.castShadow = true;
      anello.add(pezzo);
      sopra.add(anello);
      this.anelli.push(anello);
      sopra = anello;
    }
    this.manica.add(g);
    if (!this.manica.parent) this.gruppo.add(this.manica);
    this.ostacoli.push({ forma: 'cilindro', x, y: y + 3.5 * scala, z, raggio: 0.12, mezzaAltezza: 3.5 * scala });
  }

  /** Muove le maniche a vento. */
  aggiorna(vento: THREE.Vector3, tempo: number): void {
    const forza = Math.hypot(vento.x, vento.z);
    const teso = Math.min(1, forza / 9);
    for (const [i, a] of this.anelli.entries()) {
      const k = i % 5;
      const onda = Math.sin(tempo * (2 + forza * 0.5) - k * 0.9 + i) * 0.1 * Math.min(1, forza / 3);
      if (k === 0) a.parent!.rotation.y = Math.atan2(-vento.z, vento.x);
      a.rotation.z = -(1 - teso) * (k === 0 ? 1.15 : 0.1) + onda;
    }
  }
}
