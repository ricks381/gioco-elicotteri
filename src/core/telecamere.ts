import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { angolo, caso, gradino, insegui, limita, mescola, rumore1 } from '../physics/numeri';
import type { Corda } from '../physics/corda';
import type { MondoFisico } from '../physics/mondo';
import type { Volo } from '../physics/volo';
import type { Motore } from './motore';
import { Riquadro } from './riquadro';

export const TELECAMERE = ['esterna', 'abitacolo', 'gancio', 'portellone', 'cinematica', 'foto'] as const;
export type Telecamera = (typeof TELECAMERE)[number];

const RAD = Math.PI / 180;

/** Radianti in più, uno dopo l'altro, con cui la telecamera esterna prova a passare sopra un edificio. */
const SCAVALCA = [0, 0.2, 0.4, 0.65, 0.9, 1.15];

/** Le sei telecamere del volo. Seguono la posizione interpolata dell'elicottero. */
export class Telecamere {
  tipo: Telecamera = 'esterna';
  /** Sguardo scelto col dito: giro e altezza in radianti, zoom come moltiplicatore. */
  private readonly dito = { giro: 0, alto: 0, zoom: 1, fermo: 0, tocca: false, rientra: false };
  private readonly esterna = { prua: 0, distanza: 1, alto: 0, pende: 0, scavalca: 0, corta: 1, meta: 0, bersaglio: new THREE.Vector3(), pronta: false };
  private readonly fissa = { posizione: new THREE.Vector3(), numero: 0, da: 0, fov: 40, coperta: 0 };
  private readonly libera = { posizione: new THREE.Vector3(), giro: 0, alto: 0, rollio: 0, fov: 45 };
  private tempo = 0;
  private scossa = 0;

  /** Punto a terra da tenere in vista quando ci si arriva sopra (l'obiettivo di una missione). */
  meta: { x: number; z: number } | null = null;

  constructor(private readonly motore: Motore, private readonly mondo: MondoFisico) {}

  scegli(t: Telecamera): void {
    const { camera } = this.motore;
    if (t === 'foto') {
      const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
      Object.assign(this.libera, { giro: e.y, alto: e.x, rollio: 0, fov: camera.fov });
      this.libera.posizione.copy(camera.position);
    }
    // uscendo dalle foto si torna esattamente dov'era
    if (this.tipo !== 'foto' && t !== 'foto') Object.assign(this.dito, { giro: 0, alto: 0, zoom: 1, fermo: 0, rientra: false });
    if (t !== 'esterna') this.esterna.pronta = false;
    if (t === 'cinematica') this.fissa.numero = 0;
    this.tipo = t;
  }

  /** Riparte dalla posizione attuale dell'elicottero, senza scie dal punto precedente. */
  azzera(): void {
    Object.assign(this.dito, { giro: 0, alto: 0, zoom: 1, fermo: 0, tocca: false, rientra: false });
    this.esterna.pronta = false;
    this.fissa.numero = 0;
  }

  /** Vibrazione breve dopo un urto, da 0 a 1. */
  scuoti(quanto: number): void {
    this.scossa = Math.max(this.scossa, quanto);
  }

  /** Trascinamento di un dito, in frazioni dello schermo. */
  trascina(dx: number, dy: number): void {
    const d = this.dito;
    d.fermo = 0;
    d.rientra = false;
    if (this.tipo === 'foto') {
      this.libera.giro += dx * 1.6 * (this.libera.fov / 45);
      this.libera.alto = limita(this.libera.alto + dy * 1.2 * (this.libera.fov / 45), -1.5, 1.5);
      return;
    }
    const dentro = this.tipo === 'abitacolo' || this.tipo === 'portellone';
    const forza = dentro ? 1 : -1;
    d.giro += dx * 3.4 * forza;
    d.alto += dy * 2 * forza;
    if (dentro) {
      d.giro = limita(d.giro, -2.3, 2.3);
      d.alto = limita(d.alto, -1.1, 0.8);
    } else d.alto = limita(d.alto, -0.42, 1.25);
  }

  /** Due dita: `scala` > 1 allarga (avvicina), più lo spostamento comune delle dita. */
  pizzica(scala: number, dx = 0, dy = 0): void {
    this.dito.fermo = 0;
    if (this.tipo === 'foto') {
      const { camera } = this.motore;
      this.libera.posizione.addScaledVector(new THREE.Vector3(-1, 0, 0).applyQuaternion(camera.quaternion), dx * 16).addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion), dy * 12);
      this.libera.posizione.addScaledVector(new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion), Math.log(scala) * 14);
      return;
    }
    this.dito.zoom = limita(this.dito.zoom / scala, 0.45, 3);
  }

  /** Levetta: come un dito che trascina, alla velocità scelta. `x` a destra, `y` in su, da -1 a 1. */
  guarda(x: number, y: number, dt: number): void {
    if (x === 0 && y === 0) return;
    const { giro, alto } = CONFIG.controller.telecamera;
    this.trascina((-x * giro * dt) / 3.4, (y * alto * dt) / 2);
  }

  /** Positivo avvicina. */
  avvicina(quanto: number, dt: number): void {
    if (quanto === 0) return;
    const { foto, telecamera } = CONFIG.controller;
    if (this.tipo === 'foto') this.libera.fov = limita(this.libera.fov * Math.exp(-quanto * foto.zoom * dt), 10, 80);
    else this.pizzica(Math.exp(quanto * telecamera.zoom * dt));
  }

  /** Lo sguardo torna morbido dov'era all'inizio, zoom compreso. */
  ricentra(): void {
    this.dito.rientra = true;
  }

  /** Telecamera delle foto: di lato, avanti e in alto, da -1 a 1. */
  sposta(lato: number, avanti: number, su: number, dt: number): void {
    const { muovi, sale } = CONFIG.controller.foto;
    const f = this.libera;
    const passo = new THREE.Vector3(lato, 0, -avanti).applyAxisAngle(new THREE.Vector3(0, 1, 0), f.giro).multiplyScalar(muovi * dt);
    f.posizione.add(passo.setY(su * sale * dt));
  }

  /** Inclina l'orizzonte delle foto, in radianti: positivo a sinistra. */
  inclina(quanto: number): void {
    this.libera.rollio = limita(this.libera.rollio + quanto, -Math.PI / 2, Math.PI / 2);
  }

  /** Un orizzonte quasi dritto torna dritto. */
  raddrizza(): void {
    if (Math.abs(this.libera.rollio) < 3 * RAD) this.libera.rollio = 0;
  }

  tieni(tocca: boolean): void {
    this.dito.tocca = tocca;
  }

  /** Occhio della telecamera del gancio, sotto la pancia. */
  occhioGancio(volo: Volo, p: THREE.Vector3, q: THREE.Quaternion, corda: Corda): THREE.Vector3 {
    const [x, y, z] = volo.dati.volo.gancio;
    const c = CONFIG.telecamere;
    // al verricello si guarda da fuori del portellone, accanto al cavo
    const da = (corda.tipo === 'verricello' ? corda.punto.clone().add(new THREE.Vector3(...c.verricello)) : new THREE.Vector3(x, y, z - c.gancioAvanti)).applyQuaternion(q).add(p);
    da.y = Math.max(da.y, volo.letture.quota - volo.letture.altezza + 0.25);
    return da;
  }

  /** `p`, `q` = posizione e rotazione interpolate dell'elicottero; `corda` e `gancio` = ciò che gli pende sotto. */
  aggiorna(dt: number, volo: Volo, p: THREE.Vector3, q: THREE.Quaternion, corda: Corda, gancio: THREE.Vector3): void {
    const { camera } = this.motore;
    const l = volo.letture;
    const c = CONFIG.telecamere;
    this.tempo += dt;
    this.scossa = insegui(this.scossa, 0, 0.25, dt);
    const d = this.dito;
    if (!d.tocca) d.fermo += dt;
    if (d.rientra) {
      d.giro = insegui(angolo(d.giro), 0, 0.14, dt);
      d.alto = insegui(d.alto, 0, 0.14, dt);
      d.zoom = insegui(d.zoom, 1, 0.14, dt);
      if (Math.abs(d.giro) + Math.abs(d.alto) + Math.abs(d.zoom - 1) < 0.002) Object.assign(d, { giro: 0, alto: 0, zoom: 1, rientra: false });
    }
    let fov: number = c.campoVisivo;
    const dati = volo.dati.volo;
    // metri tra l'elicottero e il punto più basso di ciò che è appeso
    const pende = corda.riposto ? 0 : Math.max(0, p.y - gancio.y) + (corda.carico ? corda.carico.apice.y : 0.3);

    switch (this.tipo) {
      case 'esterna': {
        const e = this.esterna;
        const lontano = dati.rotori.length > 1 ? c.distanza.ch47 : c.distanza.seahawk;
        const corre = gradino(l.suolo, 8, 70);
        const muove = l.suolo > 5 ? Math.atan2(l.velocita.x, -l.velocita.z) : l.prua;
        // guarda un po' verso dove si va, non solo dove punta il muso
        const verso = l.prua + limita(angolo(muove - l.prua), -0.5, 0.5) * gradino(l.suolo, 5, 20) * 0.6;
        if (!e.pronta) {
          Object.assign(e, { prua: verso, distanza: lontano, alto: 0, pende, scavalca: 0, corta: 1, meta: 0 });
          e.bersaglio.copy(p);
        }
        e.prua += angolo(verso - e.prua) * (1 - Math.exp(-dt / c.ritardoPrua));
        e.distanza = insegui(e.distanza, lontano * (1 + 0.32 * corre), 0.8, dt);
        // il bersaglio resta un filo indietro: così si sente quando l'elicottero accelera
        const segue = p.clone().addScaledVector(l.velocita, -c.ritardo);
        e.bersaglio.lerp(segue, 1 - Math.exp(-dt / 0.12));
        if (e.bersaglio.distanceTo(p) > 14) e.bersaglio.copy(segue);
        if (!d.tocca && d.fermo > 2.5 && l.suolo > 7) {
          d.giro = insegui(angolo(d.giro), 0, 0.9, dt);
          d.alto = insegui(d.alto, 0, 0.9, dt);
        }
        const giro = e.prua + d.giro;
        // sopra il punto dove posarsi sale e guarda in basso: altrimenti il cerchio sparisce sotto l'elicottero
        const g = c.guardaMeta;
        const m = this.meta;
        const metri = m ? Math.hypot(m.x - p.x, m.z - p.z) : Infinity;
        e.meta = insegui(e.meta, m && corda.riposto ? gradino(l.altezza, g.altezza[0]!, g.altezza[1]!) * (1 - gradino(metri, g.distanza[1]!, g.distanza[0]!)) : 0, 0.9, dt);
        const alto = c.elevazione * RAD + d.alto + e.meta * g.gradi * RAD;
        // con la corda calata si allontana e guarda più in basso, fino a tenere insieme elicottero e carico
        e.pende = insegui(e.pende, pende, 0.9, dt);
        const r = (e.distanza * (1 + e.meta * g.allarga) + e.pende * c.allarga) * d.zoom;
        const bersaglio = e.bersaglio.clone();
        bersaglio.y += 1.1 + r * 0.03 - e.pende * c.segueCarico;
        const da = (su: number, quanto = 1) => {
          const a = Math.min(alto + su, 1.5);
          return new THREE.Vector3(-Math.sin(giro) * Math.cos(a), Math.sin(a), Math.cos(giro) * Math.cos(a)).multiplyScalar(r * quanto).add(bersaglio);
        };
        // mai dentro un edificio: lo scavalca dall'alto, e intanto si avvicina all'elicottero
        let [su, libera] = [0, 0];
        for (const prova of SCAVALCA) {
          const via = this.mondo.via(bersaglio, da(prova), 0.6);
          if (via > libera + 0.02) [su, libera] = [prova, via];
          if (via === 1) break;
        }
        e.scavalca = e.pronta ? insegui(e.scavalca, su, su > e.scavalca ? 0.18 : 0.9, dt) : su;
        const corta = Math.max(this.mondo.via(bersaglio, da(e.scavalca), 0.6), Math.min(1, c.vicinissima / r));
        e.corta = e.pronta && corta > e.corta ? insegui(e.corta, corta, 0.5, dt) : corta;
        e.pronta = true;
        const pos = da(e.scavalca, e.corta);
        // mai dentro il terreno, nemmeno quando sale tra la telecamera e l'elicottero
        let minimo = -Infinity;
        for (const t of [0, 0.25, 0.5]) minimo = Math.max(minimo, (this.mondo.superficie(mescola(pos.x, bersaglio.x, t), mescola(pos.z, bersaglio.z, t)) + 1.4 - bersaglio.y * t) / (1 - t));
        const alza = Math.max(0, minimo - pos.y);
        e.alto = alza > e.alto ? insegui(e.alto, alza, 0.05, dt) : insegui(e.alto, alza, 0.6, dt);
        pos.y = Math.max(pos.y + e.alto, this.mondo.superficie(pos.x, pos.z) + 1);
        camera.position.copy(pos);
        camera.up.set(0, 1, 0);
        if (e.meta > 0.001) {
          // a metà tra l'elicottero e il suolo che ha sotto
          const via = Math.hypot(bersaglio.x - pos.x, bersaglio.z - pos.z);
          const giu = (y: number) => Math.atan2(pos.y - y, via);
          const mezzo = mescola(giu(bersaglio.y), giu(p.y - l.altezza), g.giu * e.meta);
          bersaglio.y = pos.y - Math.tan(Math.min(mezzo, 1.45)) * via;
        }
        camera.lookAt(bersaglio);
        fov = c.campoVisivo + 7 * corre;
        break;
      }
      case 'abitacolo':
      case 'portellone': {
        const interno = this.tipo === 'abitacolo';
        const da = new THREE.Vector3(...(interno ? dati.occhi : dati.portellone.da));
        const guarda = new THREE.Quaternion();
        if (interno) {
          if (!d.tocca && d.fermo > 3 && l.suolo > 5) (d.giro = insegui(d.giro, 0, 0.7, dt)), (d.alto = insegui(d.alto, 0, 0.7, dt));
          guarda.setFromEuler(new THREE.Euler(d.alto - c.abbassaInterno * RAD, d.giro, 0, 'YXZ'));
          fov = c.campoInterno / Math.max(0.8, 1 / d.zoom);
        } else {
          const m = new THREE.Matrix4().lookAt(da, new THREE.Vector3(...dati.portellone.verso), new THREE.Vector3(0, 1, 0));
          guarda.setFromEuler(new THREE.Euler(d.alto, d.giro, 0, 'YXZ')).premultiply(new THREE.Quaternion().setFromRotationMatrix(m));
          fov = c.campoInterno;
        }
        // vibrazione leggera dei rotori, più forte attorno ai 35 km/h e nell'anello di vortice
        const kmh = l.aria * 3.6;
        const trema = volo.giri * (0.35 + 1.1 * Math.exp(-(((kmh - 35) / 12) ** 2)) + 3 * l.vortice) * c.vibrazione;
        const t = this.tempo * 13;
        da.x += trema * rumore1(t, 91);
        da.y += trema * 1.5 * rumore1(t, 92);
        camera.position.copy(da.applyQuaternion(q).add(p));
        camera.quaternion.copy(q).multiply(guarda);
        break;
      }
      case 'gancio': {
        const da = this.occhioGancio(volo, p, q, corda);
        // guarda dritto in basso, con il muso verso l'alto dello schermo
        fov = Riquadro.punta(camera, corda, da, corda.riposto ? da.clone().setY(l.quota - l.altezza) : gancio, l.prua, d.zoom);
        break;
      }
      case 'cinematica': {
        const f = this.fissa;
        let via = f.posizione.distanceTo(p);
        // se qualcosa resta in mezzo per più di un attimo, l'operatore cambia posto
        f.coperta = f.numero > 0 && !this.mondo.siVede(f.posizione, p, volo.corpo) ? f.coperta + dt : 0;
        if (f.numero === 0 || this.tempo - f.da > c.durataFissa || via > Math.max(150, l.suolo * 5) || (f.coperta > 0.7 && this.tempo - f.da > 1.5)) {
          for (let prove = 0; prove < 9; prove++) {
            this.scegliFissa(p, l.velocita, l.prua);
            if (this.mondo.siVede(f.posizione, p, volo.corpo, prove < 6 ? 6 : 0)) break;
          }
          f.coperta = 0;
          via = f.posizione.distanceTo(p);
        }
        f.posizione.y = Math.max(f.posizione.y, this.mondo.superficie(f.posizione.x, f.posizione.z) + 1.2);
        camera.position.copy(f.posizione);
        camera.up.set(0, 1, 0);
        camera.lookAt(p.x, p.y + 0.8 - pende * 0.42, p.z);
        // come un operatore con lo zoom: l'elicottero riempie sempre una buona parte dell'immagine
        f.fov = insegui(f.fov, limita((2 * Math.atan(((volo.id === 'ch47' ? 19 : 15) + pende * 0.9) / Math.max(10, via))) / RAD, 9, 50), 0.5, dt);
        fov = f.fov * d.zoom;
        break;
      }
      case 'foto': {
        const f = this.libera;
        f.posizione.y = Math.max(f.posizione.y, this.mondo.superficie(f.posizione.x, f.posizione.z) + 0.4);
        const da = f.posizione.clone().sub(p);
        if (da.length() > 220) f.posizione.copy(p).add(da.setLength(220));
        camera.position.copy(f.posizione);
        camera.quaternion.setFromEuler(new THREE.Euler(f.alto, f.giro, f.rollio, 'YXZ'));
        fov = f.fov;
        break;
      }
    }
    if (this.scossa > 0.01 && this.tipo !== 'foto') {
      const t = this.tempo * 16;
      camera.position.x += this.scossa * 0.35 * rumore1(t, 95);
      camera.position.y += this.scossa * 0.35 * rumore1(t, 96);
    }
    if (Math.abs(camera.fov - fov) > 0.02) {
      camera.fov = limita(fov, 8, 85);
      this.motore.inquadra();
    }
    camera.updateMatrixWorld();
  }

  private scegliFissa(p: THREE.Vector3, v: THREE.Vector3, prua: number): void {
    const f = this.fissa;
    f.numero++;
    f.da = this.tempo;
    const veloce = Math.hypot(v.x, v.z);
    const s = f.numero;
    const verso = veloce > 3 ? Math.atan2(v.x, -v.z) : prua + (caso(s, 81) - 0.5) * 5;
    const avanti = veloce > 3 ? Math.min(150, veloce * 3.4) : 24 + 14 * caso(s, 82);
    const lato = (caso(s, 83) < 0.5 ? -1 : 1) * (veloce > 3 ? 14 + 22 * caso(s, 84) : 0);
    f.posizione.set(p.x + Math.sin(verso) * avanti + Math.cos(verso) * lato, 0, p.z - Math.cos(verso) * avanti + Math.sin(verso) * lato);
    const suolo = this.mondo.superficie(f.posizione.x, f.posizione.z);
    // una volta da terra, una volta alla sua altezza
    const sopra = p.y - suolo;
    f.posizione.y = suolo + (s % 3 === 0 && sopra > 15 ? sopra + 5 : Math.min(sopra * 0.35 + 1.8, 9));
  }
}
