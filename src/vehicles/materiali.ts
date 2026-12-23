import * as THREE from 'three/webgpu';
import { attribute, color, faceDirection, float, max, mix, modelScale, normalMap, normalWorld, output, positionLocal, positionView, positionViewDirection, normalView, reflectVector, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { CONFIG } from '../config';
import { caso } from '../physics/numeri';
import { MaterialeOpaco } from '../world/opaco';

/** Valori che cambiano durante il gioco, condivisi da tutti i materiali di un elicottero. */
export class Stato {
  /** Direzione "alto" dell'elicottero nel mondo. */
  readonly su = uniform(new THREE.Vector3(0, 1, 0));
  /** Polvere e acqua accumulate, da 0 a 1 (le useranno sabbia e pioggia). */
  readonly polvere = uniform(0);
  readonly bagnato = uniform(0);
  /** Dall'abitacolo si guarda con gli occhi del pilota: il suo busto, più vicino di così (metri), non si disegna. */
  readonly busto = uniform(0);
  /** Spostamento, in metri, di mani e piedi dei piloti: cloche, collettivo, pedale destro e sinistro. */
  readonly arti = [0, 1, 2, 3].map(() => uniform(new THREE.Vector3())) as [Vettore, Vettore, Vettore, Vettore];
}
const vettore = () => uniform(new THREE.Vector3());
type Vettore = ReturnType<typeof vettore>;

/** Graffi sottilissimi e grana della vernice, ripetuti: R = graffi, G = grana. */
function graffi(): THREE.DataTexture {
  const n = 512;
  const g = new Float32Array(n * n);
  const s = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) g[i] = caso(i, 401);
  for (let k = 0; k < 190; k++) {
    let x = caso(k, 402) * n;
    let y = caso(k, 403) * n;
    // quasi tutti i graffi seguono la stessa direzione: quella di marcia e delle pulizie
    let a = (caso(k, 404) - 0.5) * (caso(k, 405) < 0.7 ? 0.5 : 6);
    const lungo = 20 + 150 * caso(k, 406) ** 2;
    const forza = 0.25 + 0.75 * caso(k, 407);
    for (let t = 0; t < lungo; t++) {
      const i = (Math.floor(y + n) % n) * n + (Math.floor(x + n) % n);
      s[i] = Math.max(s[i]!, forza * Math.min(1, (lungo - t) / 12, t / 8));
      x = (x + Math.cos(a) + n) % n;
      y = (y + Math.sin(a) + n) % n;
      a += (caso(k * 997 + t, 408) - 0.5) * 0.05;
    }
  }
  const dati = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const media = (g[i]! + g[y * n + ((x + 1) % n)]! + g[((y + 1) % n) * n + x]! + g[((y + 1) % n) * n + ((x + 1) % n)]!) / 4;
      dati.set([s[i]! * 255, media * 255, 0, 255], i * 4);
    }
  const t = new THREE.DataTexture(dati, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}
let trama: THREE.DataTexture | null = null;

/** Rilievo compresso: R e G = inclinazione. */
const rilievo = (campione: { rg: THREE.Node<'vec2'> }, forza: number) => {
  const xy = vec2(campione.rg).mul(2).sub(1);
  const z = max(float(1).sub(xy.dot(xy)), 0.05).sqrt();
  return normalMap(vec4(vec3(xy, z).mul(0.5).add(0.5), 1), vec2(forza, forza));
};

/**
 * Vernice opaca, cabina e abitacolo.
 * colore = disegno originale; rilievo = pannelli e rivetti (blu = ruvidità); maschera (seconda mappa) = ombre di contatto, spigoli, sporco.
 */
function vernice(m: THREE.MeshStandardMaterial, stato: Stato, dentro: boolean): THREE.Material {
  const c = CONFIG.aspetto;
  const v = new MaterialeOpaco();
  v.name = m.name;
  v.side = m.side;
  v.riflesso = dentro ? 0.6 : c.riflesso;
  trama ??= graffi();
  const maschera = texture(m.aoMap!, uv(1));
  const ombra = maschera.r;
  const dettaglio = texture(m.normalMap!, uv());
  const segni = texture(trama, uv().mul(dentro ? 9 : 14));
  const base = texture(m.map!, uv()).rgb;
  const grana = segni.g.sub(0.5);
  const usura = maschera.g.mul(c.usura);
  const sporco = maschera.b.mul(c.sporco);

  let col = base.mul(!dentro ? c.tinta : m.name === 'abitacolo' ? c.tintaAbitacolo : 1).mul(grana.mul(0.09).add(1)).add(segni.r.mul(0.022));
  col = mix(col, color(0x9a9d97), usura.mul(0.6));
  col = mix(col, col.mul(vec3(0.42, 0.38, 0.33)), sporco);
  // le fessure restano scure anche al sole
  col = col.mul(mix(float(0.62), float(1), smoothstep(0, 0.75, ombra)));
  // sabbia: si posa soprattutto sulle superfici rivolte in alto e negli angoli
  const inAlto = normalWorld.dot(stato.su).mul(0.5).add(0.5);
  const sabbia = stato.polvere.mul(smoothstep(0.35, 1.1, inAlto.add(ombra.oneMinus().mul(0.5)).add(grana.mul(0.8)))).mul(0.85);
  col = mix(col, color(0xb39a70), sabbia);
  col = col.mul(mix(float(1), float(0.62), stato.bagnato));
  v.colorNode = vec4(col, 1);
  const ruvida = dettaglio.b.add(segni.r.mul(0.12)).add(grana.mul(0.1)).sub(usura.mul(0.22)).add(sporco.mul(0.12)).add(sabbia.mul(0.2));
  v.roughnessNode = mix(ruvida, float(0.18), stato.bagnato.mul(0.85)).clamp(0.12, 1);
  v.metalnessNode = float(0);
  v.normalNode = rilievo(dettaglio, dentro ? 0.8 : c.rilievo);
  // nella cabina la luce del cielo entra solo dalle aperture
  const rimbalzo = smoothstep(-0.7, 0.45, normalWorld.y).oneMinus().mul(c.rimbalzo).add(1);
  v.aoNode = ombra.mul(m.name === 'cabina' ? c.luceCabina : m.name === 'abitacolo' ? c.luceAbitacolo : rimbalzo);
  return v;
}

/** Vetro: lascia vedere dietro, si scurisce poco e riflette il cielo, soprattutto di sbieco. */
function vetro(m: THREE.Material): THREE.Material {
  const c = CONFIG.aspetto;
  const v = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  // una lastra sola: disegnare prima il retro e poi il fronte costerebbe il doppio senza cambiare nulla
  v.forceSinglePass = true;
  v.name = m.name;
  const sbieco = normalView.dot(positionViewDirection).abs().clamp(0, 1).oneMinus();
  const fresnel = sbieco.pow(5);
  // da dentro il riflesso del cielo è molto più debole: la cabina è scura
  const fuori = smoothstep(-0.1, 0.1, faceDirection).mul(0.75).add(0.25);
  v.metalnessNode = float(1);
  v.colorNode = vec4(vec3(c.vetroRiflesso).mul(fuori), 1);
  v.roughnessNode = float(0.035);
  v.opacityNode = mix(float(c.vetroScuro), float(0.92), fresnel.mul(fuori));
  // il riflesso si somma per intero a ciò che c'è dietro, che viene solo scurito
  // guardando in giù riflette la terra, molto più scura dell'orizzonte
  const terra = mix(vec3(0.3, 0.29, 0.25), vec3(1), smoothstep(-0.22, 0.04, reflectVector.y));
  // il sole riflesso è più luminoso di quanto l'immagine possa contenere: senza un tetto lascia puntini neri
  v.outputNode = vec4(output.rgb.mul(terra).min(60), output.a);
  v.blending = THREE.CustomBlending;
  v.blendSrc = THREE.OneFactor;
  v.blendDst = THREE.OneMinusSrcAlphaFactor;
  v.blendSrcAlpha = THREE.OneFactor;
  v.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  return v;
}

/** Piloti: mani e piedi seguono i comandi spostando i vertici secondo il loro peso. */
function pilota(m: THREE.MeshStandardMaterial, stato: Stato): THREE.Material {
  const v = new THREE.MeshStandardNodeMaterial({ map: m.map, side: THREE.FrontSide });
  v.name = m.name;
  const p = attribute('_pesi', 'vec4');
  const [a, b, c, d] = stato.arti;
  // la geometria è compressa: un'unità dei vertici non è un metro
  v.positionNode = positionLocal.add(a.mul(p.x).add(b.mul(p.y)).add(c.mul(p.z)).add(d.mul(p.w)).div(modelScale));
  v.maskNode = positionView.length().greaterThan(stato.busto);
  const orm = texture(m.roughnessMap!, uv());
  v.colorNode = texture(m.map!, uv()).rgb.mul(mix(float(0.55), float(1), orm.r));
  v.roughnessNode = orm.g;
  v.metalnessNode = float(0);
  v.aoNode = orm.r;
  v.normalNode = normalMap(texture(m.normalMap!, uv()));
  return v;
}

/** Sostituisce i materiali del file con quelli del gioco, riconoscendoli dal nome. Gli altri restano com'erano. */
export function materiale(m: THREE.Material, stato: Stato): THREE.Material {
  const s = m as THREE.MeshStandardMaterial;
  for (const t of [s.map, s.normalMap, s.aoMap]) if (t) t.anisotropy = 8;
  switch (m.name) {
    case 'vernice':
      return vernice(s, stato, false);
    case 'cabina':
    case 'abitacolo':
      return vernice(s, stato, true);
    case 'vetro':
      return vetro(m);
    case 'pilota':
      return pilota(s, stato);
    case 'accessori':
      return new THREE.MeshStandardNodeMaterial({ name: m.name, map: s.map, roughnessMap: s.roughnessMap, metalnessMap: s.metalnessMap, roughness: 1, metalness: 1, side: THREE.FrontSide });
    default:
      return m;
  }
}
