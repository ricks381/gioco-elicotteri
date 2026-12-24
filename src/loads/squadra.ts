import { uniform } from 'three/tsl';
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
import type { Persona } from '../physics/persona';
import { MASSIMO, type Soccorso } from './soccorso';

export const FILE_PERSONE = 'modelli/persone.glb';
type Nome = 'in_piedi' | 'appesa' | 'addetto' | 'seduta';
/** Il giubbotto di salvataggio è un pezzo a parte, uguale per tutte le pose: qui dove va rispetto a ognuna (origini in tools/blender/persone.py). */
const GIUBBOTTO: Partial<Record<Nome, [number, number, number]>> = { in_piedi: [0, 0.832, 0], appesa: [0, -1.2, 0.16], seduta: [0, 0, 0] };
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
/** Quanto più indietro si siede chi sale per secondo e per terzo. */
const SEDILI = [0, 0.62, 1.24] as const;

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
  private readonly veste: THREE.Object3D | null = null;
  private readonly abiti = { giacca: uniform(new THREE.Color()), berretto: uniform(new THREE.Color()) };
  private chi = -1;
  private livello = -1;
  /** Prua verso cui è voltata, quando sta fuori: gira piano. */
  voltata: number | null = null;
  readonly sguardo = { giro: 0, alto: 0 };

  constructor(readonly nome: Nome, readonly nodo: THREE.Object3D, giubbotto: THREE.Object3D | null) {
    this.testa = nodo.getObjectByName(`testa_${nome}`)!;
    const arti = Stato.arti();
    [this.mano, this.piedi] = [arti[0].value, arti[1].value];
    let materiale: THREE.Material | null = null;
    nodo.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      materiale ??= stoffa(o.material as THREE.MeshStandardMaterial, { arti, busto: new Stato('seahawk').busto }, nome === 'addetto' ? undefined : this.abiti);
      o.material = materiale;
      o.castShadow = o.receiveShadow = true;
      this.livelli[Number(/_lod([12])/.exec(o.name)?.[1] ?? 0)]!.push(o);
    });
    const dove = GIUBBOTTO[nome];
    if (giubbotto && dove) {
      this.veste = giubbotto.clone();
      this.veste.position.set(...dove);
      this.veste.visible = false;
      this.veste.traverse((o) => o instanceof THREE.Mesh && this.livelli[Number(/_lod([12])/.exec(o.name)?.[1] ?? 0)]!.push(o));
      nodo.add(this.veste);
    }
    this.scegli(0);
  }

  /** Chi rappresenta: ognuno ha i suoi colori, e il giubbotto di salvataggio se era in mare. */
  vesti(chi: number, giubbotto: boolean): void {
    if (this.veste) this.veste.visible = giubbotto;
    if (chi === this.chi) return;
    this.chi = chi;
    const [giacca, berretto] = CONFIG.soccorso.abiti[chi]!;
    this.abiti.giacca.value.set(giacca!);
    this.abiti.berretto.value.set(berretto!);
  }

  ombra(si: boolean): void {
    for (const l of this.livelli) for (const o of l) o.castShadow = si;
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
  private readonly addetto: Figura;
  private readonly appesa: Figura;
  /** Chi aspetta fuori e chi è seduto in cabina: una figura per ogni persona possibile. */
  private readonly fuori: readonly Figura[];
  private readonly sedute: readonly Figura[];
  private readonly fascia: THREE.Object3D;
  /** Gancio e fascia arancione del modello, visibili quando non sono fuori. */
  private readonly riposti: THREE.Object3D[];
  private tempo = 0;
  private tappa = 0;
  private readonly pende = new THREE.Quaternion();
  private vicina = true;
  private readonly gambe = { v: V(0, 0, 0), prima: V(0, 0, 0) };

  constructor(scena: THREE.Object3D, private readonly elicottero: Elicottero, readonly soccorso: Soccorso, modelli: Modelli) {
    const giubbotto = scena.getObjectByName('salvagente')!;
    let tela: THREE.Material | null = null;
    giubbotto.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.material = tela ??= stoffa(o.material as THREE.MeshStandardMaterial, { arti: Stato.arti(), busto: new Stato('seahawk').busto });
      o.castShadow = o.receiveShadow = true;
    });
    const figura = (n: Nome) => new Figura(n, scena.getObjectByName(n)!.clone(), giubbotto);
    const tante = (n: Nome) => Array.from({ length: MASSIMO }, () => figura(n));
    [this.addetto, this.appesa, this.fuori, this.sedute] = [figura('addetto'), figura('appesa'), tante('in_piedi'), tante('seduta')];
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
    this.gruppo.add(this.attrezzo.gruppo, ...this.fuori.map((f) => f.nodo), this.appesa.nodo);
    for (const o of [this.attrezzo.gruppo, this.appesa.nodo]) strato(o, STRATI.elicottero);
    // l'addetto tiene il cavo dall'altro lato: è la figura vista allo specchio
    this.addetto.nodo.scale.x = -1;
    modello.add(this.addetto.nodo, ...this.sedute.map((f) => f.nodo));
    this.anima(1, 0);
  }

  static scarica(renderer: THREE.WebGPURenderer): Promise<THREE.Group> {
    return leggiGlb(FILE_PERSONE, 'le persone del verricello', renderer, () => {});
  }

  private get tutte(): Figura[] {
    return [this.addetto, this.appesa, ...this.fuori, ...this.sedute];
  }

  /** Meno dettagli da lontano. */
  guardataDa(camera: THREE.PerspectiveCamera): void {
    const zoom = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(CONFIG.disegno.campoVisivo / 2));
    const { dettaglio, lontano, sparisce } = CONFIG.soccorso;
    const p = new THREE.Vector3();
    this.vicina = this.elicottero.radice.position.distanceTo(camera.position) * zoom < 14;
    for (const f of this.tutte) {
      if (!f.nodo.visible) continue;
      const d = f.nodo.getWorldPosition(p).distanceTo(camera.position) * zoom;
      f.scegli(d < dettaglio ? 0 : d < lontano ? 1 : 2);
      if (d > sparisce) f.nodo.visible = false;
    }
  }

  /** Per preparare in anticipo i materiali di tutte le figure, anche di quelle nascoste. */
  tutteVisibili(si: boolean): void {
    if (!si) return this.anima(1, 0);
    for (const f of this.tutte) {
      f.nodo.visible = true;
      f.vesti(0, true);
    }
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
    const f = this.addetto;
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
    this.fuori.forEach((f, i) => {
      const p = s.fuori[i];
      f.nodo.visible = !!p;
      if (p) this.animaFuori(f, p, i, k, dt);
      else f.voltata = null;
    });
    this.appesa.nodo.visible = fase === 'cavo';
    if (fase === 'cavo') this.animaAppesa(k, dt);
    // a portellone chiuso, da lontano, dietro i vetri scuri non si distingue nessuno: si risparmia il disegno
    const siVede = this.vicina || this.elicottero.impianti.portellone.t > 0.02;
    this.sedute.forEach((f, i) => {
      const p = s.dentro[i];
      f.nodo.visible = !!p && siVede;
      if (!p) return;
      f.vesti(s.persone.indexOf(p), p.giubbotto);
      const t = p !== persona ? 1 : fase === 'sale' ? s.t : fase === 'scende' ? 1 - s.t : 1;
      // la discesa finisce sulla soglia: da lì è già in piedi fuori
      const punti = SALITA.punti.map((q, j) => (j < 3 ? q : q.clone().setZ(q.z + SEDILI[i]! * (j === 3 ? 0.4 : 1))));
      const { p: q, prua } = lungo({ punti, prua: SALITA.prua }, gradino(t, 0, 1) * (punti.length - 1));
      f.nodo.position.copy(q);
      f.nodo.rotation.set(0, THREE.MathUtils.degToRad(-prua), 0);
      f.testa.rotation.set(0.1 * rumore1(this.tempo * 0.3 + i * 9, 581), 0.6 * rumore1(this.tempo * 0.2 + i * 9, 582), 0, 'YXZ');
    });
  }

  /** In piedi a terra, o in acqua sdraiata sul giubbotto: si volta verso l'elicottero e saluta. */
  private animaFuori(f: Figura, persona: Persona, i: number, k: number, dt: number): void {
    const p = new THREE.Vector3().lerpVectors(persona.prima.posizione, persona.adesso.posizione, k);
    const nuota = persona.inAcqua;
    const verso = this.elicottero.radice.position.clone().sub(p);
    const meta = Math.atan2(verso.x, -verso.z);
    const scarto = (a: number) => Math.atan2(Math.sin(meta - a), Math.cos(meta - a));
    // si volta piano verso l'elicottero, e la testa fa il resto
    f.voltata ??= mescola(persona.prima.giro, persona.adesso.giro, k);
    f.voltata += limita(scarto(f.voltata) * 0.9, -0.7, 0.7) * dt * (nuota ? 0.5 : 1);
    f.vesti(this.soccorso.persone.indexOf(persona), persona.giubbotto);
    f.ombra(!nuota);
    const c = CONFIG.soccorso;
    const t = this.tempo + i * 1.7;
    f.nodo.rotation.set(0, -f.voltata, 0);
    f.nodo.position.copy(p);
    if (nuota) {
      // il giubbotto la tiene un po' all'indietro; il perno è la linea dell'acqua
      f.nodo.rotation.set(THREE.MathUtils.degToRad(c.sdraiata) + 0.06 * Math.sin(t * 1.3), -f.voltata, 0.07 * Math.sin(t * 0.9 + 1), 'YXZ');
      const perno = V(0, c.immersa[1]!, 0);
      f.nodo.position.add(perno).sub(perno.clone().applyEuler(f.nodo.rotation));
    }
    const alto = Math.atan2(verso.y - 1.6, Math.hypot(verso.x, verso.z)) - f.nodo.rotation.x;
    f.sguardo.giro = insegui(f.sguardo.giro, limita(scarto(f.voltata), -1, 1), 0.3, dt);
    f.sguardo.alto = insegui(f.sguardo.alto, limita(alto, -0.3, 0.8), 0.3, dt);
    f.testa.rotation.set(f.sguardo.alto, -f.sguardo.giro, 0, 'YXZ');
    // saluta a ondate, con qualche pausa; dall'acqua si sbraccia di più
    const onda = nuota ? 1.5 * gradino(rumore1(t * 0.35, 561), -0.7, -0.4) : gradino(rumore1(t * 0.35, 561), -0.45, -0.15);
    const a = t * c.saluti * 2 * Math.PI;
    f.mano.set(Math.sin(a) * c.saluto * onda, -0.35 * c.saluto * Math.sin(a) ** 2 * onda, 0.02 * Math.cos(a) * onda);
  }

  private animaAppesa(k: number, dt: number): void {
    const s = this.soccorso;
    const { persona, corda } = s;
    const f = this.appesa;
    f.vesti(this.soccorso.persone.indexOf(persona), persona.giubbotto);
    const p = new THREE.Vector3().lerpVectors(persona.prima.posizione, persona.adesso.posizione, k);
    const giro = mescola(persona.prima.giro, persona.adesso.giro, k);
    // pende lungo il cavo, girando su se stessa
    const asse = corda.alto.sub(corda.fine).normalize();
    const meta = new THREE.Quaternion().setFromUnitVectors(SU, corda.tensione > persona.massa * 3 && asse.y > 0.5 ? asse : SU);
    this.pende.slerp(meta, dt > 0.2 ? 1 : 1 - Math.exp(-dt / 0.18));
    f.nodo.position.copy(this.attrezzo.vista);
    if (persona.altezza < 0.05 || persona.inAcqua) f.nodo.position.y = p.y + ANELLO;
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
    f.nodo.quaternion.setFromAxisAngle(SU, -giro).premultiply(this.pende).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.15 * entra));
    f.piedi.set(locale.x + 0.05 * Math.sin(this.tempo * 1.1), 0.22 * entra, locale.z + 0.04 * Math.sin(this.tempo * 1.4 + 1) - 0.42 * entra);
    f.testa.rotation.set(0.25 * gradino(corda.lunghezza, 25, 3) + 0.1 * rumore1(this.tempo * 0.4, 571), 0.4 * rumore1(this.tempo * 0.25, 572), 0, 'YXZ');
  }
}
