import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import type { MondoFisico } from '../physics/mondo';
import { AUTO } from './aeroporto';
import { Cantiere, dado, pasta } from './cantiere';
import { P } from './edifici';
import { LUOGHI } from './luoghi';
import { autobotte, autobus, berlina, camion, carrello, furgone, trattorino, utilitaria } from './mezzi';
import { Mobili } from './mobili';
import type { Muratura } from './muratura';
import type { Rilievo } from './rilievo';
import { fitta, STRADE } from './strade';

/** Un anello percorso sempre nello stesso senso: andata sulla corsia di destra, ritorno sull'altra. */
class Anello {
  readonly lungo: number;
  private readonly somma: number[] = [0];
  /** Velocità massima in ogni punto, in metri al secondo. */
  private readonly limite: number[];

  constructor(readonly punti: [number, number][], massima: (x: number, z: number) => number) {
    const n = punti.length;
    for (let i = 0; i < n; i++) {
      const [a, b] = [punti[i]!, punti[(i + 1) % n]!];
      this.somma.push(this.somma[i]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    this.lungo = this.somma[n]!;
    const curva = punti.map((p, i) => {
      const [a, b] = [punti[(i + n - 1) % n]!, punti[(i + 1) % n]!];
      const [u, v] = [Math.atan2(p[0] - a[0], p[1] - a[1]), Math.atan2(b[0] - p[0], b[1] - p[1])];
      const gira = Math.abs(Math.atan2(Math.sin(v - u), Math.cos(v - u)));
      const raggio = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 / Math.max(gira, 1e-3);
      return Math.max(1.6, Math.min(massima(...p), Math.sqrt(2.4 * raggio)));
    });
    // si frena prima della curva, non dentro
    this.limite = [...curva];
    for (let giro = 0; giro < 2; giro++) for (let i = n - 1; i >= 0; i--) {
      const passo = this.somma[i + 1]! - this.somma[i]!;
      this.limite[i] = Math.min(this.limite[i]!, Math.sqrt(this.limite[(i + 1) % n]! ** 2 + 2 * 1.6 * passo));
    }
  }

  a(s: number): { x: number; z: number; limite: number } {
    const n = this.punti.length;
    const q = ((s % this.lungo) + this.lungo) % this.lungo;
    let [lo, hi] = [0, n - 1];
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (this.somma[m]! <= q) lo = m;
      else hi = m - 1;
    }
    const [a, b] = [this.punti[lo]!, this.punti[(lo + 1) % n]!];
    const f = (q - this.somma[lo]!) / Math.max(1e-6, this.somma[lo + 1]! - this.somma[lo]!);
    return { x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, limite: this.limite[lo]! };
  }
}

function anello(linea: [number, number][], corsia: number, massima: (x: number, z: number) => number): Anello {
  const n = linea.length;
  const lato = (i: number, k: number): [number, number] => {
    const [a, b] = [linea[Math.max(0, i - 1)]!, linea[Math.min(n - 1, i + 1)]!];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [linea[i]![0] - ((b[1] - a[1]) / d) * k, linea[i]![1] + ((b[0] - a[0]) / d) * k];
  };
  // in fondo si gira su un piccolo tondo
  const tondo = (i: number, avanti: number): [number, number][] => {
    const [p, q] = [linea[i]!, linea[i - avanti]!];
    const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    const [dx, dz] = [(p[0] - q[0]) / d, (p[1] - q[1]) / d];
    return [1, 2, 3, 4, 5].map((k) => {
      const t = (k / 6) * Math.PI;
      const [de, av] = [Math.cos(t) * corsia, Math.sin(t) * corsia * 1.6];
      return [p[0] - dz * de + dx * av, p[1] + dx * de + dz * av];
    });
  };
  const andata = linea.map((_, i) => lato(i, corsia));
  const ritorno = linea.map((_, i) => lato(n - 1 - i, -corsia));
  return new Anello([...andata, ...tondo(n - 1, 1), ...ritorno, ...tondo(0, -1)], massima);
}

interface Mezzo {
  via: Anello;
  s: number;
  v: number;
  lungo: number;
  largo: number;
  /** Sta attaccato al mezzo che lo precede nell'elenco, a questa distanza. */
  rimorchio?: number;
  x: number;
  z: number;
  avantiX: number;
  avantiZ: number;
  corpo?: ReturnType<MondoFisico['aggiungi']> | null;
}

/** Auto, camion e corriera sulle strade, e mezzi di servizio che girano piano in aeroporto. Un solo disegno. */
export class Traffico {
  readonly mobili: Mobili;
  private readonly mezzi: Mezzo[] = [];
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly e = new THREE.Euler();

  constructor(muratura: Muratura, private readonly rilievo: Rilievo) {
    const caso = dado(98);
    const linea = (...nomi: [string, boolean?][]) => nomi.map(([nome, contro]) => {
      const punti = STRADE.find((s) => s.nome === nome)!.punti;
      return fitta(contro ? [...punti].reverse() : punti, 6);
    }).reduce((prima, l) => {
      // una strada può finire a metà di quella dopo: si prosegue dal punto più vicino
      const [x, z] = prima.at(-1)!;
      const quanto = l.map((p) => Math.hypot(p[0] - x, p[1] - z));
      return [...prima, ...l.slice(quanto.indexOf(Math.min(...quanto)) + 1)];
    });
    const c = CONFIG.traffico;
    const { paese } = LUOGHI;
    const strada = (x: number, z: number) => (Math.hypot(x - paese.x, z - paese.z) < 260 ? c.paese : c.strada);
    const costa = anello(linea(['costiera nord'], ['paese-porto'], ['costiera sud']), 1.75, strada);
    const est = anello(linea(['paese-aeroporto'], ['aeroporto-est']), 1.75, strada);
    const porto = anello(linea(['porto-aeroporto'], ['paese-aeroporto'], ['aeroporto-est']), 1.75, strada);
    const pezzi: Cantiere[] = [];
    const metti = (via: Anello, s: number, disegna: (c: Cantiere) => void, lungo: number, largo = 1.8, rimorchio?: number) => {
      const p = new Cantiere();
      disegna(p);
      pezzi.push(p);
      this.mezzi.push({ via, s, v: 0, lungo, largo, rimorchio, x: 0, z: 0, avantiX: 0, avantiZ: -1 });
    };
    const colore = () => AUTO[Math.floor(caso() * AUTO.length)]!;
    for (const [via, quante] of [[costa, c.auto.costa], [est, c.auto.est], [porto, c.auto.porto]] as const) {
      for (let i = 0; i < quante; i++) {
        const s = ((i + 0.2 + caso() * 0.6) / quante) * via.lungo;
        const t = caso();
        if (i === 1) metti(via, s, (p) => (via === est ? autobus(p, pasta('vernice', '#d7dcde'), pasta('vernice', '#2f6db0')) : camion(p, colore(), pasta('vernice', '#5a6a58'))), via === est ? 12 : 8.4, 2.5);
        else if (t < 0.5) metti(via, s, (p) => berlina(p, colore()), 4.4);
        else if (t < 0.8) metti(via, s, (p) => utilitaria(p, colore()), 3.6);
        else metti(via, s, (p) => furgone(p, colore()), 5.3, 2);
      }
    }
    metti(anello(linea(['segheria']), 0.9, () => c.sterrata), 300, (p) => camion(p, pasta('vernice', '#7a2f22'), pasta('vernice', '#6b5a3c')), 8.4, 2.5);
    metti(anello(linea(['deserto']), 0.9, () => c.sterrata), 900, (p) => furgone(p, pasta('vernice', '#b9a983')), 5.3, 2);
    // aeroporto: strada di servizio lungo la recinzione
    const servizio = anello(fitta([[996.5, 1806], [996.5, 1950], [996.5, 2092]], 5), 1.6, () => c.aeroporto);
    metti(servizio, 20, (p) => autobotte(p, P.bianco, P.acciaio), 8.6, 2.5);
    metti(servizio, 210, (p) => trattorino(p, P.giallo), 3.2, 1.6);
    for (const [k, col] of [P.verde, P.legno].entries()) metti(servizio, 0, (p) => carrello(p, col), 2.6, 1.6, k ? 3.5 : 3.9);
    metti(servizio, 420, (p) => furgone(p, P.giallo), 5.3, 2);
    this.mobili = new Mobili(muratura, 'traffico', pezzi);
  }

  /** `elicottero` = dove sta quello che vola, con l'altezza dal suolo: chi guida si ferma se è basso davanti a loro. */
  aggiorna(camera: THREE.Vector3, dt: number, elicottero: { p: THREE.Vector3; alto: number } | null, mondo: MondoFisico | null): void {
    const freno = CONFIG.traffico.frenata;
    this.mezzi.forEach((m, i) => {
      const prima = this.mezzi[i - 1]!;
      if (m.rimorchio) m.s = prima.s - m.rimorchio;
      else {
        let voluta = m.via.a(m.s).limite;
        const ferma = (x: number, z: number, spazio: number) => {
          const [dx, dz] = [x - m.x, z - m.z];
          const avanti = dx * m.avantiX + dz * m.avantiZ;
          const fianco = Math.abs(dx * m.avantiZ - dz * m.avantiX);
          if (avanti > 0 && avanti < spazio + 30 && fianco < (spazio > 20 ? 26 : 2)) voluta = Math.min(voluta, Math.sqrt(Math.max(0, 2 * freno * 0.6 * (avanti - spazio))));
        };
        for (const [j, o] of this.mezzi.entries()) if (j !== i && o.avantiX * m.avantiX + o.avantiZ * m.avantiZ > 0) ferma(o.x, o.z, (m.lungo + o.lungo) / 2 + 3);
        if (elicottero && elicottero.alto < 16) ferma(elicottero.p.x, elicottero.p.z, 34);
        m.v += THREE.MathUtils.clamp(voluta - m.v, -freno * dt, 1.7 * dt);
        m.s += m.v * dt;
      }
      const [a, b] = [m.via.a(m.s + m.lungo * 0.32), m.via.a(m.s - m.lungo * 0.32)];
      const d = Math.hypot(a.x - b.x, a.z - b.z) || 1;
      [m.x, m.z, m.avantiX, m.avantiZ] = [(a.x + b.x) / 2, (a.z + b.z) / 2, (a.x - b.x) / d, (a.z - b.z) / d];
      const lontano = Math.hypot(camera.x - m.x, camera.z - m.z) > CONFIG.traffico.vista;
      const su = m.via.punti.length < 200 ? 0.11 : 0.1;
      const [ya, yb] = lontano ? [0, 0] : [this.rilievo.altezza(a.x, a.z), this.rilievo.altezza(b.x, b.z)];
      this.p.set(m.x, (ya + yb) / 2 + su, m.z);
      this.q.setFromEuler(this.e.set(Math.atan2(ya - yb, d), Math.atan2(-m.avantiX, -m.avantiZ), 0, 'YXZ'));
      this.mobili.poni(i, this.p, this.q, lontano ? 0 : 1);
      this.solido(m, mondo, elicottero);
    });
  }

  /** Vicino all'elicottero un'auto ferma è solida come un muro; quando riparte torna libera. */
  private solido(m: Mezzo, mondo: MondoFisico | null, elicottero: { p: THREE.Vector3; alto: number } | null): void {
    const serve = !!mondo && !!elicottero && elicottero.alto < 60 && m.v < 0.05 && Math.hypot(elicottero.p.x - m.x, elicottero.p.z - m.z) < 90;
    if (serve && !m.corpo) {
      const alta = m.lungo > 6 ? 1.6 : 0.75;
      m.corpo = mondo!.aggiungi({ forma: 'scatola', x: m.x, y: this.p.y + alta, z: m.z, mezzi: [m.largo / 2, alta, m.lungo / 2], giro: Math.atan2(-m.avantiX, -m.avantiZ) });
    } else if (!serve && m.corpo) {
      mondo?.togli(m.corpo);
      m.corpo = null;
    }
  }
}
