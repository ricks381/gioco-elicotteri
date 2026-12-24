import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { abs, attribute, color, float, floor, Fn, fract, hash, int, max, mix, mx_noise_float, normalLocal, normalMap, positionLocal, positionWorld, cameraPosition, smoothstep, step, texture, uniformArray, vec2, vec3 } from 'three/tsl';
import { CONFIG } from '../config';
import { scarica } from '../core/errori';
import type { Ostacolo } from '../physics/mondo';
import { BASE } from './luoghi';
import { MaterialeOpaco } from './opaco';

type Nodo = ReturnType<typeof float>;
/** Il palo della manica a vento viene dopo i suoi cinque anelli. */
const PALO = 5;

/** Il piazzale di casa in lastre di cemento, dove aspettano gli elicotteri, e le maniche a vento di tutta la mappa. */
export class Campo {
  readonly gruppo = new THREE.Group();
  readonly ostacoli: Ostacolo[] = [];
  /** Per ogni pezzo di ogni manica a vento: dove comincia (x, y) e quanto è piegato (coseno, seno). L'ultimo di ognuna è il palo, che sta dritto. */
  private pieghe: THREE.Vector4[] = [];
  /** Da che parte tira ogni manica. */
  private versi: THREE.Vector4[] = [];
  private posti: THREE.Vector4[] = [];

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

  /** Tutte le maniche a vento in un solo disegno: palo e cinque anelli di stoffa, piegati dalla scheda video. */
  private stoffa(posti: THREE.Vector4[]): THREE.Mesh {
    this.posti = posti;
    this.pieghe = posti.flatMap(() => Array.from({ length: PALO + 1 }, () => new THREE.Vector4(0, 0, 1, 0)));
    this.versi = posti.map(() => new THREE.Vector4(1, 0, 0, 0));
    const pezzi = posti.flatMap((posto, quale) => Array.from({ length: PALO + 1 }, (_, i) => {
      const [r1, r2] = [0.46 - i * 0.055, 0.46 - (i + 1) * 0.055];
      const g = i === PALO ? new THREE.CylinderGeometry(0.05, 0.09, 7, 10).translate(0, 3.5, 0) : new THREE.CylinderGeometry(r2, r1, 0.74, 14, 1, true).rotateZ(-Math.PI / 2).translate(0.36, 0, 0);
      const n = g.getAttribute('position').count;
      g.setAttribute('anello', new THREE.BufferAttribute(new Float32Array(n).fill(i + quale * (PALO + 1)), 1));
      g.setAttribute('posto', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, k) => posto.getComponent(k % 4)), 4));
      return g;
    }));
    const m = new THREE.MeshStandardNodeMaterial({ name: 'maniche', side: THREE.DoubleSide, roughness: 0.85 });
    const quale = attribute<'float'>('anello', 'float');
    const posto = attribute<'vec4'>('posto', 'vec4');
    const piega = uniformArray(this.pieghe, 'vec4').element(int(quale.add(0.5))) as unknown as THREE.Node<'vec4'>;
    const gira = (v: THREE.Node<'vec3'>) => {
      const x = v.x.mul(piega.z).sub(v.y.mul(piega.w));
      return vec3(x, v.x.mul(piega.w).add(v.y.mul(piega.z)), v.z);
    };
    const tira = uniformArray(this.versi, 'vec4').element(int(quale.add(0.5)).div(PALO + 1)) as unknown as THREE.Node<'vec4'>;
    const verso = (v: THREE.Node<'vec3'>) => vec3(v.x.mul(tira.x).add(v.z.mul(tira.y)), v.y, v.z.mul(tira.x).sub(v.x.mul(tira.y)));
    m.positionNode = Fn(() => {
      normalLocal.assign(verso(gira(normalLocal)));
      return verso(gira(positionLocal).add(vec3(piega.xy, 0))).mul(posto.w).add(posto.xyz);
    })();
    // arancione e bianco a strisce; il palo, che è il numero 5, resta bianco
    m.colorNode = mix(color(0xe2541b), color(0xf1ede2), step(0.5, quale.add(0.5).floor().mod(PALO + 1).mod(2)));
    const o = new THREE.Mesh(mergeGeometries(pezzi), m);
    o.name = 'maniche';
    o.frustumCulled = false;
    o.castShadow = true;
    return o;
  }

  /** Maniche a vento: si alzano e si piegano con il vento vero. Ognuna ha posto e grandezza. */
  maniche(posti: readonly (readonly [number, number, number, number?])[]): void {
    this.gruppo.add(this.stoffa(posti.map(([x, y, z, scala = 1]) => new THREE.Vector4(x, y, z, scala))));
    for (const [x, y, z, scala = 1] of posti) this.ostacoli.push({ forma: 'cilindro', x, y: y + 3.5 * scala, z, raggio: 0.12, mezzaAltezza: 3.5 * scala });
  }

  /** Muove le maniche a vento: ognuna sente il vento e, se è vicina, l'aria del rotore (`raso`). */
  aggiorna(vento: THREE.Vector3, tempo: number, raso: ((x: number, z: number) => THREE.Vector2) | null): void {
    this.posti.forEach((posto, i) => {
      const qui = raso?.(posto.x, posto.z);
      const [vx, vz] = [vento.x + (qui?.x ?? 0) * 0.7, vento.z + (qui?.y ?? 0) * 0.7];
      const forza = Math.hypot(vx, vz);
      const teso = Math.min(1, forza / 9);
      const gira = this.versi[i]!;
      // la direzione cambia piano: la stoffa ha un peso
      gira.x += (vx / Math.max(0.1, forza) - gira.x) * 0.08;
      gira.y += (-vz / Math.max(0.1, forza) - gira.y) * 0.08;
      const lungo = Math.hypot(gira.x, gira.y) || 1;
      gira.x /= lungo;
      gira.y /= lungo;
      // ogni anello è attaccato alla fine di quello prima: posto e angolo si sommano
      let [x, y, angolo] = [0.1, 6.8, 0];
      for (let k = 0; k < PALO; k++) {
        angolo += -(1 - teso) * (k === 0 ? 1.15 : 0.1) + Math.sin(tempo * (2 + Math.min(forza, 14) * 0.5) - k * 0.9 + i) * 0.1 * Math.min(1, forza / 3);
        this.pieghe[i * (PALO + 1) + k]!.set(x, y, Math.cos(angolo), Math.sin(angolo));
        x += Math.cos(angolo) * 0.72;
        y += Math.sin(angolo) * 0.72;
      }
    });
  }
}
