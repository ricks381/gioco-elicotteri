import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cross, float, Fn, int, mix, normalLocal, normalMap, normalWorldGeometry, positionGeometry, positionLocal, positionWorld, property, select, smoothstep, texture, uniform, uniformArray, uv, vec2, vec3 } from 'three/tsl';
import { CONFIG } from '../config';
import { contatto } from '../fx/contatto';
import { LISCE } from './cantiere';
import { luceFaro } from './faro';
import { STRATI, type Superfici } from './superfici';
import { creaGrana } from './terreno';

type Numero = THREE.Node<'float'>;

/** Metri coperti da una ripetizione di ogni superficie. */
const SCALE: Record<(typeof STRATI)[number], number> = { intonaco: 3, tegole: 1.7, pietra: 2.2, legno: 1.9, lamiera: 2.4, cemento: 3.2, asfalto: 4, ciottoli: 2.6 };
/** Ruvidità e metallo delle superfici lisce. */
const RUVIDE: Record<(typeof LISCE)[number], [number, number]> = { vernice: [0.42, 0], vetro: [0.06, 0], metallo: [0.38, 0.8], gomma: [0.9, 0], luce: [0.5, 0], finestra: [0.09, 0], segno: [0.8, 0] };

/** Il materiale di tutto ciò che è costruito dall'uomo: una sola pila di superfici vere, la tinta e lo sporco li dà ogni pezzo. */
export class Muratura {
  readonly materiale: THREE.MeshStandardNodeMaterial;
  /** Come `materiale`, per ciò che sta appoggiato al terreno: da lontano si solleva appena, perché il terreno lontano è meno preciso. */
  readonly aTerra: THREE.MeshStandardNodeMaterial;
  /** 0 = giorno, 1 = notte: accende finestre e lampade. */
  readonly notte = uniform(0);
  readonly grana = creaGrana();

  constructor(private readonly superfici: Superfici) {
    this.materiale = this.crea('muratura');
    this.aTerra = this.crea('pavimenti');
    const su = positionGeometry.distance(cameraPosition).sub(260).max(0).mul(0.0016);
    this.aTerra.positionNode = positionGeometry.add(vec3(0, su, 0));
  }

  /** Lo stesso materiale per pezzi che si muovono: posto (e grandezza) e rotazione di ognuno, vedi `mobili.ts`. */
  mosso(posti: THREE.Vector4[], giri: THREE.Vector4[]): THREE.MeshStandardNodeMaterial {
    const m = this.crea('mobili');
    const quale = int(attribute<'float'>('quale', 'float'));
    const p = uniformArray(posti, 'vec4').element(quale) as unknown as THREE.Node<'vec4'>;
    const q = uniformArray(giri, 'vec4').element(quale) as unknown as THREE.Node<'vec4'>;
    const gira = (v: THREE.Node<'vec3'>) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));
    m.positionNode = Fn(() => {
      normalLocal.assign(gira(normalLocal));
      return gira(positionLocal).mul(p.w).add(p.xyz);
    })();
    return m;
  }

  private crea(nome: string): THREE.MeshStandardNodeMaterial {
    const { colore, rilievo } = this.superfici;
    const m = new THREE.MeshStandardNodeMaterial({ name: nome });
    const t = attribute<'vec4'>('tinta', 'vec4');
    const strato = t.a.mul(255 / 8);
    const vera = STRATI.length - 0.5;
    const quale = int(strato.add(0.5).clamp(0, STRATI.length - 1));
    const scale = uniformArray([...STRATI.map((s) => SCALE[s]), ...LISCE.map(() => 1)], 'float');
    const lisce = uniformArray(LISCE.map((s) => new THREE.Vector2(...RUVIDE[s])), 'vec2');
    const ruvido = property('float', 'ruvidoMuro');
    const metallo = property('float', 'metalloMuro');
    const accesa = property('vec3', 'luceMuro');
    const pende = property('vec2', 'pendeMuro');
    const e = (nome: (typeof LISCE)[number]) => {
      const n = STRATI.length + LISCE.indexOf(nome);
      return strato.greaterThan(n - 0.5).and(strato.lessThan(n + 0.5));
    };

    m.colorNode = Fn(() => {
      const p = uv().div(scale.element(quale) as unknown as Numero).toVar();
      const c = texture(colore, p).depth(quale).rgb.toVar();
      const r = texture(rilievo, p).depth(quale).toVar();
      const tinta = t.rgb.pow(vec3(2.2)).toVar();
      const d = positionWorld.distance(cameraPosition);
      // macchie larghe, colature sui muri e terra che sale dal basso
      const alto = attribute<'float'>('daTerra', 'float');
      const macchie = texture(this.grana, positionWorld.xz.add(positionWorld.y.mul(0.7)).div(19)).r.toVar();
      const colature = texture(this.grana, vec2(uv().x.div(9), uv().y.div(70)).add(macchie.mul(0.04))).g;
      const sporco = smoothstep(1.4, 0, alto).mul(0.28).add(colature.sub(0.5).max(0).mul(smoothstep(0.7, 0.3, normalWorldGeometry.y.abs())).mul(0.6)).add(macchie.sub(0.5).mul(0.24)).toVar();
      const immagine = strato.lessThan(vera).toVar();
      const liscia = lisce.element(int(strato.add(0.5).sub(STRATI.length).clamp(0, LISCE.length - 1))) as unknown as THREE.Node<'vec2'>;
      ruvido.assign(select(immagine, r.b.mul(0.5).add(0.5), liscia.x));
      metallo.assign(select(immagine, 0, liscia.y));
      pende.assign(select(immagine, r.rg.mul(2).sub(1).mul(smoothstep(260, 40, d)), vec2(0)));
      const fuoco = vec3(1, 0.62, 0.28).mul(t.r.mul(t.r)).mul(this.notte).mul(26);
      accesa.assign(select(e('luce'), tinta.mul(this.notte.mul(60).add(4)), select(e('finestra'), fuoco, vec3(0))));
      const vetro = e('vetro').or(e('finestra'));
      // vernice a terra: consumata dalle ruote, con il fondo che affiora
      const usura = texture(this.grana, positionWorld.xz.div(7)).g.mul(0.55).add(texture(this.grana, positionWorld.xz.div(1.7)).g.mul(0.45));
      const segnata = tinta.mul(mix(float(0.3), float(0.74), smoothstep(0.26, 0.52, usura))).mul(usura.mul(0.3).add(0.85));
      const pieno = select(immagine, c.mul(tinta).mul(2), select(e('segno'), segnata, tinta)).mul(sporco.oneMinus()).mul(CONFIG.edifici.chiarezza);
      accesa.addAssign(select(vetro, vec3(0), pieno).mul(luceFaro(positionWorld)));
      return select(vetro, vec3(0.012, 0.016, 0.018), pieno);
    })();
    m.roughnessNode = ruvido;
    m.aoNode = contatto();
    m.metalnessNode = metallo;
    m.emissiveNode = accesa;
    const z = float(1).sub(pende.dot(pende)).max(0.05).sqrt();
    m.normalNode = normalMap(vec3(pende, z).mul(0.5).add(0.5), vec2(0.8, 0.8));
    return m;
  }
}
