import * as THREE from 'three/webgpu';
import { abs, color, float, floor, fract, hash, max, mix, mx_noise_float, normalLocal, normalMap, positionLocal, positionWorld, cameraPosition, smoothstep, step, texture, uniform, vec2, vec3 } from 'three/tsl';
import { CONFIG } from '../config';
import { scarica } from '../core/errori';
import type { Ostacolo } from '../physics/mondo';
import type { Albero } from './mappaSuolo';
import { MaterialeOpaco } from './opaco';
import type { Rilievo } from './rilievo';

type Nodo = ReturnType<typeof float>;

/** Piazzola: posizione, quota del cemento e raggio. */
export interface Piazzola {
  nome: string;
  x: number;
  z: number;
  quota: number;
  raggio: number;
}

/** Quota del cemento delle piazzole sopra il terreno, in metri. */
const ALTO_PIAZZOLA = 0.35;
const RAGGIO_PIAZZOLA = 13;

/** Campo di volo e tutto ciò che sporge dal terreno: piazzole, hangar, manica a vento, cisterna, alberi. */
export class Campo {
  readonly gruppo = new THREE.Group();
  readonly ostacoli: Ostacolo[] = [];
  readonly piazzole: Piazzola[] = [];
  private readonly manica = new THREE.Group();
  private readonly anelli: THREE.Object3D[] = [];
  private readonly alberi: { vicini: THREE.InstancedMesh; lontani: THREE.InstancedMesh; dati: Albero[]; matrici: THREE.Matrix4[] }[] = [];

  private constructor(rilievo: Rilievo, alberi: Albero[], private readonly mappe: THREE.Texture[]) {
    const p = CONFIG.piazzale;
    // il cemento sporge di pochi centimetri: è una scatola anche per la fisica
    const cemento = this.cemento();
    const piano = new THREE.Mesh(new THREE.PlaneGeometry(p.lunghezza, p.larghezza).rotateX(-Math.PI / 2).translate(0, p.sporge, 0), cemento);
    const bordo = new THREE.Mesh(new THREE.BoxGeometry(p.lunghezza, 1, p.larghezza).translate(0, p.sporge - 0.504, 0), new THREE.MeshStandardMaterial({ color: 0x6d6a63, roughness: 0.95 }));
    piano.receiveShadow = bordo.receiveShadow = true;
    piano.name = 'piazzale';
    this.gruppo.add(bordo, piano);
    this.ostacoli.push({ forma: 'scatola', x: 0, y: p.sporge - 0.5, z: 0, mezzi: [p.lunghezza / 2, 0.5, p.larghezza / 2] });

    for (const s of rilievo.spianate) {
      const suolo = rilievo.altezza(s.x, s.z);
      const quota = suolo + ALTO_PIAZZOLA;
      const m = new THREE.Mesh(new THREE.CylinderGeometry(RAGGIO_PIAZZOLA, RAGGIO_PIAZZOLA + 0.3, 1.2, 64).translate(0, -0.6, 0), this.piazzola());
      m.position.set(s.x, quota, s.z);
      m.receiveShadow = true;
      this.gruppo.add(m);
      this.ostacoli.push({ forma: 'cilindro', x: s.x, y: quota - 0.6, z: s.z, raggio: RAGGIO_PIAZZOLA, mezzaAltezza: 0.6 });
      this.piazzole.push({ nome: s.nome, x: s.x, z: s.z, quota, raggio: RAGGIO_PIAZZOLA });
      this.manicaAVento(s.x + 19, rilievo.altezza(s.x + 19, s.z - 12), s.z - 12, 0.7);
    }
    this.hangar(-34, -66);
    this.hangar(6, -66);
    this.cisterna(58, -56);
    this.manicaAVento(-84, 0, 30, 1);
    this.pianta(alberi);
  }

  static async crea(rilievo: Rilievo, alberi: Albero[]): Promise<Campo> {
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
    return new Campo(rilievo, alberi, mappe);
  }

  /** Cemento a lastre con fughe, macchie e segnaletica dipinta. */
  private cemento(): THREE.MeshStandardNodeMaterial {
    const p = CONFIG.piazzale;
    const [colore, normali, ruvidita] = this.mappe;
    const suolo = positionWorld.xz;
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

  /** Piazzola rotonda con la H. */
  private piazzola(): THREE.MeshStandardNodeMaterial {
    const [colore, , ruvidita] = this.mappe;
    const m = new MaterialeOpaco();
    m.riflesso = 0.35;
    const p = positionLocal.xz;
    const r = p.length();
    const uv = p.div(CONFIG.piazzale.texture);
    const riga = (d: Nodo, larga: number): Nodo => smoothstep(larga / 2 - 0.03, larga / 2 + 0.03, abs(d)).oneMinus() as Nodo;
    const cerchio = riga(r.sub(9.5) as Nodo, 0.45);
    const aste = riga(abs(p.x).sub(1.9) as Nodo, 0.8).mul(step(abs(p.y), 3.4));
    const tratto = riga(p.y as Nodo, 0.8).mul(step(abs(p.x), 1.9));
    const segni = max(cerchio, max(aste, tratto)).mul(step(0.5, normalLocal.y)).mul(texture(ruvidita!, uv.mul(0.4)).g.mul(0.5).add(0.55).clamp());
    m.colorNode = mix(texture(colore!, uv).rgb.mul(1.5), color(0xe8e4d8), segni);
    m.roughness = 0.9;
    return m;
  }

  /** Lamiera ondulata con un po' di sporco sotto. */
  private lamiera(tinta: number): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 0.25, roughness: 0.55 });
    const lungo = mix(positionLocal.x, positionLocal.z, step(0.7, abs(normalLocal.x)));
    const onda = lungo.mul(9).sin().mul(0.5).add(0.5);
    const macchie = mx_noise_float(positionLocal.mul(vec3(0.6, 0.18, 0.6))).mul(0.12);
    m.colorNode = color(tinta).mul(onda.mul(0.16).add(0.86)).mul(macchie.add(1)).mul(smoothstep(0, 1.6, positionLocal.y).mul(0.3).add(0.7));
    return m;
  }

  private hangar(x: number, z: number): void {
    const [l, a, p] = [30, 8.5, 26];
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const forma = new THREE.Shape().moveTo(-l / 2, 0).lineTo(-l / 2, a * 0.62);
    forma.absellipse(0, a * 0.62, l / 2, a * 0.42, Math.PI, 0, true);
    forma.lineTo(l / 2, 0).closePath();
    const corpo = new THREE.Mesh(new THREE.ExtrudeGeometry(forma, { depth: p, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -p / 2), this.lamiera(0xa9b0a8));
    const porte = new THREE.Mesh(new THREE.BoxGeometry(l * 0.78, a * 0.7, 0.25).translate(0, a * 0.35, p / 2), this.lamiera(0x55646b));
    const guide = new THREE.MeshStandardMaterial({ color: 0x2f3437, roughness: 0.7 });
    const telai = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, a * 0.7, 0.4), guide, 5);
    for (let i = 0; i < 5; i++) telai.setMatrixAt(i, new THREE.Matrix4().makeTranslation((i / 4 - 0.5) * l * 0.78, a * 0.35, p / 2 + 0.05));
    const trave = new THREE.Mesh(new THREE.BoxGeometry(l * 0.82, 0.45, 0.6).translate(0, a * 0.71, p / 2 + 0.1), guide);
    const base = new THREE.Mesh(new THREE.BoxGeometry(l + 0.6, 0.5, p + 0.6).translate(0, 0, 0), new THREE.MeshStandardMaterial({ color: 0x8a867c, roughness: 0.95 }));
    for (const m of [corpo, porte, telai, trave, base]) {
      // porte, telai e base fanno ombra solo sull'hangar stesso: basta quella del corpo
      m.castShadow = m === corpo;
      m.receiveShadow = true;
      g.add(m);
    }
    this.gruppo.add(g);
    this.ostacoli.push({ forma: 'scatola', x, y: a * 0.5, z, mezzi: [l / 2, a * 0.5, p / 2] });
  }

  private cisterna(x: number, z: number): void {
    const g = new THREE.Group();
    g.position.set(x, 0, z);
    const bianco = this.lamiera(0xd8d6cc);
    const scuro = new THREE.MeshStandardMaterial({ color: 0x3a4145, roughness: 0.6, metalness: 0.3 });
    const pezzi: [THREE.BufferGeometry, THREE.Material][] = [
      [new THREE.CapsuleGeometry(1.5, 6, 8, 28).rotateZ(Math.PI / 2).translate(0, 2.4, 0), bianco],
      [new THREE.BoxGeometry(0.4, 1.3, 2.4).translate(-2.4, 0.65, 0), scuro],
      [new THREE.BoxGeometry(0.4, 1.3, 2.4).translate(2.4, 0.65, 0), scuro],
      [new THREE.BoxGeometry(11, 0.3, 5).translate(0, 0.1, 0), new THREE.MeshStandardMaterial({ color: 0x8a867c, roughness: 0.95 })],
      [new THREE.BoxGeometry(1.1, 1.7, 0.7).translate(4.7, 1, 1.6), new THREE.MeshStandardMaterial({ color: 0xb5382a, roughness: 0.55 })],
    ];
    for (const [geo, mat] of pezzi) {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = m.receiveShadow = true;
      g.add(m);
    }
    this.gruppo.add(g);
    this.ostacoli.push({ forma: 'scatola', x, y: 2, z, mezzi: [5, 2, 1.7] });
  }

  private readonly tela = this.stoffa();

  private stoffa(): THREE.MeshStandardNodeMaterial {
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.85 });
    m.colorNode = mix(color(0xe2541b), color(0xf1ede2), step(0.5, uniform(0).onObjectUpdate(({ object }) => (object!.userData.banda as number) % 2)));
    return m;
  }

  /** Manica a vento: cinque anelli di stoffa che si alzano e si piegano con il vento vero. */
  private manicaAVento(x: number, y: number, z: number, scala: number): void {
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

  private pianta(alberi: Albero[]): void {
    const tronco = new THREE.Color(0x4a3a2a);
    const geometria = (tipo: 0 | 1, vicino: boolean): THREE.BufferGeometry => {
      const parti: [THREE.BufferGeometry, number][] = [];
      const s = (i: number) => Math.abs(Math.sin(i * 127.1 + 311.7) * 43758.5) % 1;
      const chioma = (r: [number, number, number], y: number, x: number, z: number, dettaglio: number, seme: number) => {
        const g = new THREE.IcosahedronGeometry(1, dettaglio);
        const p = g.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          const v = new THREE.Vector3().fromBufferAttribute(p, i);
          const k = 1 + 0.2 * Math.sin(v.x * 5 + seme) * Math.cos(v.y * 4.3 + seme * 2) + 0.14 * Math.sin(v.z * 7.7 + seme * 3);
          p.setXYZ(i, v.x * r[0] * k + x, v.y * r[1] * k + y, v.z * r[2] * k + z);
        }
        g.computeVertexNormals();
        parti.push([g, 1]);
      };
      if (tipo === 0) {
        parti.push([new THREE.CylinderGeometry(0.016, 0.022, 0.12, 5).translate(0, 0.05, 0).toNonIndexed(), 0]);
        const g = new THREE.LatheGeometry([[0, 0.05], [0.062, 0.1], [0.088, 0.24], [0.083, 0.45], [0.06, 0.7], [0.028, 0.9], [0, 1]].filter((_, i) => vicino || i % 2 === 0).map(([a, b]) => new THREE.Vector2(a, b)), vicino ? 9 : 5).toNonIndexed();
        g.computeVertexNormals();
        parti.push([g, 1]);
      } else {
        parti.push([new THREE.CylinderGeometry(0.028, 0.045, 0.42, 6).translate(0, 0.2, 0).toNonIndexed(), 0]);
        if (vicino) {
          chioma([0.38, 0.29, 0.36], 0.62, 0, 0, 2, 1);
          chioma([0.27, 0.22, 0.27], 0.5, 0.24, 0.12, 1, 5);
          chioma([0.25, 0.2, 0.25], 0.52, -0.22, -0.15, 1, 9);
        } else chioma([0.46, 0.34, 0.44], 0.6, 0, 0, 0, 1);
      }
      // un'unica geometria, con il colore di tronco e foglie nei vertici
      const quanti = parti.reduce((t, [g]) => t + g.getAttribute('position').count, 0);
      const [pos, nor, tinta] = [new Float32Array(quanti * 3), new Float32Array(quanti * 3), new Float32Array(quanti * 3)];
      let k = 0;
      for (const [g, foglia] of parti) {
        const p = g.getAttribute('position');
        const n = g.getAttribute('normal');
        for (let i = 0; i < p.count; i++, k++) {
          pos.set([p.getX(i), p.getY(i), p.getZ(i)], k * 3);
          nor.set([n.getX(i), n.getY(i), n.getZ(i)], k * 3);
          // sotto la chioma arriva meno luce
          const ombra = foglia ? 0.45 + 0.65 * THREE.MathUtils.smoothstep(p.getY(i), 0.2, 0.85) + 0.12 * (s(k) - 0.5) : 1;
          const c = foglia ? new THREE.Color(tipo === 0 ? 0x2c4021 : 0x47602a) : tronco;
          tinta.set([c.r * ombra, c.g * ombra, c.b * ombra], k * 3);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(tinta, 3));
      return g;
    };
    for (const tipo of [0, 1] as const) {
      const dati = alberi.filter((a) => a.tipo === tipo);
      const m = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.95 });
      const crea = (vicino: boolean): THREE.InstancedMesh => {
        const mesh = new THREE.InstancedMesh(geometria(tipo, vicino), m, dati.length);
        mesh.castShadow = vicino;
        mesh.receiveShadow = vicino;
        mesh.frustumCulled = false;
        mesh.name = `${tipo === 0 ? 'cipressi' : 'querce'}${vicino ? '' : ' lontani'}`;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.gruppo.add(mesh);
        return mesh;
      };
      const [vicini, lontani] = [crea(true), crea(false)];
      const matrici = dati.map((a) => new THREE.Matrix4().compose(new THREE.Vector3(a.x, a.y - 0.15, a.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a.giro), new THREE.Vector3().setScalar(a.altezza)));
      this.alberi.push({ vicini, lontani, dati, matrici });
      for (const a of dati) {
        const raggio = tipo === 0 ? 0.07 * a.altezza : 0.32 * a.altezza;
        this.ostacoli.push({ forma: 'cilindro', x: a.x, y: a.y + a.altezza * 0.5, z: a.z, raggio, mezzaAltezza: a.altezza * 0.47 });
      }
    }
  }

  /** Muove le maniche a vento e sceglie gli alberi da disegnare. */
  aggiorna(camera: THREE.PerspectiveCamera, vento: THREE.Vector3, tempo: number, ombre: THREE.Vector3): void {
    const forza = Math.hypot(vento.x, vento.z);
    const teso = Math.min(1, forza / 9);
    for (const [i, a] of this.anelli.entries()) {
      const k = i % 5;
      const onda = Math.sin(tempo * (2 + forza * 0.5) - k * 0.9 + i) * 0.1 * Math.min(1, forza / 3);
      if (k === 0) a.parent!.rotation.y = Math.atan2(-vento.z, vento.x);
      a.rotation.z = -(1 - teso) * (k === 0 ? 1.15 : 0.1) + onda;
    }
    const vista = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const palla = new THREE.Sphere();
    const vicino = CONFIG.ombre.area * 0.75;
    const { x, y, z } = camera.position;
    for (const { vicini, lontani, dati, matrici } of this.alberi) {
      let n = 0;
      let l = 0;
      for (const [i, a] of dati.entries()) {
        palla.center.set(a.x, a.y + a.altezza / 2, a.z);
        palla.radius = a.altezza * 0.65;
        // quelli fuori dallo schermo ma vicini servono ancora per la loro ombra
        const daOmbra = Math.abs(a.x - ombre.x) < vicino && Math.abs(a.z - ombre.z) < vicino;
        if (!daOmbra && !vista.intersectsSphere(palla)) continue;
        if (daOmbra || (a.x - x) ** 2 + (a.y - y) ** 2 + (a.z - z) ** 2 < CONFIG.terreno.alberiVicini ** 2) vicini.setMatrixAt(n++, matrici[i]!);
        else lontani.setMatrixAt(l++, matrici[i]!);
      }
      for (const [mesh, quanti] of [[vicini, n], [lontani, l]] as const) {
        mesh.count = quanti;
        mesh.visible = quanti > 0;
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
}
