import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { leggiGlb } from '../core/glb';
import { STRATI, strato } from '../fx/ombre';
import { gradino, insegui, limita, mescola, rumore1 } from '../physics/numeri';
import { ANELLO } from '../physics/persona';
import type { Elicottero } from '../vehicles/elicottero';
import { Stato, persona as stoffa } from '../vehicles/materiali';
import { Attrezzo } from './attrezzo';
import type { Modelli } from './modelli';
import type { Soccorso } from './soccorso';

export const FILE_PERSONE = 'modelli/persone.glb';
const NOMI = ['in_piedi', 'appesa', 'addetto', 'seduta'] as const;
type Nome = (typeof NOMI)[number];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const SU = V(0, 1, 0);

/** Gola del gancio del verricello rispetto all'attacco del cavo, come disegnato in tools/blender/seahawk.py. */
const GOLA = 0.18;

/**
 * Percorsi in cabina, nelle coordinate del Seahawk: posizione del bacino e prua in gradi (90 = guarda fuori dal portellone).
 * I sedili sono a -0,72 m, il pavimento a -1,08 e la soglia a 1,05 m dal centro.
 */
const ADDETTO = { punti: [V(0.62, -0.72, 0.52), V(0.44, -0.72, 0.06), V(0.8, -0.71, -0.5), V(0.832, -1.08, -0.535)], prua: [0, 52, 90, 90] };
const SALITA = { punti: [V(1.07, -1.13, -0.33), V(0.82, -1.05, -0.33), V(0.74, -0.71, -0.36), V(-0.15, -0.69, -0.44), V(-0.62, -0.72, -0.5)], prua: [90, 90, 90, 90, 90] };

interface Percorso {
  punti: THREE.Vector3[];
  prua: number[];
}

/** Punto e prua lungo un percorso: `t` = numero della tappa, con i passaggi intermedi. */
function lungo({ punti, prua }: Percorso, t: number): { p: THREE.Vector3; prua: number } {
  const n = punti.length - 1;
  const i = Math.min(n - 1, Math.max(0, Math.floor(t)));
  const f = limita(t - i, 0, 1);
  return { p: new THREE.CatmullRomCurve3(punti, false, 'centripetal').getPoint(limita(t, 0, n) / n), prua: mescola(prua[i]!, prua[i + 1]!, gradino(f, 0, 1)) };
}

/** Una persona disegnata: corpo e testa, con tre livelli di dettaglio e i muscoli che servono. */
class Figura {
  readonly testa: THREE.Object3D;
  /** Spostamento, in metri, della mano (che saluta o tiene il cavo) e dei piedi. */
  readonly mano: THREE.Vector3;
  readonly piedi: THREE.Vector3;
  private readonly livelli: THREE.Mesh[][] = [[], [], []];
  private livello = -1;

  constructor(readonly nome: Nome, readonly nodo: THREE.Object3D) {
    this.testa = nodo.getObjectByName(`testa_${nome}`)!;
    const arti = Stato.arti();
    [this.mano, this.piedi] = [arti[0].value, arti[1].value];
    let materiale: THREE.Material | null = null;
    nodo.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      materiale ??= stoffa(o.material as THREE.MeshStandardMaterial, { arti, busto: new Stato('seahawk').busto });
      o.material = materiale;
      o.castShadow = o.receiveShadow = true;
      this.livelli[Number(/_lod([12])/.exec(o.name)?.[1] ?? 0)]!.push(o);
    });
    this.scegli(0);
  }

  scegli(livello: number): void {
    if (livello === this.livello) return;
    this.livello = livello;
    this.livelli.forEach((l, i) => l.forEach((o) => (o.visible = i === livello)));
  }
}

/** Chi lavora col verricello, come si vede: addetto al portellone, persona da soccorrere, cavo e gancio. */
export class Squadra {
  /** Ciò che sta nel mondo: la persona a terra o appesa, e il cavo. */
  readonly gruppo = new THREE.Group();
  readonly attrezzo: Attrezzo;
  private readonly figure: Record<Nome, Figura>;
  private readonly fascia: THREE.Object3D;
  /** Gancio e fascia arancione del modello, visibili quando non sono fuori. */
  private readonly riposti: THREE.Object3D[];
  private tempo = 0;
  private tappa = 0;
  private voltata: number | null = null;
  private readonly pende = new THREE.Quaternion();
  private readonly sguardo = { giro: 0, alto: 0 };
  private readonly gambe = { v: V(0, 0, 0), prima: V(0, 0, 0) };

  constructor(scena: THREE.Object3D, private readonly elicottero: Elicottero, readonly soccorso: Soccorso, modelli: Modelli) {
    this.figure = Object.fromEntries(NOMI.map((n) => [n, new Figura(n, scena.getObjectByName(n)!)])) as Record<Nome, Figura>;
    const { modello } = elicottero;
    const pezzo = (nome: string) => {
      const vero = modello.getObjectByName(nome)!;
      const copia = new THREE.Group();
      vero.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || /_lod[12]/.test(o.name)) return;
        const m = o.clone();
        m.visible = m.castShadow = true;
        copia.add(m);
      });
      return { vero, copia };
    };
    const gancio = pezzo('gancio_verricello');
    const fascia = pezzo('imbracatura');
    this.riposti = [gancio.vero, fascia.vero];
    this.fascia = fascia.copia;
    gancio.copia.position.y = GOLA;
    const insieme = new THREE.Group();
    insieme.add(gancio.copia, this.fascia);
    this.attrezzo = new Attrezzo(soccorso.corda, modelli, { gancio: insieme, alto: GOLA });
    this.gruppo.add(this.attrezzo.gruppo, this.figure.in_piedi.nodo, this.figure.appesa.nodo);
    for (const o of [this.attrezzo.gruppo, this.figure.appesa.nodo]) strato(o, STRATI.elicottero);
    // l'addetto tiene il cavo dall'altro lato: è la figura vista allo specchio
    this.figure.addetto.nodo.scale.x = -1;
    modello.add(this.figure.addetto.nodo, this.figure.seduta.nodo);
    this.anima(1, 0);
  }

  static scarica(renderer: THREE.WebGPURenderer): Promise<THREE.Group> {
    return leggiGlb(FILE_PERSONE, 'le persone del verricello', renderer, () => {});
  }

  /** Meno dettagli da lontano. */
  guardataDa(camera: THREE.PerspectiveCamera): void {
    const zoom = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(CONFIG.disegno.campoVisivo / 2));
    const { dettaglio, lontano } = CONFIG.soccorso;
    const p = new THREE.Vector3();
    for (const f of Object.values(this.figure)) {
      if (!f.nodo.visible) continue;
      const d = f.nodo.getWorldPosition(p).distanceTo(camera.position) * zoom;
      f.scegli(d < dettaglio ? 0 : d < lontano ? 1 : 2);
    }
  }

  /** Per preparare in anticipo i materiali di tutte le figure, anche di quelle nascoste. */
  tutteVisibili(si: boolean): void {
    if (si) for (const f of Object.values(this.figure)) f.nodo.visible = true;
    else this.anima(1, 0);
  }

  passo(dt: number): void {
    this.attrezzo.passo(dt, null);
  }

  anima(k: number, dt: number): void {
    this.tempo += dt;
    const s = this.soccorso;
    const { corda } = s;
    this.attrezzo.anima(k, dt, []);
    const fuori = !corda.riposto || s.fase === 'sale' || s.fase === 'cavo';
    this.riposti[0]!.visible = corda.riposto;
    this.riposti[1]!.visible = !fuori;
    this.fascia.visible = s.fase !== 'cavo';
    this.animaAddetto(k, dt);
    this.animaPersona(k, dt);
  }

  private animaAddetto(k: number, dt: number): void {
    const s = this.soccorso;
    const f = this.figure.addetto;
    f.nodo.visible = !s.volo.vuoto;
    const vera = s.addettoPrima + (s.addetto - s.addettoPrima) * k;
    this.tappa = dt > 0.2 ? vera : insegui(this.tappa, vera, 0.16, dt);
    const { p, prua } = lungo(ADDETTO, this.tappa);
    f.nodo.position.copy(p);
    f.nodo.rotation.set(0, THREE.MathUtils.degToRad(-prua), 0);
    // sulla soglia la mano segue il cavo, che si sposta di qualche centimetro
    const lavora = gradino(this.tappa, 2.6, 3);
    const mano = V(0, 0, 0);
    if (lavora > 0 && !s.corda.riposto) {
      const { modello } = this.elicottero;
      const a = this.attrezzo.filo.adesso;
      const alto = modello.worldToLocal(s.corda.alto);
      // punto del cavo all'altezza della mano
      let i = 1;
      const q = new THREE.Vector3();
      do modello.worldToLocal(q.fromArray(a, i * 3));
      while (alto.y - q.y < 1.05 && ++i < this.attrezzo.filo.n);
      const t = limita(1.05 / Math.max(alto.y - q.y, 0.2), 0, 1);
      const scarto = V(mescola(alto.x, q.x, t) - alto.x, 0, mescola(alto.z, q.z, t) - alto.z).clampLength(0, 0.12);
      // negli assi della figura: guarda fuori ed è allo specchio
      mano.set(-scarto.z, Math.sin(this.tempo * 9) * 0.006 * Math.min(1, Math.abs(s.corda.velocita)), -scarto.x);
    }
    f.mano.lerp(mano.multiplyScalar(lavora), dt > 0.2 ? 1 : 1 - Math.exp(-dt / 0.08));
    const vento = Math.min(1, this.soccorso.volo.letture.aria / 25);
    f.piedi.set(0.03 * Math.sin(this.tempo * 1.3) * lavora, 0, (0.03 + 0.05 * vento) * Math.sin(this.tempo * 1.7) * lavora);
    // guarda giù lungo il cavo; dentro si guarda attorno
    const giu = lavora * (s.corda.riposto ? 0.25 : limita(0.35 + s.corda.lunghezza / 25, 0, 0.75));
    f.testa.rotation.set(-giu + 0.08 * rumore1(this.tempo * 0.4, 551), 0.35 * lavora + (1 - lavora) * 0.5 * rumore1(this.tempo * 0.22, 552), 0, 'YXZ');
  }

  private animaPersona(k: number, dt: number): void {
    const s = this.soccorso;
    const { persona, fase } = s;
    const { in_piedi, appesa, seduta } = this.figure;
    in_piedi.nodo.visible = fase === 'terra';
    appesa.nodo.visible = fase === 'cavo';
    seduta.nodo.visible = fase === 'sale' || fase === 'bordo' || fase === 'scende';
    const p = new THREE.Vector3().lerpVectors(persona.prima.posizione, persona.adesso.posizione, k);
    const giro = mescola(persona.prima.giro, persona.adesso.giro, k);
    if (fase === 'terra') {
      const verso = this.elicottero.radice.position.clone().sub(p);
      const meta = Math.atan2(verso.x, -verso.z);
      const scarto = (a: number) => Math.atan2(Math.sin(meta - a), Math.cos(meta - a));
      // si volta piano verso l'elicottero, e la testa fa il resto
      this.voltata ??= giro;
      this.voltata += limita(scarto(this.voltata) * 0.9, -0.7, 0.7) * dt;
      in_piedi.nodo.position.copy(p);
      in_piedi.nodo.rotation.set(0, -this.voltata, 0);
      const alto = Math.atan2(verso.y - 1.6, Math.hypot(verso.x, verso.z));
      this.sguardo.giro = insegui(this.sguardo.giro, limita(scarto(this.voltata), -1, 1), 0.3, dt);
      this.sguardo.alto = insegui(this.sguardo.alto, limita(alto, -0.1, 0.8), 0.3, dt);
      in_piedi.testa.rotation.set(this.sguardo.alto, -this.sguardo.giro, 0, 'YXZ');
      // saluta a ondate, con qualche pausa
      const c = CONFIG.soccorso;
      const onda = gradino(rumore1(this.tempo * 0.35, 561), -0.45, -0.15);
      const a = this.tempo * c.saluti * 2 * Math.PI;
      in_piedi.mano.set(Math.sin(a) * c.saluto * onda, -0.35 * c.saluto * Math.sin(a) ** 2 * onda, 0.02 * Math.cos(a) * onda);
      return;
    }
    this.voltata = null;
    if (fase === 'cavo') {
      const { corda } = s;
      // pende lungo il cavo, girando su se stessa
      const asse = corda.alto.sub(corda.fine).normalize();
      const meta = new THREE.Quaternion().setFromUnitVectors(SU, corda.tensione > persona.massa * 3 && asse.y > 0.5 ? asse : SU);
      this.pende.slerp(meta, dt > 0.2 ? 1 : 1 - Math.exp(-dt / 0.18));
      appesa.nodo.position.copy(this.attrezzo.vista);
      if (persona.altezza < 0.05) appesa.nodo.position.y = p.y + ANELLO;
      // le gambe restano indietro quando accelera, e si alzano per scavalcare la soglia
      const v = V(0, 0, 0).copy(persona.corpo.linvel() as THREE.Vector3);
      if (dt > 0) {
        const spinta = v.clone().sub(this.gambe.prima).divideScalar(Math.max(dt, 1 / 120)).multiplyScalar(-0.035).clampLength(0, 0.16);
        this.gambe.v.lerp(spinta, 1 - Math.exp(-dt / 0.35));
      }
      this.gambe.prima.copy(v);
      const locale = this.gambe.v.clone().applyAxisAngle(SU, giro);
      const entra = 1 - gradino(corda.lunghezza, corda.minima, corda.minima + 0.9);
      // in cima il corpo appoggia alla soglia e resta un po' in fuori
      appesa.nodo.quaternion.setFromAxisAngle(SU, -giro).premultiply(this.pende).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.15 * entra));
      appesa.piedi.set(locale.x + 0.05 * Math.sin(this.tempo * 1.1), 0.22 * entra, locale.z + 0.04 * Math.sin(this.tempo * 1.4 + 1) - 0.42 * entra);
      appesa.testa.rotation.set(0.25 * gradino(corda.lunghezza, 25, 3) + 0.1 * rumore1(this.tempo * 0.4, 571), 0.4 * rumore1(this.tempo * 0.25, 572), 0, 'YXZ');
      return;
    }
    const t = fase === 'sale' ? s.t : fase === 'scende' ? 1 - s.t : 1;
    // la discesa finisce sulla soglia: da lì è già in piedi fuori
    const { p: q, prua } = lungo(SALITA, gradino(t, 0, 1) * (SALITA.punti.length - 1));
    seduta.nodo.position.copy(q);
    seduta.nodo.rotation.set(0, THREE.MathUtils.degToRad(-prua), 0);
    seduta.testa.rotation.set(0.1 * rumore1(this.tempo * 0.3, 581), 0.6 * rumore1(this.tempo * 0.2, 582), 0, 'YXZ');
  }
}
