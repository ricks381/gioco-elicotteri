import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { leggiGlb } from '../core/glb';
import type { Palla } from '../fx/contatto';
import { type Corpo, type DiscoOmbra, strato } from '../fx/ombre';
import type { Volo } from '../physics/volo';
import { gradino, limita } from '../physics/numeri';
import { Cruscotto, type Lettura } from './cruscotto';
import type { Dettagli } from './dettagli';
import { ELICOTTERI, type GruppoParti, type IdElicottero } from './dati';
import { fase, Impianti, rampa } from './impianti';
import type { FaroAcceso } from '../fx/nuvola';
import { Luci } from './luci';
import { materiale, Stato } from './materiali';
import { Piloti } from './piloti';
import { RotoreVisivo, type Pala } from './rotori';

interface ParteMobile {
  nodo: THREE.Object3D;
  riposo: THREE.Quaternion;
  posizione: THREE.Vector3;
  asse: THREE.Vector3;
  /** Metri di corsa se la parte scorre invece di ruotare. */
  scorre: number | null;
}

const TIRA_SU = new THREE.Vector3(0, 0, 1);

const MINUTI = /^(pedale|cloche|collettivo|luce_(?!vano))/;

/** Ogni ombra costa un disegno in più: si saltano i pezzi la cui ombra cade dentro la fusoliera o è coperta da quella di un altro pezzo. */
function faOmbra(nome: string, materiale: string, daLontano: boolean): boolean {
  if (/^(pedale|cloche|collettivo|luce_)/.test(nome) || materiale === 'plancia') return false;
  if (materiale === 'fodera') return nome.startsWith('rampa_alette');
  if (nome.startsWith('porta_')) return materiale === 'vernice';
  return !daLontano || !/^(testa|pilota|ammort|piatto|faro|imbracatura|gancio|verricello|porta_)/.test(nome);
}

/** Un elicottero caricato, con le parti mobili raggiungibili per nome. */
export class Elicottero {
  readonly radice = new THREE.Group();
  readonly dati;
  private readonly mobili = new Map<string, ParteMobile>();
  private readonly originali = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private colori: Map<THREE.Mesh, THREE.Material> | null = null;
  private readonly tinte = new Map<GruppoParti, THREE.MeshStandardMaterial>();
  private readonly rotori: RotoreVisivo[] = [];
  private coda: RotoreVisivo | null = null;
  private stabilizzatore = 1;
  readonly impianti: Impianti;
  readonly stato: Stato;
  private readonly luci: Luci;
  private readonly piloti: Piloti;
  private readonly cruscotto: Cruscotto | null = null;
  /** Mesh di ogni livello di dettaglio: completo, leggero, minimo. */
  private readonly livelli: THREE.Object3D[][] = [[], [], []];
  private livello = 0;
  private tremito = 0;
  /** Pezzi piccolissimi del modello completo, e pezzi la cui ombra si nota solo da vicino. */
  private readonly minuti: THREE.Object3D[] = [];
  private readonly ombreMinute: THREE.Object3D[] = [];
  private vicino = true;

  private constructor(readonly id: IdElicottero, modello: THREE.Object3D) {
    this.dati = ELICOTTERI[id];
    this.impianti = new Impianti(id === 'ch47' ? CONFIG.impianti.rampa : CONFIG.impianti.portellone);
    this.stato = new Stato(id);
    modello.position.y = -this.dati.suolo;
    this.radice.name = id;
    this.radice.add(modello);
    const nuovi = new Map<THREE.Material, THREE.Material>();
    // un nodo con più materiali diventa un gruppo di mesh: conta il nome del nodo
    const leggero = (o: THREE.Object3D) => Number(/_lod([12])(_\d+)?$/.exec(o.name)?.[1] ?? 0);
    modello.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        const vecchio = o.material as THREE.Material;
        if (!nuovi.has(vecchio)) nuovi.set(vecchio, materiale(vecchio, this.stato));
        o.material = nuovi.get(vecchio)!;
        this.originali.set(o, o.material);
        const m = o.material as THREE.MeshStandardMaterial;
        const vetro = m.transparent;
        const quale = Math.max(leggero(o), o.parent ? leggero(o.parent) : 0);
        // da lontano levette e lampadine sono più piccole di un puntino: delle luci accese si vede l'alone
        const minuta = MINUTI.test(o.name);
        if (quale === 0 || !minuta) this.livelli[quale]!.push(o);
        if (quale === 0 && minuta) this.minuti.push(o);
        o.visible = quale === 0;
        o.castShadow = !vetro && faOmbra(o.name, m.name, quale > 0);
        if (quale === 0 && o.castShadow && !faOmbra(o.name, m.name, true)) this.ombreMinute.push(o);
        o.receiveShadow = !vetro;
        if (m.map) m.map.anisotropy = 8;
      }
      if (Array.isArray(o.userData.asse)) {
        this.mobili.set(o.name, {
          nodo: o,
          riposo: o.quaternion.clone(),
          posizione: o.position.clone(),
          asse: new THREE.Vector3().fromArray(o.userData.asse as number[]),
          scorre: typeof o.userData.scorre === 'number' ? o.userData.scorre : null,
        });
      }
    });
    this.creaRotori();
    this.luci = new Luci(modello, this.stato);
    this.piloti = new Piloti(modello, this.stato);
    // le lampade hanno un materiale loro: va ricordato, altrimenti dopo la vista "parti" tornano di vetro spento
    for (const mesh of this.originali.keys()) this.originali.set(mesh, mesh.material as THREE.Material);
    if (modello.getObjectByName('cam_pilota')) {
      this.cruscotto = new Cruscotto(id);
      modello.add(this.cruscotto.mesh);
    }
    this.comeNelModello();
  }

  /** Sceglie il dettaglio in base a quanto grande appare, e aggiorna ciò che dipende dalla telecamera. */
  guardatoDa(camera: THREE.PerspectiveCamera, dt: number, inCabina: boolean): void {
    const lontano = camera.position.distanceTo(this.radice.position) * (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(CONFIG.disegno.campoVisivo / 2)));
    const [a, b] = CONFIG.aspetto.leggero;
    // un margine evita di cambiare avanti e indietro stando proprio sul confine
    const oltre = (soglia: number, gia: boolean) => lontano > soglia * (gia ? 0.94 : 1.06);
    const nuovo = this.livelli[2]!.length && oltre(b, this.livello >= 2) ? (oltre(CONFIG.aspetto.sagoma, this.livello === 3) ? 3 : 2) : this.livelli[1]!.length && oltre(a, this.livello >= 1) ? 1 : 0;
    const vicino = !oltre(CONFIG.aspetto.minuto, !this.vicino);
    if (nuovo !== this.livello || vicino !== this.vicino) {
      this.livello = nuovo;
      this.vicino = vicino;
      this.livelli.forEach((l, i) => l.forEach((o) => (o.visible = i === Math.min(nuovo, 2))));
      // lontanissimo restano solo fusoliera, vetri grandi e pale: il resto è più piccolo di un puntino
      if (nuovo === 3) for (const o of this.livelli[2]!) o.visible = this.siVedeDaLontano(o as THREE.Mesh);
      if (!vicino) for (const o of this.minuti) o.visible = false;
      for (const o of this.ombreMinute) o.castShadow = vicino;
    }
    this.piloti.inCabina(inCabina);
    // dal mondo all'elicottero, con l'origine sotto l'albero del rotore
    this.radice.updateWorldMatrix(true, true);
    this.stato.inverso.value.copy(this.radice.children[0]!.matrixWorld).invert();
    this.luci.anima(dt, this.impianti, this.veloce, camera.position);
    if (this.lettura) this.cruscotto?.aggiorna(dt, this.lettura, lontano < 14);
  }

  private siVedeDaLontano(o: THREE.Mesh): boolean {
    if (!/^(vernice|pale|meccanica)$/.test((o.material as THREE.Material).name)) return false;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    return o.geometry.boundingSphere!.radius > 1.3;
  }

  /** Una palla che contiene l'elicottero, per la mappa delle ombre. */
  corpo(): Corpo {
    const { raggio, avanti } = this.dati.ingombro;
    return { centro: new THREE.Vector3(0, 0, -avanti).applyMatrix4(this.modello.matrixWorld), raggio };
  }

  /** Le ombre dei rotori che girano veloci: quella di coda è l'ultima. */
  dischiOmbra(): DiscoOmbra[] {
    return [...this.rotori, ...(this.coda ? [this.coda] : [])].map((r) => r.ombra()).filter((d) => d !== null);
  }

  /** Ruote e pancia, che tolgono un pezzo di cielo al terreno lì sotto. */
  contatti(): Palla[] {
    const p = new THREE.Vector3();
    const ruote = this.dati.volo.ruote.map((r): Palla => [...this.mobili.get(r.ruota)!.nodo.getWorldPosition(p).toArray(), r.raggio * 1.15]);
    const { da, a, raggio, quante } = this.dati.pancia;
    const pancia = Array.from({ length: quante }, (_, i): Palla => {
      p.fromArray(da).lerp(new THREE.Vector3().fromArray(a), i / (quante - 1)).applyMatrix4(this.modello.matrixWorld);
      return [p.x, p.y, p.z, raggio];
    });
    return [...ruote, ...pancia];
  }

  private quale = -1;
  private pezzi = 0;

  /** In quale mappa delle ombre va: la sua, o quella del mondo. Chi sale a bordo dopo segue l'elicottero. */
  inStrato(s: number): void {
    const { length } = this.modello.children;
    if (s === this.quale && length === this.pezzi) return;
    this.quale = s;
    this.pezzi = length;
    strato(this.radice, s);
  }

  /** Il faro di atterraggio, se è acceso. */
  get faroAcceso(): FaroAcceso | null {
    return this.luci.faroAcceso();
  }

  get haLuci(): boolean {
    return this.luci.presenti;
  }

  /** Da 0 a 1: fermo o veloce. */
  private veloce = 0;
  private lettura: Lettura | null = null;

  private creaRotori(): void {
    const v = this.dati.volo;
    const corda = CONFIG.rotori.corda;
    const crea = (mozzo: string, raggio: number, larga: number, giri: number, senso: 1 | -1, coda: boolean): RotoreVisivo => {
      const piatto = this.mobili.get(mozzo.replace('mozzo', 'piatto')) ?? null;
      const m = this.mobili.get(mozzo)!;
      const pale: Pala[] = m.nodo.children
        .filter((o) => Array.isArray(o.userData.direzione))
        .map((o) => ({ nodo: o, riposo: o.quaternion.clone(), direzione: new THREE.Vector3().fromArray(o.userData.direzione as number[]).normalize() }));
      return new RotoreVisivo(m.nodo, m.riposo, pale, raggio, larga, giri, senso, coda, coda ? 0 : CONFIG.rotori.battimento[this.id], piatto);
    };
    for (const r of v.rotori) this.rotori.push(crea(r.mozzo, r.raggio, corda[this.id], v.giri, r.senso, false));
    if (v.coda) this.coda = crea(v.coda.mozzo, v.coda.raggio, corda.seahawkCoda, v.coda.giri, 1, true);
  }

  /** Tremito della fusoliera al passaggio delle pale: cresce prendendo velocità e con un carico pesante. */
  private vibra(volo: Volo, dt: number): void {
    const c = CONFIG.telecamere.tremito;
    const kmh = volo.letture.aria * 3.6;
    const carico = volo.traino ? limita(volo.traino.massa / volo.traino.capacita, 0, 1.2) : 0;
    const forza = volo.giri ** 2 * (c.fermo + c.traslazione * Math.exp(-(((kmh - 35) / 14) ** 2)) + c.veloce * limita(kmh / 260, 0, 1.2) ** 2 + c.carico * carico);
    this.tremito = (this.tremito + dt * (this.dati.volo.giri / 60) * this.dati.rotori[0]!.pale.length * volo.giri) % 64;
    const t = this.tremito * 2 * Math.PI;
    this.radice.position.y += forza * Math.sin(t);
    this.radice.rotateX(forza * 0.12 * Math.sin(t + 1.1));
    this.radice.rotateZ(forza * 0.16 * Math.sin(t * 0.75));
  }

  /** Mette l'elicottero nello stato calcolato dalla fisica. `k` = quanto manca al prossimo passo (0-1). */
  anima(volo: Volo, k: number, dt: number): void {
    const { prima: a, adesso: b } = volo;
    const misto = (x: number, y: number) => x + (y - x) * k;
    this.radice.quaternion.slerpQuaternions(a.rotazione, b.rotazione, k);
    this.radice.position.set(0, this.dati.suolo, 0).applyQuaternion(this.radice.quaternion).add(new THREE.Vector3().lerpVectors(a.posizione, b.posizione, k));
    this.vibra(volo, dt);

    const piega = this.impianti.pieghe.t;
    // la fase riparte da zero ogni mille giri: in quel passo non si interpola
    const giro = (x: number, y: number) => (y < x ? y : misto(x, y));
    this.rotori.forEach((r, i) => {
      const [da, db] = [a.dischi[i]!, b.dischi[i]!];
      r.anima(giro(a.fase, b.fase), volo.giri, { avanti: misto(da.avanti, db.avanti), destra: misto(da.destra, db.destra), carico: misto(da.carico, db.carico), passo: misto(da.passo, db.passo) }, piega);
    });
    this.coda?.anima(giro(a.faseCoda, b.faseCoda), volo.giri, { avanti: 0, destra: 0, carico: 0, passo: 0 }, piega);

    const ruote = this.dati.volo.ruote;
    ruote.forEach((r, i) => {
      // da fermo l'ammortizzatore è schiacciato come nel modello; in volo la ruota scende
      const scende = r.corsa - misto(a.ruote[i]!.schiaccia, b.ruote[i]!.schiaccia);
      const ruota = this.mobili.get(r.ruota)!;
      const gamba = this.mobili.get(r.ammortizzatore)!;
      ruota.nodo.position.copy(ruota.posizione);
      ruota.nodo.position.y -= scende;
      ruota.nodo.quaternion.copy(ruota.riposo).multiply(new THREE.Quaternion().setFromAxisAngle(ruota.asse, -misto(a.ruote[i]!.gira, b.ruote[i]!.gira)));
      if (r.braccio) gamba.nodo.quaternion.copy(gamba.riposo).multiply(new THREE.Quaternion().setFromAxisAngle(gamba.asse, Math.atan2(scende, r.braccio)));
      else gamba.nodo.position.copy(gamba.posizione).setY(gamba.posizione.y - scende);
    });

    // il piatto oscillante segue i comandi del disco
    const piatto = this.mobili.get('piatto_oscillante');
    const d = b.dischi[0]!;
    if (piatto) piatto.nodo.quaternion.copy(piatto.riposo).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-d.avanti, 0, -d.destra)));
    const c = volo.comandi;
    const l = volo.letture;
    const cloche = new THREE.Euler(-0.16 * c.avanti, 0, -0.16 * c.destra);
    const collettivo = new THREE.Euler(0.35 * limita(l.passo, 0, 1), 0, 0);
    const pedali = limita(c.gira, -1, 1);
    for (const n of [1, 2]) {
      this.gira(`cloche_${n}`, cloche);
      this.gira(`collettivo_${n}`, collettivo);
      this.gira(`pedale_${n}_dx`, new THREE.Euler(-0.3 * pedali, 0, 0));
      this.gira(`pedale_${n}_sx`, new THREE.Euler(0.3 * pedali, 0, 0));
    }
    this.piloti.presenti = !volo.vuoto;
    this.piloti.anima(dt, {
      cloche: new THREE.Quaternion().setFromEuler(cloche),
      collettivo: new THREE.Quaternion().setFromEuler(collettivo),
      pedali,
      virata: limita(-l.omega.y * 1.6, -1, 1) * (volo.parcheggiato ? 0 : 1),
      fermo: l.suolo < 2,
    });
    // stabilizzatore del Seahawk: giù da fermo, in linea oltre i 70 km/h e per ripiegarsi; il motore elettrico ci mette un momento
    const meta = volo.motore.stato === 'spento' ? 1 : 1 - gradino(l.aria * 3.6, 45, 95);
    this.stabilizzatore += limita(meta - this.stabilizzatore, -0.35 * dt, 0.35 * dt);
    this.gira('stabilizzatore', new THREE.Euler(CONFIG.rotori.stabilizzatore * THREE.MathUtils.DEG2RAD * this.stabilizzatore * (1 - fase('stabilizzatore', piega)), 0, 0));
    this.disponi();

    this.stato.su.value.set(0, 1, 0).applyQuaternion(this.radice.quaternion);
    this.veloce = gradino(l.aria, 15, 45);
    if (this.cruscotto) {
      const assetto = new THREE.Euler().setFromQuaternion(this.radice.quaternion, 'YXZ');
      this.lettura = {
        velocita: l.aria * 3.6,
        quota: l.quota,
        altezza: Math.max(0, l.altezza),
        verticale: l.verticale,
        prua: l.prua,
        beccheggio: assetto.x,
        rollio: -assetto.z,
        giri: volo.giri,
        coppia: volo.motore.erogata / volo.motore.massima,
        carburante: volo.carburante,
        pieno: volo.carattere.carburante,
        gancio: volo.traino?.tiro ?? 0,
        acceso: volo.motore.stato === 'acceso' || volo.motore.stato === 'avviamento',
        avaria: volo.motore.salute < 0.99,
        portellone: this.impianti.portellone.t > 0,
        porta: this.impianti.porta.t > 0,
        luci: this.impianti.luci,
        faro: this.impianti.faro,
        ripiegato: !this.impianti.prontoAlVolo,
        hovering: c.hovering,
        tempo: volo.tempo,
      };
    }
  }

  /** Il modello è disegnato con portellone e rampa aperti e la porta chiusa. */
  private comeNelModello(): void {
    this.impianti.azzera();
    this.impianti.portellone.subito(1);
  }

  /** Portellone, rampa, porta, semiali dello stabilizzatore e coda nella posizione decisa dagli impianti. */
  private disponi(): void {
    const c = CONFIG.impianti;
    const { portellone, porta: anta, pieghe } = this.impianti;
    const RAD = THREE.MathUtils.DEG2RAD;
    // la rampa si chiude salendo; la porta si apre in due: la metà bassa si ribalta fuori e fa da scaletta, quella alta scorre sotto il soffitto
    const r = rampa(portellone.t);
    this.gira('rampa', new THREE.Euler(r.piano, 0, 0));
    this.gira('rampa_alette', new THREE.Euler(r.passerelle, 0, 0));
    this.gira('porta_ant_dx', new THREE.Euler(0, 0, -c.gradiPorta.bassa * RAD * anta.posto));
    this.gira('porta_ant_dx_alta', new THREE.Euler(0, 0, c.gradiPorta.alta * RAD * anta.posto));
    const porta = this.mobili.get('portellone_dx');
    // nel modello il portellone è aperto: chiuso sta più avanti
    if (porta) porta.nodo.position.copy(porta.posizione).setZ(porta.posizione.z - c.corsaPortellone * (1 - portellone.posto));
    const ali = fase('semiali', pieghe.t) * c.semiali * THREE.MathUtils.DEG2RAD;
    for (const [nome, verso] of [['stab_sx', -1], ['stab_dx', 1]] as const) {
      const p = this.mobili.get(nome);
      if (p) p.nodo.quaternion.copy(p.riposo).multiply(new THREE.Quaternion().setFromAxisAngle(TIRA_SU, ali * verso));
    }
    this.gira('coda_pieghevole', new THREE.Euler(0, -fase('coda', pieghe.t) * c.coda * THREE.MathUtils.DEG2RAD, 0));
  }

  private gira(nome: string, e: THREE.Euler): void {
    const p = this.mobili.get(nome);
    if (p) p.nodo.quaternion.copy(p.riposo).multiply(new THREE.Quaternion().setFromEuler(e));
  }

  /** Rimette rotori e pale com'erano nel modello (vetrina). */
  fermaPale(): void {
    for (const r of this.rotori) r.ferma();
    this.coda?.ferma();
    this.comeNelModello();
    this.disponi();
  }

  /** Il modello, con l'origine e gli assi della fisica: qui si attacca chi viaggia a bordo. */
  get modello(): THREE.Object3D {
    return this.radice.children[0]!;
  }

  /** Dopo un urto le pale si staccano dal mozzo. */
  nascondiPale(si: boolean): void {
    for (const r of this.rotori) r.nascondi(si);
  }

  /** Pale come oggetti separati, nella posizione in cui si trovano ora nel mondo. */
  copiaPale(): THREE.Object3D[] {
    this.radice.updateWorldMatrix(true, true);
    const copie: THREE.Object3D[] = [];
    for (const [nome, p] of this.mobili) {
      if (!nome.startsWith('pala_') || nome.startsWith('pala_coda')) continue;
      const copia = p.nodo.clone();
      copia.traverse((o) => {
        const vera = p.nodo.getObjectByName(o.name) as THREE.Mesh | undefined;
        if (o instanceof THREE.Mesh && vera) o.material = this.originali.get(vera) ?? o.material;
      });
      p.nodo.matrixWorld.decompose(copia.position, copia.quaternion, copia.scale);
      copia.visible = true;
      copie.push(copia);
    }
    return copie;
  }

  static async carica(id: IdElicottero, renderer: THREE.WebGPURenderer, dettagli: Dettagli, avanzamento: (byte: number) => void): Promise<Elicottero> {
    const scena = await leggiGlb(ELICOTTERI[id].file, `il modello ${ELICOTTERI[id].nome}`, renderer, avanzamento);
    dettagli.raccogli(scena);
    return new Elicottero(id, scena);
  }

  /** Muove le parti di un gruppo: `gradi` attorno al perno, oppure una frazione della corsa se la parte scorre. */
  muovi(gruppo: GruppoParti, gradi: number, massimo: number): void {
    for (const nome of gruppo.nodi) {
      const p = this.mobili.get(nome);
      // le pale seguono già il loro mozzo: si muovono da sole solo se il mozzo non è nel gruppo
      if (!p || (p.nodo.parent && gruppo.nodi.includes(p.nodo.parent.name))) continue;
      if (p.scorre !== null) p.nodo.position.copy(p.posizione).addScaledVector(p.asse, -(p.scorre * Math.abs(gradi)) / massimo);
      else p.nodo.quaternion.copy(p.riposo).multiply(new THREE.Quaternion().setFromAxisAngle(p.asse, THREE.MathUtils.degToRad(gradi)));
    }
  }

  /** Fa brillare un gruppo di parti: 0 = normale, 1 = al massimo. */
  evidenzia(gruppo: GruppoParti, quanto: number): void {
    const m = this.tinte.get(gruppo);
    if (m) m.emissiveIntensity = CONFIG.vetrina.bagliore * (1 + 2 * quanto);
  }

  /** Colora ogni gruppo di parti mobili; il corpo diventa grigio. */
  mostraParti(attivo: boolean): void {
    if (!this.colori) {
      const corpo = new THREE.MeshStandardMaterial({ color: 0x5d656b, roughness: 0.75 });
      const daNodo = new Map(this.dati.parti.flatMap((g) => {
        const m = new THREE.MeshStandardMaterial({ color: g.colore, emissive: g.colore, emissiveIntensity: CONFIG.vetrina.bagliore, roughness: 0.6 });
        this.tinte.set(g, m);
        return g.nodi.map((n) => [n, m] as const);
      }));
      this.colori = new Map([...this.originali.keys()].map((mesh) => {
        let o: THREE.Object3D | null = mesh;
        while (o && !daNodo.has(o.name)) o = o.parent;
        return [mesh, (o && daNodo.get(o.name)) ?? corpo];
      }));
    }
    for (const [mesh, m] of this.originali) mesh.material = attivo ? this.colori.get(mesh)! : m;
  }
}
