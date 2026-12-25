import * as THREE from 'three/webgpu';
import {
  attribute, cameraPosition, distance, float, Fn, If, max, mix, normalize, positionLocal, positionWorld, property, select, smoothstep, texture, transformNormalToView, uniform, uniformArray, varying, vec2, vec3,
} from 'three/tsl';
import { CONFIG } from '../config';
import { leggiImpronta } from '../fx/nuvola';
import { dalCentro, raso as soffiaRaso, scia } from '../fx/scia';
import { CRESTA, Onde, ONDE } from '../physics/onde';
import type { MondoAperto } from './genera';
import { luceFaro } from './faro';
import { LUOGHI } from './luoghi';
import { comprimi, piramideMinimi, Riquadri } from './riquadri';
import { immagine } from './terreno';

type Numero = THREE.Node<'float'>;
type Coppia = THREE.Node<'vec2'>;

/** Riquadri di 80 m con cui si sa dov'è mare e dove terra, fin dove arriva l'occhio. */
const ZONA = 80;

/**
 * Increspature ripetibili senza giunture: pendenza in rosso e verde, chiazze di schiuma in blu.
 * Le onde vanno verso la x crescente dell'immagine.
 */
function creaIncrespature(): THREE.DataTexture {
  const n = 256;
  let seme = 7;
  const caso = () => (seme = (seme * 16807) % 2147483647) / 2147483647;
  const dx = new Float32Array(n * n);
  const dz = new Float32Array(n * n);
  let energia = 0;
  for (let i = 0; i < 70; i++) {
    const lungo = 2 + caso() ** 1.6 * 26;
    const verso = (caso() - 0.5) * 2.6;
    const kx = Math.round(Math.cos(verso) * lungo);
    const kz = Math.round(Math.sin(verso) * lungo);
    const k = Math.hypot(kx, kz);
    if (k < 1.5) continue;
    const a = k ** -0.55;
    const fase = caso() * 6.283;
    energia += (a * a) / 2;
    // seno di una somma: basta calcolarlo una volta per colonna e una per riga
    const colonne = Array.from({ length: n }, (_, x) => [Math.sin((6.28318 * kx * x) / n + fase), Math.cos((6.28318 * kx * x) / n + fase)] as const);
    for (let z = 0; z < n; z++) {
      const [s, c] = [Math.sin((6.28318 * kz * z) / n), Math.cos((6.28318 * kz * z) / n)];
      for (let x = 0; x < n; x++) {
        const p = (colonne[x]![1] * c - colonne[x]![0] * s) * a;
        dx[z * n + x]! += (p * kx) / k;
        dz[z * n + x]! += (p * kz) / k;
      }
    }
  }
  // schiuma: bolle grandi e piccole, più fitte dove i bordi si toccano
  const punti = (celle: number) => Array.from({ length: celle * celle }, (_, i) => [((i % celle) + caso()) / celle, (Math.floor(i / celle) + caso()) / celle] as const);
  const bolle = [9, 22].map((celle) => ({ celle, p: punti(celle) }));
  const vicino = ({ celle, p }: (typeof bolle)[number], u: number, v: number) => {
    let [a, b] = [9, 9];
    const [cx, cy] = [Math.floor(u * celle), Math.floor(v * celle)];
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const [px, py] = p[((cy + j + celle) % celle) * celle + ((cx + i + celle) % celle)]!;
        const [ex, ey] = [Math.abs(px - u), Math.abs(py - v)];
        const d = Math.hypot(Math.min(ex, 1 - ex), Math.min(ey, 1 - ey)) * celle;
        if (d < a) (b = a), (a = d);
        else if (d < b) b = d;
      }
    }
    return b - a;
  };
  const dati = new Uint8Array(n * n * 4);
  const scala = 0.33 / Math.sqrt(energia);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const k = y * n + x;
      const [u, v] = [x / n, y / n];
      const orli = bolle.map((b) => Math.max(0, 1 - vicino(b, u, v) * 2.4));
      dati[k * 4] = Math.min(255, Math.max(0, 128 + dx[k]! * scala * 127));
      dati[k * 4 + 1] = Math.min(255, Math.max(0, 128 + dz[k]! * scala * 127));
      dati[k * 4 + 2] = 255 * Math.min(1, orli[0]! * 0.65 + orli[1]! * 0.45);
      dati[k * 4 + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(dati, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Mare aperto, coste e porto: un solo disegno, con le onde calcolate come in `Onde`. */
export class Mare {
  readonly mesh: THREE.Mesh;
  private readonly scelti: Riquadri;
  private readonly occhio = uniform(new THREE.Vector3());
  private readonly stato = uniform(1);
  private readonly tempo = uniform(0);
  private readonly fasi = uniformArray(ONDE.map(() => 0), 'float');
  private readonly versoSole = uniform(new THREE.Vector3(0, 1, 0));
  private readonly luceSole = uniform(1);

  constructor(private readonly onde: Onde, mondo: MondoAperto) {
    const { rilievo } = mondo;
    const lontano = rilievo.intorno!;
    // quota minima di ogni zona: dove è tutta terra l'acqua non si disegna
    const n = lontano.celle;
    const minimi = new Float32Array(n * n);
    const [bordo, vicini] = [(n - rilievo.lato / ZONA) / 2, rilievo.lato / ZONA];
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const [i, j] = [r - bordo, c - bordo];
        const k = r * (n + 1) + c;
        const g = lontano.griglia;
        minimi[r * n + c] = i >= 0 && j >= 0 && i < vicini && j < vicini ? mondo.estremi[0]![(i * vicini + j) * 2]! : Math.min(g[k]!, g[k + 1]!, g[k + n + 1]!, g[k + n + 2]!);
      }
    }
    const piramide = piramideMinimi(minimi, n);
    const { passo, foglia, livelli, dettaglio } = CONFIG.mare;
    this.scelti = new Riquadri({
      lato: lontano.lato, foglia, passo, livelli, dettaglio, massimo: 900, sempre: 60,
      quote: (livello, r, c, b) => {
        const lato = foglia * passo * 2 ** livello;
        const su = Math.max(0, Math.round(Math.log2(lato / ZONA)));
        const dentro = Math.max(1, Math.round((ZONA * 2 ** su) / lato));
        const m = piramide[su]!;
        const riga = Math.sqrt(m.length);
        b.min.y = -this.onde.massima;
        b.max.y = this.onde.massima;
        return m[Math.floor(r / dentro) * riga + Math.floor(c / dentro)]! < b.max.y;
      },
    });

    const materiale = new THREE.MeshStandardNodeMaterial({ name: 'mare', transparent: true });
    materiale.depthWrite = true;
    this.disegna(materiale, mondo);
    this.mesh = new THREE.Mesh(this.scelti.geometria, materiale);
    this.mesh.name = 'mare';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    // prima di polvere, pale in rotazione e vetri
    this.mesh.renderOrder = -10;
  }

  /** Metri d'acqua ferma sotto un punto, letti dalle mappe: fitta sulla mappa di gioco, larga fino all'orizzonte. */
  private leggiFondo(mondo: MondoAperto): (p: Coppia) => Numero {
    const mappa = (r: { griglia: Float32Array; celle: number }) => {
      const n = r.celle + 1;
      return immagine(Uint8Array.from(r.griglia, (q) => comprimi(-q)), n, THREE.RedFormat);
    };
    const { rilievo } = mondo;
    const vicina = mappa(rilievo);
    const larga = mappa(rilievo.intorno!);
    const uv = (p: Coppia, r: { lato: number; passo: number; celle: number }) => p.add(r.lato / 2).div(r.passo).add(0.5).div(r.celle + 1);
    return (p) => {
      const dentro = p.abs().x.max(p.abs().y).lessThan(LUOGHI.lato / 2 - 3);
      const v = select(dentro, texture(vicina, uv(p, rilievo)).level(float(0)).r, texture(larga, uv(p, rilievo.intorno!)).level(float(0)).r).mul(255).sub(64).toVar();
      return select(v.greaterThan(0), v.mul(6).div(float(191).sub(v).max(0.4)), v.div(32)) as unknown as Numero;
    };
  }

  private disegna(m: THREE.MeshStandardNodeMaterial, mondo: MondoAperto): void {
    const fondo = this.leggiFondo(mondo);
    const { porto, riva, torbida, opaca } = CONFIG.mare;
    const increspa = creaIncrespature();
    const pendenza = property('vec2', 'pendenzaMare');
    const onda = property('vec2', 'ondaMare');

    m.positionNode = Fn(() => {
      const posto = attribute<'vec4'>('posto', 'vec4');
      const v = positionLocal.xz;
      const xz = v.mul(posto.z).add(posto.xy).toVar();
      const quanto = distance(vec3(xz.x, 0, xz.y), this.occhio).sub(posto.w.mul(0.75)).div(posto.w.mul(0.24)).clamp();
      // verso il bordo del livello i vertici in più scivolano sul vicino: niente fessure
      xz.subAssign(v.mul(0.5).fract().mul(2).mul(posto.z).mul(quanto));
      const d = distance(vec3(xz.x, 0, xz.y), this.occhio).toVar();
      const sotto = fondo(xz as unknown as Coppia).toVar();
      const alta = float(0).toVar();
      const pende = vec2(0).toVar();
      ONDE.forEach((o, i) => {
        // le onde più corte delle maglie della griglia non si possono disegnare: da lontano ci pensano le increspature
        const forza = sotto.mul(o.fondo).add(riva).clamp().mul(o.alta).mul(smoothstep(o.lunga * 11, o.lunga * 6, d));
        const a = xz.dot(vec2(o.kx, o.kz)).sub(this.fasi.element(i) as unknown as Numero).toVar();
        const s = a.sin().mul(0.5).add(0.5).max(0.0001).toVar();
        const su = s.pow(CRESTA - 1).toVar();
        alta.addAssign(forza.mul(su.mul(s).mul(2).sub(1)));
        pende.addAssign(vec2(o.kx, o.kz).mul(forza.mul(su).mul(CRESTA).mul(a.cos())));
      });
      const q = xz.sub(vec2(porto.x, porto.z)).dot(xz.sub(vec2(porto.x, porto.z))).div(porto.raggio ** 2);
      const forza = this.stato.mul(q.mul(q).negate().exp().mul(porto.calma).oneMinus()).toVar();
      alta.mulAssign(forza);
      pendenza.assign(pende.mul(forza));
      onda.assign(vec2(alta, forza));
      return vec3(xz.x, alta, xz.y);
    })();
    const pende = varying(pendenza, 'vPendenzaMare');
    const alza = varying(onda, 'vOndaMare');

    const normale = property('vec3', 'normaleMare');
    const ruvido = property('float', 'ruvidoMare');
    const copre = property('float', 'copreMare');
    const accesa = property('vec3', 'luceMare');

    m.colorNode = Fn(() => {
      const p = positionWorld.toVar();
      const verso = cameraPosition.sub(p).toVar();
      const d = verso.length().toVar();
      const vista = verso.div(d).toVar();
      const acqua = fondo(p.xz as Coppia).add(p.y).toVar();
      const mosso = alza.y.toVar();

      // increspature a quattro grandezze, ognuna girata a modo suo per non far vedere la ripetizione
      const somma = vec2(0).toVar();
      const strato = (metri: number, gradi: number, veloce: number, forza: Numero | number) => {
        const [c, s] = [Math.cos((gradi * Math.PI) / 180), Math.sin((gradi * Math.PI) / 180)];
        const uv = vec2(p.x.mul(c).add(p.z.mul(s)).sub(this.tempo.mul(veloce)), p.z.mul(c).sub(p.x.mul(s))).div(metri);
        const t = texture(increspa, uv).rg.sub(128 / 255).mul(255 / 127).toVar();
        somma.addAssign(vec2(t.x.mul(c).sub(t.y.mul(s)), t.x.mul(s).add(t.y.mul(c))).mul(forza as Numero));
      };
      // chiazze grandi dove il vento increspa di più, e altre quasi lisce
      const raffiche = texture(increspa, p.xz.div(3100).add(vec2(this.tempo.mul(0.0006), 0))).r.sub(0.5).mul(2.4).add(0.95).clamp(0.45, 1.5);
      const vento = mosso.sqrt().mul(0.6).add(0.4).mul(raffiche).toVar();
      strato(4.7, 14, 0.55, smoothstep(140, 20, d).mul(0.34));
      strato(17, -31, 1.15, smoothstep(700, 120, d).mul(0.36));
      strato(83, 22, 2.6, smoothstep(2600, 300, d).mul(0.3).add(0.06));
      strato(271, -47, 4.4, smoothstep(200, 900, d).mul(0.2));
      strato(977, 9, 8, smoothstep(700, 3000, d).mul(0.24));
      // dove l'acqua è bassissima si calma
      const liscia = smoothstep(0, 1.2, acqua).mul(0.75).add(0.25);
      // guardando raso l'acqua le facce ripide si nascondono a vicenda: restano quelle dolci
      const raso = vista.y.mul(3.2).add(0.22).clamp();
      const inclina = pende.add(somma.mul(vento).mul(liscia)).toVar();
      // sotto il rotore: il centro si schiaccia, attorno corrono cerchi fitti, e il soffio strappa schiuma a strisce
      const bianco = float(0).toVar();
      const soffio = soffiaRaso(p.xz as Coppia).length().toVar();
      const orma = leggiImpronta(p.xz as Coppia).y.toVar();
      // proprio al centro l'aria è ferma, ma l'acqua è schiacciata lo stesso
      const sotto = dalCentro(p.xz as Coppia).length().lessThan(scia.misure.x.mul(1.2)).and(scia.misure.y.greaterThan(4));
      If(soffio.greaterThan(1.5).or(orma.greaterThan(0.3)).or(sotto), () => {
        const { cerchi, centro, corona } = CONFIG.mare.rotore;
        const via = dalCentro(p.xz as Coppia).toVar();
        const lungo = via.length().max(0.01).toVar();
        const s = lungo.div(scia.misure.x).toVar();
        const verso2 = via.div(lungo).toVar();
        const forte = smoothstep(2, 20, soffio).toVar();
        const dentro = smoothstep(1.15, 0.35, s).mul(smoothstep(4, 14, scia.misure.y)).toVar();
        inclina.mulAssign(max(forte, dentro).mul(-0.65).add(1));
        // anelli di due misure, mai perfetti: la fase la sposta il disegno delle increspature
        const storto = texture(increspa, p.xz.div(37)).b.mul(2.6).add(texture(increspa, p.zx.div(13)).b.mul(1.4)).toVar();
        const anello = (metri: number, veloce: number) => lungo.mul(6.283 / metri).sub(scia.tempo.mul((veloce * 6.283) / metri)).add(storto).cos();
        const onde2 = anello(2.7, 5.5).mul(0.6).add(anello(1.15, 4).mul(0.55)).mul(smoothstep(0.3, 0.9, s)).toVar();
        inclina.addAssign(verso2.mul(onde2.mul(forte).mul(cerchi)));
        // strisce di schiuma nel verso del vento, che corrono verso l'esterno
        const giro = via.y.atan(via.x).div(Math.PI * 2).toVar();
        const striscia = (n: number, passo: number, corre: number) => texture(increspa, vec2(lungo.div(passo).sub(scia.tempo.mul(corre / passo)), giro.mul(n))).level(float(1)).b;
        const filo = striscia(4, 26, 9).mul(0.6).add(striscia(9, 11, 13).mul(0.55)).toVar();
        bianco.assign(dentro.mul(centro).mul(filo.mul(0.7).add(0.5)));
        const anelloLargo = smoothstep(0.7, 1.15, s).mul(smoothstep(2.3, 1.15, s)).mul(forte);
        bianco.assign(max(bianco, anelloLargo.mul(corona).mul(smoothstep(0.42, 0.8, filo.add(onde2.mul(0.2))))));
        // dopo il passaggio resta un po' di schiuma che si dirada
        bianco.assign(max(bianco, smoothstep(0.5, 1, orma).mul(0.3).mul(smoothstep(0.4, 0.8, storto.mul(0.25)))));
      });
      inclina.mulAssign(raso);
      // guardata di sbieco, la faccia dell'onda che si vede è quella rivolta verso chi guarda
      const n = normalize(vec3(inclina.x.negate(), 1, inclina.y.negate())).toVar();
      n.assign(normalize(n.add(vista.mul(max(n.dot(vista).negate().add(0.04), 0)))));
      normale.assign(n);

      // schiuma: a riva in file che avanzano, al largo sulle creste ripide
      const bolle = texture(increspa, p.xz.div(9.5).add(vec2(this.tempo.mul(0.012), 0))).b.mul(0.6).add(texture(increspa, p.zx.div(3.1).sub(vec2(this.tempo.mul(0.02), 0))).b.mul(0.4)).toVar();
      const chiazze = texture(increspa, p.xz.div(61)).b.toVar();
      const fila = acqua.mul(2.6).add(this.tempo.mul(0.85)).add(chiazze.mul(2.4)).sin().mul(0.5).add(0.5);
      const frange = smoothstep(2.6, 0.5, acqua).mul(smoothstep(0.45, 0.95, fila)).mul(mosso.mul(0.35).add(0.45).min(1)).toVar();
      // la battigia: un orlo pieno dove l'acqua finisce, poi un merletto sempre più rado
      frange.assign(max(frange, smoothstep(0.3, 0.02, acqua).mul(0.75)));
      const ripida = smoothstep(0.16, 0.42, inclina.length().mul(0.35).add(alza.x.div(mosso.max(0.2)).mul(0.42)).mul(mosso.mul(0.45).add(0.35)));
      const creste = ripida.mul(smoothstep(0.3, 0.75, chiazze.add(alza.x.mul(0.2)))).mul(smoothstep(0.7, 1.6, mosso.add(0.15))).toVar();
      // da vicino si vedono i buchi tra le bolle; da lontano, dove si confondono, resta la riga bianca
      const buchi = mix(float(1.3), float(0.85), smoothstep(50, 320, d));
      const piena = max(frange.mul(1.45).sub(bolle.oneMinus().mul(buchi)), creste.mul(1.45).sub(bolle.oneMinus().mul(0.85)));
      const schiuma = smoothstep(0, 0.55, piena).mul(max(frange, creste).mul(1.6).min(1)).toVar();
      schiuma.assign(max(schiuma, bianco.mul(bolle.mul(0.55).add(0.55)).clamp()));

      // quanto fondo si vede: dipende da quanta acqua attraversa lo sguardo
      const attraversa = acqua.max(0).div(vista.y.max(0.32)).toVar();
      const velo = max(attraversa.mul(-torbida).exp().oneMinus(), smoothstep(opaca * 0.7, opaca, acqua)).toVar();
      const riflette = float(0.02).add(vista.dot(n).clamp().oneMinus().pow(5).mul(0.98)).toVar();
      const visto = velo.add(velo.oneMinus().mul(riflette)).toVar();
      copre.assign(max(visto, schiuma).mul(smoothstep(-0.02, 0.05, acqua)));
      // turchese sul fondo chiaro, blu al largo
      const largo = acqua.max(0).mul(-0.085).exp().oneMinus().toVar();
      const corpo = mix(vec3(0.022, 0.17, 0.175), vec3(0.004, 0.034, 0.066), largo).toVar();
      ruvido.assign(mix(mix(float(0.14), float(0.3), smoothstep(40, 2600, d)), 0.75, schiuma));
      // controluce la cresta lascia passare un po' di sole
      const contro = max(vista.dot(this.versoSole).negate(), 0).pow(3).mul(alza.x.max(0)).mul(this.luceSole);
      accesa.assign(vec3(0.004, 0.05, 0.042).mul(contro).mul(schiuma.oneMinus()));
      // il fascio del faro schiarisce la schiuma e luccica sulle increspature
      accesa.addAssign(mix(vec3(0.03, 0.045, 0.045), vec3(0.5), schiuma).add(smoothstep(0.02, 0.16, n.x.abs().add(n.z.abs())).mul(0.05)).mul(luceFaro(p)));
      return mix(corpo.mul(velo).div(copre.max(0.02)), vec3(0.62, 0.66, 0.68), schiuma);
    })();
    m.normalNode = transformNormalToView(normale);
    m.roughnessNode = ruvido;
    m.opacityNode = copre;
    m.emissiveNode = accesa;
    m.metalnessNode = float(0);
  }

  /** `sole` = direzione verso il sole. */
  aggiorna(camera: THREE.PerspectiveCamera, giu: THREE.PerspectiveCamera | null, sole: THREE.DirectionalLight, versoSole: THREE.Vector3): void {
    this.occhio.value.copy(camera.position);
    this.stato.value = this.onde.stato;
    this.tempo.value = this.onde.tempo;
    ONDE.forEach((o, i) => ((this.fasi.array as number[])[i] = Onde.fase(o, this.onde.tempo)));
    this.versoSole.value.copy(versoSole);
    this.luceSole.value = sole.intensity;
    this.scelti.aggiorna(camera, giu);
  }

  get riquadri(): number {
    return this.scelti.quanti;
  }
}
