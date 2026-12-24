import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import type { Ostacolo } from '../physics/mondo';
import type { Onde } from '../physics/onde';
import { Cantiere, dado, pasta } from './cantiere';
import { LUOGHI } from './luoghi';
import { gozzo, peschereccio, vela } from './mezzi';
import { Mobili } from './mobili';
import type { Muratura } from './muratura';
import { BANCHINA, PONTILI } from './porto';
import type { Rilievo } from './rilievo';

type Tipo = 'gozzo' | 'vela' | 'peschereccio';
/** Lunghezza e larghezza di ogni barca. */
const MISURE: Record<Tipo, [number, number]> = { gozzo: [5.6, 1.95], vela: [9.4, 2.9], peschereccio: [13.5, 4.1] };
const COLORI = ['#e9e6dc', '#24507a', '#a83a2c', '#e9e6dc', '#2f6f63', '#d9a43a', '#e9e6dc', '#3b3f45'].map((c) => pasta('vernice', c));

interface Barca {
  tipo: Tipo;
  x: number;
  z: number;
  giro: number;
  /** Metri al secondo e raggio del giro che fa: ferme all'ormeggio se manca. */
  rotta?: { veloce: number; raggio: number; cx: number; cz: number; fase: number };
}

/** Barche all'ormeggio e al largo: stanno sull'acqua che si vede, con la stessa funzione delle onde. */
export class Barche {
  readonly gruppo = new THREE.Group();
  readonly ostacoli: Ostacolo[] = [];
  private readonly flotte: { mobili: Mobili; barche: Barca[]; centro: THREE.Vector3; fino: number }[] = [];
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();

  constructor(muratura: Muratura, private readonly rilievo: Rilievo) {
    const caso = dado(612);
    const porto: Barca[] = [];
    PONTILI.forEach((z, i) => {
      for (const lato of [-1, 1]) {
        // la barca grande sta sul lato del pontile dove c'è più spazio
        let x = BANCHINA - 6;
        while (x > BANCHINA - 52) {
          const c = caso();
          const tipo: Tipo = i === 0 && lato > 0 ? (c < 0.6 ? 'peschereccio' : 'gozzo') : c < 0.45 ? 'gozzo' : 'vela';
          const [l, w] = MISURE[tipo];
          x -= w / 2 + 0.6;
          if (caso() < 0.78) porto.push({ tipo, x, z: z + lato * (1.9 + l / 2), giro: (lato > 0 ? Math.PI : 0) + (caso() - 0.5) * 0.08 });
          x -= w / 2 + 0.9 + caso() * 1.8;
        }
      }
    });
    this.flotta(muratura, 'barche', porto, caso, 1700);
    for (const b of porto) {
      const [l, w] = MISURE[b.tipo];
      this.ostacoli.push({ forma: 'scatola', x: b.x, y: 0.1, z: b.z, mezzi: [w / 2, b.tipo === 'gozzo' ? 0.5 : 1, l / 2], giro: b.giro });
      if (b.tipo === 'vela') this.ostacoli.push({ forma: 'cilindro', x: b.x - Math.sin(b.giro) * 0.9, y: 6.4, z: b.z - Math.cos(b.giro) * 0.9, raggio: 0.15, mezzaAltezza: 6 });
      if (b.tipo === 'peschereccio') this.ostacoli.push({ forma: 'scatola', x: b.x + Math.sin(b.giro) * 2.3, y: 1.7, z: b.z + Math.cos(b.giro) * 2.3, mezzi: [1.3, 1.2, 1.5], giro: b.giro });
    }
    const f = LUOGHI.faro;
    const largo: Barca[] = [{ tipo: 'gozzo', x: f.x + 98, z: f.z + 4.4, giro: Math.PI / 2 }];
    for (const [tipo, cx, cz, raggio, veloce] of [['peschereccio', -1500, 420, 210, 2.6], ['peschereccio', -1900, -1500, 260, 2.2], ['vela', -1250, 1500, 300, 2.8], ['vela', -1750, 900, 340, 3.1], ['vela', -2300, 260, 240, 2.5]] as const) {
      largo.push({ tipo, x: cx, z: cz, giro: 0, rotta: { veloce, raggio, cx, cz, fase: caso() * 6.28 } });
    }
    this.flotta(muratura, 'barche-largo', largo, caso, 3800);
  }

  private flotta(muratura: Muratura, nome: string, barche: Barca[], caso: () => number, fino: number): void {
    const pezzi = barche.map((b) => {
      const c = new Cantiere();
      ({ gozzo, vela, peschereccio })[b.tipo](c, COLORI[Math.floor(caso() * COLORI.length)]!);
      return c;
    });
    const mobili = new Mobili(muratura, nome, pezzi);
    this.gruppo.add(mobili.mesh);
    const centro = new THREE.Box3().setFromPoints(barche.map((b) => new THREE.Vector3(b.x, 0, b.z))).getCenter(new THREE.Vector3());
    this.flotte.push({ mobili, barche, centro, fino });
  }

  aggiorna(camera: THREE.Vector3, onde: Onde, tempo: number): void {
    for (const f of this.flotte) {
      f.mobili.mesh.visible = camera.distanceTo(f.centro) < f.fino;
      if (!f.mobili.mesh.visible) continue;
      f.barche.forEach((b, i) => {
        let [x, z, giro] = [b.x, b.z, b.giro];
        if (b.rotta) {
          const a = b.rotta.fase + (tempo * b.rotta.veloce) / b.rotta.raggio;
          [x, z, giro] = [b.rotta.cx + Math.cos(a) * b.rotta.raggio, b.rotta.cz + Math.sin(a) * b.rotta.raggio, -a - Math.PI];
        } else {
          // tira gli ormeggi piano piano
          giro += Math.sin(tempo * 0.31 + i * 1.7) * 0.02;
          x += Math.sin(tempo * 0.23 + i) * 0.12;
        }
        const [l, w] = MISURE[b.tipo];
        const [s, c] = [Math.sin(giro), Math.cos(giro)];
        const quota = (av: number, de: number) => {
          const [px, pz] = [x - s * av + c * de, z - c * av - s * de];
          return onde.altezza(px, pz, -this.rilievo.altezza(px, pz));
        };
        const [prua, poppa, dx, sx] = [quota(l * 0.38, 0), quota(-l * 0.38, 0), quota(0, w * 0.8), quota(0, -w * 0.8)];
        const rollio = Math.atan2(dx - sx, w * 1.6) * 0.8 + Math.sin(tempo * (1.5 - l * 0.05) + i * 2.1) * CONFIG.mare.dondolio * (b.tipo === 'vela' ? 1.5 : 1) * Math.min(1.5, onde.stato);
        this.p.set(x, (prua + poppa + dx + sx) / 4, z);
        this.q.setFromEuler(new THREE.Euler(Math.atan2(prua - poppa, l * 0.76), giro, rollio, 'YXZ'));
        f.mobili.poni(i, this.p, this.q);
      });
    }
  }
}
