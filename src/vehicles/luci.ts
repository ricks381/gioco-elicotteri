import * as THREE from 'three/webgpu';
import { color, float, uniform, uv } from 'three/tsl';
import { CONFIG } from '../config';
import type { FaroAcceso } from '../fx/nuvola';
import type { Impianti } from './impianti';
import type { Stato } from './materiali';

type Tipo = 'fissa' | 'lampo' | 'faro' | 'vano';
/** Colori delle lampade: rosso a sinistra, verde a destra, bianco in coda, rosso lampeggiante; plafoniere del vano di carico. */
const LAMPADE: Record<string, { colore: number; tipo: Tipo; alone: number; ritardo?: number }> = {
  luce_rossa: { colore: 0xff1c10, tipo: 'fissa', alone: 0.5 },
  luce_verde: { colore: 0x12ff5a, tipo: 'fissa', alone: 0.5 },
  luce_bianca: { colore: 0xfff2dc, tipo: 'fissa', alone: 0.45 },
  luce_anticoll_1: { colore: 0xff2a14, tipo: 'lampo', alone: 1.5 },
  luce_anticoll_2: { colore: 0xff2a14, tipo: 'lampo', alone: 1.5, ritardo: 0.5 },
  luce_faro: { colore: 0xfff0d2, tipo: 'faro', alone: 1.6 },
  luce_vano: { colore: 0xffe2b8, tipo: 'vano', alone: 0 },
};

/** Il vano di carico del Chinook, nelle misure del modello: chi guarda da qui è dentro. */
const VANO = new THREE.Box3(new THREE.Vector3(-1.35, -1.2, -5.3), new THREE.Vector3(1.35, 1.34, 7));
const OCCHIO = new THREE.Vector3();

interface Lampada {
  tipo: Tipo;
  ritardo: number;
  accesa: { value: number };
  alone: THREE.Sprite | null;
}

/** Lampade, aloni e faro di atterraggio di un elicottero. */
export class Luci {
  private readonly lampade: Lampada[] = [];
  private readonly faro: THREE.SpotLight | null = null;
  private readonly perno: THREE.Object3D | null;
  private tempo = 0;
  private alza = 0;
  private giro = 0;

  constructor(modello: THREE.Object3D, private readonly stato: Stato) {
    const c = CONFIG.luci;
    for (const [nome, l] of Object.entries(LAMPADE)) {
      const nodo = modello.getObjectByName(nome);
      if (!nodo) continue;
      const accesa = uniform(0);
      const vetro = new THREE.MeshStandardNodeMaterial({ name: nome, color: l.colore, roughness: 0.12 });
      vetro.emissiveNode = color(l.colore).mul(accesa).mul(l.tipo === 'vano' ? c.plafoniere : c.lampade);
      nodo.traverse((o) => o instanceof THREE.Mesh && (o.material = vetro));
      if (!l.alone) {
        this.lampade.push({ tipo: l.tipo, ritardo: 0, accesa, alone: null });
        continue;
      }

      const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
      const r = uv().sub(0.5).length().mul(2);
      const morbida = float(1).sub(r).clamp(0, 1);
      m.colorNode = color(l.colore).mul(morbida.pow(3).add(morbida.pow(14).mul(6))).mul(accesa).mul(c.alone * 9);
      const alone = new THREE.Sprite(m);
      alone.scale.setScalar(l.alone);
      alone.renderOrder = 8;
      alone.visible = false;
      alone.name = 'alone';
      nodo.add(alone);
      this.lampade.push({ tipo: l.tipo, ritardo: l.ritardo ?? 0, accesa, alone });
      if (l.tipo === 'faro') {
        // resta sempre nella scena, anche spento: aggiungerlo al volo farebbe ricompilare tutti i materiali
        this.faro = new THREE.SpotLight(l.colore, 0, c.faro.portata, THREE.MathUtils.degToRad(c.faro.apertura), 0.9, 2);
        nodo.add(this.faro, this.faro.target);
        this.faro.position.set(0, 0, 0);
        this.faro.target.position.set(0, 0, -10);
      }
    }
    this.perno = modello.getObjectByName('faro') ?? null;
    // prima gira ai lati, poi si alza: così l'orizzonte del fascio resta dritto
    this.perno?.rotation.reorder('YXZ');
  }

  get presenti(): boolean {
    return this.lampade.length > 0;
  }

  /** `occhio` = telecamera: di fianco e da dietro il faro non abbaglia. */
  anima(dt: number, s: Impianti, volo: number, occhio: THREE.Vector3): void {
    const c = CONFIG.luci;
    this.tempo += dt;
    const giro = 60 / c.lampi;
    // il vano si illumina quando si apre qualcosa, con le luci accese, e quando ci si guarda da dentro: al buio non si vedrebbe nulla
    const qui = OCCHIO.copy(occhio).applyMatrix4(this.stato.inverso.value);
    const vano = s.luci || s.portellone.t > 0 || s.porta.t > 0 || VANO.containsPoint(qui) ? 1 : 0;
    this.stato.vano.value += (vano - this.stato.vano.value) * (1 - Math.exp(-dt / 0.18));
    for (const l of this.lampade) {
      let quanto = 0;
      if (l.tipo === 'fissa') quanto = s.luci ? 1 : 0;
      else if (l.tipo === 'lampo') {
        const t = (this.tempo + l.ritardo * giro) % giro;
        quanto = s.luci ? Math.exp(-((t / c.lampo) ** 2) * 1.2) + Math.exp(-(((t - giro) / 0.03) ** 2)) : 0;
      } else quanto = l.tipo === 'vano' ? this.stato.vano.value : s.faro ? 1 : 0;
      l.accesa.value = quanto;
      if (!l.alone) continue;
      let alone = quanto;
      if (l.tipo === 'faro' && quanto) {
        const n = l.alone.parent!;
        const verso = new THREE.Vector3(0, 0, -1).transformDirection(n.matrixWorld);
        const a = occhio.clone().sub(new THREE.Vector3().setFromMatrixPosition(n.matrixWorld)).normalize().dot(verso);
        alone = THREE.MathUtils.smoothstep(a, 0.35, 0.97);
        l.alone.scale.setScalar(0.4 + 3.2 * alone * alone);
      }
      l.alone.visible = alone > 0.01;
      if (l.alone.visible) {
        // l'alone si sposta un poco verso l'occhio, altrimenti la fusoliera lo taglierebbe a metà
        const n = l.alone.parent!;
        const verso = n.worldToLocal(occhio.clone());
        l.alone.position.copy(verso.setLength(Math.min(verso.length() * 0.5, Math.max(0.3, l.alone.scale.x * 0.6))));
      }
    }
    if (this.perno) {
      // spento sta chiuso contro la pancia; acceso guarda il suolo, e in velocità più avanti
      const meta = s.faro ? s.mira.alto - (c.faro.inclinazione - c.faro.alzaInVolo * volo) : 78;
      const lato = s.faro ? -s.mira.giro : 0;
      // arrivato a posto non si tocca più: nella vetrina lo può muovere chi guarda le parti
      if (Math.abs(meta - this.alza) + Math.abs(lato - this.giro) > 0.05) {
        // esce e rientra piano, ma quando lo si orienta segue subito la mano
        const k = 1 - Math.exp(-dt / (s.faro && Math.abs(meta - this.alza) < 12 ? 0.12 : 0.45));
        this.alza += (meta - this.alza) * k;
        this.giro += (lato - this.giro) * k;
        this.perno.rotation.x = THREE.MathUtils.degToRad(this.alza);
        this.perno.rotation.y = THREE.MathUtils.degToRad(this.giro);
      }
    }
    if (this.faro) this.faro.intensity = s.faro ? c.faro.forza : 0;
  }

  /** Il faro di atterraggio, se è acceso: illumina anche la polvere sospesa. */
  faroAcceso(): FaroAcceso | null {
    const f = this.faro;
    if (!f || f.intensity === 0) return null;
    const p = f.getWorldPosition(new THREE.Vector3());
    return { p, verso: f.target.getWorldPosition(new THREE.Vector3()).sub(p).normalize(), colore: f.color.clone().multiplyScalar(f.intensity), bordo: Math.cos(f.angle) };
  }
}
