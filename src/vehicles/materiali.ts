import * as THREE from 'three/webgpu';
import { attribute, color, faceDirection, float, Fn, hash, If, int, max, mix, modelScale, modelViewMatrix, normalMap, normalWorld, output, positionLocal, positionView, positionViewDirection, positionWorld, normalView, reflectVector, select, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { CONFIG } from '../config';
import { caso } from '../physics/numeri';
import { luce } from '../world/luce';
import { MaterialeOpaco } from '../world/opaco';
import type { IdElicottero } from './dati';

/** Valori che cambiano durante il gioco, condivisi da tutti i materiali di un elicottero. */
export class Stato {
  static arti(): Stato['arti'] {
    return [0, 1, 2, 3].map(() => uniform(new THREE.Vector3())) as Stato['arti'];
  }

  /** Direzione "alto" dell'elicottero nel mondo. */
  readonly su = uniform(new THREE.Vector3(0, 1, 0));
  /** Polvere e acqua accumulate, da 0 a 1 (le useranno sabbia e pioggia). */
  readonly polvere = uniform(0);
  readonly bagnato = uniform(0);
  /** Secondi, per le gocce che scivolano sui vetri. */
  readonly tempo = uniform(0);
  /** Dall'abitacolo si guarda con gli occhi del pilota: collo e petto, più vicini di così (metri), si scostano. */
  readonly busto = uniform(0);
  /** Spostamento, in metri, di mani e piedi dei piloti: cloche, collettivo, pedale destro e sinistro. */
  readonly arti: [Vettore, Vettore, Vettore, Vettore] = Stato.arti();
  /** Luci del vano di carico, da 0 a 1, e passaggio dal mondo all'elicottero per sapere dove sono. */
  readonly vano = uniform(0);
  readonly inverso = uniform(new THREE.Matrix4());

  constructor(readonly id: IdElicottero) {}

  /** Il vano del Chinook è illuminato da due file di lampade sul soffitto. */
  get plafoniere(): boolean {
    return this.id === 'ch47';
  }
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
  const vano = m.name === 'cabina' || m.name === 'fodera';
  const plancia = m.name === 'plancia';
  const abitacolo = m.name === 'abitacolo' || plancia;
  const c = CONFIG.aspetto;
  const v = new MaterialeOpaco();
  v.name = m.name;
  v.side = m.side;
  v.riflesso = dentro ? 0.6 : m.name === 'pale' ? 0.12 : c.riflesso;
  trama ??= graffi();
  const maschera = texture(m.aoMap!, uv(1));
  const ombra = maschera.r;
  const dettaglio = texture(m.normalMap!, uv());
  const segni = texture(trama, uv().mul(dentro ? 9 : 14));
  const base = texture(m.map!, uv()).rgb;
  const grana = segni.g.sub(0.5);
  const usura = maschera.g.mul(c.usura);
  const sporco = maschera.b.mul(c.sporco);

  const stoffa = m.name === 'abitacolo' && stato.id === 'seahawk' ? tessuto(stato, base) : base;
  let col = stoffa.mul(m.name === 'pale' ? c.tintaPale : !dentro ? c.tinta[stato.id] : plancia ? c.tintaPlancia : abitacolo ? c.tintaAbitacolo : 1).mul(grana.mul(0.09).add(1)).add(segni.r.mul(0.022));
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
  const rimbalzo = smoothstep(-0.7, 0.45, normalWorld.y).oneMinus().mul(c.rimbalzo[stato.id]).add(1).mul(m.name === 'pale' ? 1 : c.luceCielo[stato.id]);
  v.aoNode = ombra.mul(vano ? c.luceCabina : abitacolo ? c.luceAbitacolo : rimbalzo);
  // la parete tra vano e posto di pilotaggio è fatta con i pezzi dell'abitacolo
  if ((vano || m.name === 'abitacolo') && stato.plafoniere) v.emissiveNode = luceVano(stato, col, ombra);
  return v;
}

/** Prima e ultima plafoniera del Chinook: altezza e posto lungo la fusoliera; a destra e a sinistra distano `x` dal centro. */
const PLAFONIERE = { x: 0.465, da: [1.158, -3.51], a: [0.945, 2.19] } as const;

/** 1 dentro il vano di carico del Chinook, 0 fuori. */
function nelVano(p: Tre): THREE.Node<'float'> {
  return smoothstep(1.32, 1.37, p.x.abs()).oneMinus().mul(smoothstep(-1.2, -1.14, p.y)).mul(smoothstep(1.24, 1.34, p.y).oneMinus()).mul(smoothstep(-5.36, -5.32, p.z)).mul(smoothstep(4.4, 7.5, p.z).oneMinus());
}

/** Luce delle plafoniere su una superficie del vano: calcolata, senza lampade vere che costerebbero a tutta la scena. */
function luceVano(stato: Stato, colore: Tre, ombra: THREE.Node<'float'>): Tre {
  const p = stato.inverso.mul(vec4(positionWorld, 1)).xyz;
  const n = stato.inverso.mul(vec4(normalWorld, 0)).xyz;
  const { x, da, a } = PLAFONIERE;
  const z = p.z.clamp(da[1], a[1]);
  const lampada = vec3(p.x.clamp(-x, x), mix(float(da[0]), float(a[0]), z.sub(da[1]).div(a[1] - da[1])), z);
  const verso = lampada.sub(p);
  const d = max(verso.length(), 0.05);
  // una fila di lampade illumina come una linea: la luce cala con la distanza, non col suo quadrato
  const diretta = n.dot(verso.div(d)).mul(0.5).add(0.5).pow(1.6).div(d.add(0.45));
  // vicino al soffitto si distinguono le macchie di luce delle singole lampade
  const passo = (a[1] - da[1]) / 5;
  const macchie = p.z.sub(da[1]).mul((2 * Math.PI) / passo).cos().mul(0.4).mul(smoothstep(0.1, 0.9, d).oneMinus()).add(1);
  return colore.mul(vec3(1, 0.9, 0.74)).mul(diretta).mul(macchie).mul(nelVano(p)).mul(ombra).mul(stato.vano).mul(CONFIG.luci.vano);
}
type Tre = THREE.Node<'vec3'>;

/** Dove stanno i sedili dei piloti del Seahawk: metà distanza tra i due, mezza misura e centro, in metri. */
const SEDILI = { x: 0.5, mezzo: [0.27, 0.62, 0.42], centro: [0, -0.12, -2.5] } as const;

/** Stoffa dei sedili: il disegno originale è sfocato da meno di mezzo metro, qui da vicino si aggiungono i fili della trama. */
function tessuto(stato: Stato, base: Tre): Tre {
  return Fn(() => {
    const col = base.toVar();
    const d = positionView.length();
    const p = stato.inverso.mul(vec4(positionWorld, 1)).xyz.toVar();
    const dal = vec3(p.x.abs().sub(SEDILI.x), p.y.sub(SEDILI.centro[1]), p.z.sub(SEDILI.centro[2])).abs();
    If(d.lessThan(1.1).and(dal.x.lessThan(SEDILI.mezzo[0])).and(dal.y.lessThan(SEDILI.mezzo[1])).and(dal.z.lessThan(SEDILI.mezzo[2])), () => {
      const n = stato.inverso.mul(vec4(normalWorld, 0)).xyz.abs();
      const q = select(n.y.greaterThan(max(n.x, n.z)), p.xz, select(n.x.greaterThan(n.z), p.zy, p.xy)).mul(1 / CONFIG.aspetto.filo).toVar();
      // tela: un filo sopra e uno sotto, a turno; ognuno è tondo, chiaro al centro e scuro dove passa sotto
      const cella = q.floor();
      const o = q.fract().sub(0.5).toVar();
      const sopra = cella.x.add(cella.y).mod(2).abs().greaterThan(0.5);
      const lungo = select(sopra, o.x, o.y);
      const largo = select(sopra, o.y, o.x);
      const filo = largo.mul(Math.PI).cos().mul(lungo.mul(Math.PI).cos().mul(0.45).add(0.55));
      // le righe chiare e scure del disegno si fanno più nette, come fili di due colori
      const l = base.dot(vec3(0.3, 0.6, 0.1));
      const netto = base.mul(smoothstep(0.02, 0.2, l).mul(0.6).add(0.62));
      col.assign(mix(base, netto.mul(filo.mul(1.15).add(0.42)), smoothstep(1.1, 0.5, d)));
    });
    return col;
  })();
}

/**
 * Gocce sui vetri: ognuna è una piccola lente che mostra il mondo capovolto, chiara in basso e scura in alto.
 * Le piccole stanno ferme e si rinnovano, le grosse scivolano giù lasciando una scia.
 */
function gocceSulVetro(stato: Stato, vetro: THREE.Node<'vec4'>): THREE.Node<'vec4'> {
  return Fn(() => {
    const esce = vetro.toVar();
    const d = positionView.length();
    If(stato.bagnato.greaterThan(0.02).and(d.lessThan(14)), () => {
      const p = stato.inverso.mul(vec4(positionWorld, 1)).xyz.toVar();
      const n = stato.inverso.mul(vec4(normalWorld, 0)).xyz.abs().toVar();
      // sul parabrezza e ai lati le gocce scendono, sui vetri del tetto stanno ferme
      const q = select(n.y.greaterThan(0.85), p.xz, select(n.x.greaterThan(n.z), vec2(p.z, p.y), vec2(p.x, p.y))).toVar();
      const goccia = (metri: number, seme: number, scende: number) => {
        const colonna = q.x.div(metri).floor();
        const passo = hash(int(colonna.add(4000).mul(13).add(seme))) as unknown as THREE.Node<'float'>;
        const uv2 = vec2(q.x.div(metri), q.y.div(metri * (scende ? 2.6 : 1)).add(stato.tempo.mul(scende).mul(passo.add(0.35)))).toVar();
        const cella = uv2.floor().add(4000);
        const giro = scende ? float(0) : stato.tempo.mul(0.12).add(passo.mul(7)).floor();
        const caso = (k: number) => hash(int(cella.x.mul(73).add(cella.y.mul(977)).add(giro.mul(37)).add(k * 131 + seme))) as unknown as THREE.Node<'float'>;
        const grande = caso(1).mul(0.24).add(0.1);
        const centro = vec2(caso(2).mul(0.4).add(0.3), caso(3).mul(0.4).add(0.3));
        const o = uv2.fract().sub(centro).mul(scende ? vec2(1, 2.6) : vec2(1, 1)).div(grande).toVar();
        const c = smoothstep(1, 0.72, o.length()).mul(caso(4).lessThan(stato.bagnato.mul(0.48)).select(1, 0)).toVar();
        return { o, c };
      };
      const piccole = goccia(0.0085, 1, 0);
      const medie = goccia(0.021, 2, 0);
      const grosse = goccia(0.034, 3, 0.16);
      const vicine = smoothstep(14, 5, d);
      for (const [g, forza] of [[piccole, 0.55], [medie, 0.8], [grosse, 0.95]] as const) {
        const c = g.c.mul(forza).mul(vicine).toVar();
        // cielo capovolto dentro la goccia, bordo scuro, un puntino di luce
        const chiaro = smoothstep(0.75, -0.75, g.o.y).mul(0.75).add(0.12).mul(smoothstep(1.05, 0.6, g.o.length()).mul(0.6).add(0.4));
        const punto = smoothstep(0.24, 0.1, g.o.sub(vec2(-0.3, 0.38)).length());
        const dentro = luce.cielo.mul(chiaro.mul(0.85)).add(luce.diretta.mul(punto).mul(0.35));
        esce.assign(mix(esce, vec4(dentro, 1), c.mul(0.7)));
      }
    });
    return esce;
  })();
}

/** Vetro: lascia vedere dietro, si scurisce poco e riflette il cielo, soprattutto di sbieco. */
function vetro(m: THREE.Material, stato: Stato): THREE.Material {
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
  v.outputNode = gocceSulVetro(stato, vec4(output.rgb.mul(terra).min(60), output.a));
  v.blending = THREE.CustomBlending;
  v.blendSrc = THREE.OneFactor;
  v.blendDst = THREE.OneMinusSrcAlphaFactor;
  v.blendSrcAlpha = THREE.OneFactor;
  v.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  return v;
}

/** Colori dei vestiti, da cambiare al volo. */
export interface Abiti {
  giacca: THREE.UniformNode<'color', THREE.Color>;
  berretto: THREE.UniformNode<'color', THREE.Color>;
}

/** Piloti e altre persone: mani e piedi si muovono spostando i vertici secondo il loro peso. */
export function persona(m: THREE.MeshStandardMaterial, stato: Pick<Stato, 'arti' | 'busto'>, abiti?: Abiti): THREE.Material {
  const v = new THREE.MeshStandardNodeMaterial({ map: m.map, side: THREE.DoubleSide, shadowSide: THREE.BackSide });
  v.name = m.name;
  const p = attribute('_pesi', 'vec4');
  const [a, b, c, d] = stato.arti;
  // la geometria è compressa: un'unità dei vertici non è un metro
  // dal posto di pilotaggio gli occhi stanno quasi dentro il collo: ciò che è troppo vicino si scosta, senza buchi né tagli.
  // Le ombre hanno la telecamera lontana, sul sole: lì il corpo resta com'è
  v.positionNode = Fn(() => {
    const q = positionLocal.add(a.mul(p.x).add(b.mul(p.y)).add(c.mul(p.z)).add(d.mul(p.w)).div(modelScale)).toVar();
    const vista = modelViewMatrix.mul(vec4(q, 1)).xyz.toVar();
    const l = vista.length().max(0.02).toVar();
    const via = l.mul(stato.busto.div(l).pow(6).add(1).pow(1 / 6).sub(1)).toVar();
    const colonne = modelViewMatrix as unknown as { element(i: unknown): THREE.Node<'vec4'> };
    const asse = (i: number) => colonne.element(int(i)).xyz.dot(vista.div(l));
    return q.add(vec3(asse(0), asse(1), asse(2)).mul(via).div(modelScale.mul(modelScale)));
  })();
  const orm = texture(m.roughnessMap!, uv());
  let stoffa: Tre = texture(m.map!, uv()).rgb;
  if (abiti) {
    // nell'immagine la giacca è l'unica cosa azzurra e il berretto l'unica rossa: si ritingono conservando pieghe e ombre
    const blu = smoothstep(0.05, 0.14, stoffa.b.sub(stoffa.r));
    const rosso = smoothstep(0.26, 0.34, stoffa.r.sub(stoffa.g));
    stoffa = mix(mix(stoffa, abiti.giacca.mul(stoffa.b.div(0.37)), blu), abiti.berretto.mul(stoffa.r.div(0.51)), rosso);
  }
  v.colorNode = stoffa.mul(mix(float(0.55), float(1), orm.r)).mul(mix(float(0.06), float(1), smoothstep(-0.1, 0.1, faceDirection)));
  v.roughnessNode = orm.g;
  v.metalnessNode = float(0);
  v.aoNode = orm.r;
  v.normalNode = normalMap(texture(m.normalMap!, uv()));
  return v;
}

/** Metalli, gomme e tele dei pezzi aggiunti: tinta unita dalla tavolozza, ombre di contatto e spigoli lucidi cotti per ogni pezzo. */
function meccanica(m: THREE.MeshStandardMaterial, stato: Stato): THREE.Material {
  const c = CONFIG.aspetto;
  const v = new THREE.MeshStandardNodeMaterial({ side: THREE.FrontSide });
  v.name = m.name;
  trama ??= graffi();
  const maschera = texture(m.aoMap!, uv(1));
  const orm = texture(m.roughnessMap!, uv());
  const segni = texture(trama, uv(1).mul(22));
  const grana = segni.g.sub(0.5);
  const ombra = maschera.r;
  const usura = maschera.g.mul(c.usura);
  const sporco = maschera.b.mul(c.sporco);
  let col: Tre = texture(m.map!, uv()).rgb.mul(grana.mul(0.16).add(1));
  // sugli spigoli la vernice è andata via; la gomma e la tela no
  col = mix(col, vec3(0.42, 0.43, 0.42), usura.mul(0.55).mul(smoothstep(0.9, 0.6, orm.g)));
  col = mix(col, col.mul(vec3(0.42, 0.37, 0.31)), sporco);
  col = col.mul(mix(float(0.6), float(1), smoothstep(0, 0.75, ombra)));
  col = mix(col, color(0xb39a70), stato.polvere.mul(0.55));
  col = col.mul(mix(float(1), float(0.66), stato.bagnato));
  v.colorNode = vec4(col, 1);
  v.roughnessNode = mix(orm.g.add(grana.mul(0.16)).add(segni.r.mul(0.1)).add(sporco.mul(0.18)), float(0.2), stato.bagnato.mul(0.8)).clamp(0.12, 1);
  v.metalnessNode = orm.b.mul(sporco.mul(0.6).oneMinus());
  const rimbalzo: THREE.Node<'float'> = smoothstep(-0.7, 0.45, normalWorld.y).oneMinus().mul(c.rimbalzo[stato.id]).add(1);
  // cornici, lampade e tubi dentro il vano non ricevono la luce che rimbalza dal suolo
  v.aoNode = ombra.mul(stato.plafoniere ? mix(rimbalzo, float(c.luceCabina), nelVano(stato.inverso.mul(vec4(positionWorld, 1)).xyz)) : rimbalzo);
  if (stato.plafoniere) v.emissiveNode = luceVano(stato, col, ombra);
  return v;
}

/** Sostituisce i materiali del file con quelli del gioco, riconoscendoli dal nome. Gli altri restano com'erano. */
export function materiale(m: THREE.Material, stato: Stato): THREE.Material {
  const s = m as THREE.MeshStandardMaterial;
  for (const t of [s.map, s.normalMap, s.aoMap]) if (t) t.anisotropy = 8;
  switch (m.name) {
    case 'vernice':
    case 'pale':
      return vernice(s, stato, false);
    case 'cabina':
    case 'fodera':
    case 'abitacolo':
    case 'plancia':
      return vernice(s, stato, true);
    case 'vetro':
      return vetro(m, stato);
    case 'pilota':
      return persona(s, stato);
    case 'meccanica':
      return meccanica(s, stato);
    case 'accessori':
      return new THREE.MeshStandardNodeMaterial({ name: m.name, map: s.map, roughnessMap: s.roughnessMap, metalnessMap: s.metalnessMap, roughness: 1, metalness: 1, side: THREE.FrontSide });
    default:
      return m;
  }
}
