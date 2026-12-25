import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { CONFIG } from '../config';
import { GRAVITA, angolo, avvicina, gradino, insegui, limita, mescola } from './numeri';

const RAD = Math.PI / 180;

/** Comandi del pilota, già passati per la curva di sensibilità: da -1 a 1. */
export interface Comandi {
  /** Assistita: sali / scendi. */
  su: number;
  /** Rotazione: destra positiva. */
  gira: number;
  avanti: number;
  destra: number;
  /** Realistica: leva del collettivo, da 0 a 1. */
  collettivo: number;
  /** Hovering automatico. */
  hovering: boolean;
}

export const comandiFermi = (): Comandi => ({ su: 0, gira: 0, avanti: 0, destra: 0, collettivo: 0, hovering: false });

export type Modalita = 'assistita' | 'realistica';
export type Carattere = typeof CONFIG.volo.seahawk | typeof CONFIG.volo.ch47;

/** Quello che il pilota automatico legge dagli strumenti. */
export interface Strumenti {
  posizione: Vector3;
  rotazione: Quaternion;
  /** Velocità rispetto al suolo, assi del mondo. */
  velocita: Vector3;
  /** Rotazione, assi dell'elicottero. */
  omega: Vector3;
  prua: number;
  /** Velocità dell'aria. */
  aria: number;
  /** Altezza delle ruote dalla superficie. */
  altezza: number;
  /** Quota della superficie sotto l'elicottero. */
  suolo: number;
  /** Frazione del peso sostenuta dalle ruote. */
  appoggio: number;
  massa: number;
  /** Accelerazioni note da compensare, assi dell'elicottero: resistenza dell'aria e spinta laterale della coda. */
  disturbo: Vector3;
  /** Inclinazione media in avanti dei rotori, in radianti. */
  albero: number;
  /** Potenza richiesta rispetto al massimo. */
  potenza: number;
  /** Tiro delle corde, assi del mondo, in newton. */
  trazione: Vector3;
  /** Metri sotto il carico appeso, o null se non ce n'è; e quanto pende sotto l'elicottero. */
  sottoCarico: number | null;
  pende: number;
  /** Quota del terreno lungo la rotta, tra tot secondi. */
  davanti: (secondi: number) => number;
  pronto: boolean;
  /** In aria senza motori: di quanti m/s bisogna scendere in più perché l'aria tenga il rotore a regime (negativo = se ne può scendere di meno). Null = i motori vanno. */
  sostegno: number | null;
}

/** Cosa chiede ai rotori: spinta totale (o passo diretto) e momento, assi dell'elicottero. */
export interface Ordini {
  spinta: number | null;
  passo: number;
  momento: Vector3;
  /** Compensa da solo la coppia del rotore con quello di coda. */
  compensaCoppia: boolean;
  /** Anche a giri bassi si dà tutto il passo: è l'ultimo istante prima di toccare. */
  tutto?: boolean;
}

/** Legge di pilotaggio: trasforma i movimenti delle dita in richieste ai rotori. */
export class Controllo {
  modalita: Modalita = 'assistita';
  /** A terra con il rotore scarico. */
  posato = true;
  /** Punto tenuto dall'hovering, o null se l'elicottero si sta ancora fermando. */
  puntoFisso: { x: number; z: number } | null = null;
  quotaFissa: number | null = null;

  private becch = 0;
  private roll = 0;
  private pruaFissa: number | null = null;
  private readonly somma = new Vector3();
  private readonly tenuta = new Vector3();
  private tempoATerra = 0;

  constructor(private readonly c: Carattere) {}

  azzera(): void {
    this.posato = true;
    this.puntoFisso = null;
    this.quotaFissa = null;
    this.becch = this.roll = 0;
    this.pruaFissa = null;
    this.somma.set(0, 0, 0);
    this.tenuta.set(0, 0, 0);
    this.tempoATerra = 0;
  }

  /** Già in volo: tiene quota, prua e assetto attuali. */
  inVolo(prua: number, albero: number): void {
    this.azzera();
    this.posato = false;
    this.pruaFissa = prua;
    this.becch = albero;
  }

  passo(dt: number, s: Strumenti, k: Comandi): Ordini {
    const automatico = this.modalita === 'assistita' || k.hovering;
    return automatico ? this.assistita(dt, s, k) : this.realistica(dt, s, k);
  }

  /** Nessun livellamento: la leva comanda la velocità di rotazione, poi l'assetto resta dov'è. Il resto è compito del pilota. */
  private realistica(dt: number, s: Strumenti, k: Comandi): Ordini {
    const c = this.c;
    this.posato = s.appoggio > 0.3 && k.collettivo < 0.3;
    // passando all'automatico si riparte dall'assetto che c'è
    const e = new Euler().setFromQuaternion(s.rotazione, 'YXZ');
    this.becch = e.x;
    this.roll = -e.z;
    this.quotaFissa = this.puntoFisso = this.pruaFissa = null;
    this.somma.set(0, 0, 0);
    const vuole = new Vector3(-k.avanti * c.rapidita * 1.3, -k.gira * c.ruota, -k.destra * c.rapidita * 2).multiplyScalar(RAD);
    const a = vuole.sub(s.omega);
    // tiene l'assetto contro il vento relativo; sull'imbardata no: la coppia la compensa il pilota
    if (s.appoggio > 0.1) this.tenuta.set(0, 0, 0);
    this.tenuta.x = limita(this.tenuta.x + a.x * dt, -0.3, 0.3);
    this.tenuta.z = limita(this.tenuta.z + a.z * dt, -0.3, 0.3);
    a.addScaledVector(this.tenuta, 1.6);
    a.multiplyScalar(c.prontezza * 0.55).multiplyScalar(1 - Math.min(1, s.appoggio * 1.2));
    return { spinta: null, passo: k.collettivo, momento: this.momento(a), compensaCoppia: false };
  }

  private momento(a: Vector3): Vector3 {
    const [ix, iy, iz] = this.c.inerzia;
    return new Vector3(a.x * ix, a.y * iy, a.z * iz);
  }

  private assistita(dt: number, s: Strumenti, k: Comandi): Ordini {
    const c = this.c;
    const plana = s.sostegno !== null && !this.posato;
    if (!s.pronto && !plana) {
      this.azzera();
      return { spinta: 0, passo: 0, momento: new Vector3(), compensaCoppia: true };
    }
    // velocità in avanti e verso destra, rispetto alla prua
    const cp = Math.cos(s.prua);
    const sp = Math.sin(s.prua);
    const vf = s.velocita.x * sp - s.velocita.z * cp;
    const vr = s.velocita.x * cp + s.velocita.z * sp;
    const piano = Math.hypot(vf, vr);
    const fermeDita = k.avanti === 0 && k.destra === 0;

    // --- a terra: il rotore resta scarico finché non si chiede di salire
    // su un pendio può toccare con due ruote sole: se si continua a scendere, si appoggia lo stesso
    if ((s.appoggio > 0.22 && k.su <= 0) || (s.appoggio > 0.03 && k.su < 0 && Math.abs(s.velocita.y) < 0.4)) this.tempoATerra += dt;
    else this.tempoATerra = 0;
    if (this.tempoATerra > 0.25) this.posato = true;
    if (k.su > 0.06) this.posato = false;
    if (this.posato) {
      const quota = s.posizione.y;
      this.azzera();
      this.quotaFissa = quota;
      return { spinta: 0, passo: 0, momento: new Vector3(), compensaCoppia: true };
    }

    // --- quota
    let vy: number;
    if (k.su !== 0) {
      vy = k.su > 0 ? k.su * c.sale : k.su * c.scende;
      this.quotaFissa = null;
    } else {
      // rilasciando la leva prima si ferma, poi tiene la quota a cui è arrivato
      if (this.quotaFissa === null && Math.abs(s.velocita.y) < 0.5) this.quotaFissa = s.posizione.y + s.velocita.y * 0.3;
      vy = this.quotaFissa === null ? 0 : limita((this.quotaFissa - s.posizione.y) * 0.9, -3, 3);
    }
    // da fermi si scende piano (anello di vortice) e vicino a terra pianissimo
    const lenta = 1 - gradino(s.aria, 8, 16);
    // in realistica l'anello di vortice c'è davvero: l'hovering ne resta lontano già mentre frena
    const cautela = this.modalita === 'realistica' ? 1 - gradino(s.aria, 15, 24) : 0;
    vy = Math.max(vy, -mescola(mescola(c.scende, Math.min(4.5, c.scende), lenta), CONFIG.comandi.hoveringScende, cautela), -(0.55 + 0.4 * Math.max(0, s.altezza)));
    // con un carico appeso la potenza che resta per frenare è poca: si rallenta molto prima, e lo si posa piano
    const peso = Math.max(0, -s.trazione.y) / (s.massa * GRAVITA);
    if (s.sottoCarico !== null && peso > 0.01) vy = Math.max(vy, -mescola(c.scende, 2.5, limita(peso / 0.7, 0, 1)), -(0.5 + mescola(0.4, 0.16, limita(peso / 0.6, 0, 1)) * s.sottoCarico));
    // il terreno sale davanti: l'assistenza sale con lui, invece di andarci contro
    if (piano > 7) {
      const margine = (k.su < 0 ? 4 : 9) + (s.sottoCarico === null ? 0 : s.pende);
      const ruote = s.suolo + s.altezza;
      let serve = -Infinity;
      for (const t of [0.8, 1.6, 2.6, 4, 6]) serve = Math.max(serve, (s.davanti(t) + margine - ruote) / t);
      if (serve > vy) {
        vy = Math.min(serve, c.sale * 1.5);
        this.quotaFissa = null;
      }
    }
    let ay = limita((vy - s.velocita.y) * 1.6, -c.spintaVerticale, c.spintaVerticale);
    let rotta: number | null = null;
    if (plana) ({ ay, rotta } = this.planata(s, k, vf));

    // --- velocità richiesta
    const veloce = gradino(vf, 9, 20);
    let tf: number;
    let tr: number;
    const fine = k.hovering ? CONFIG.comandi.hoveringMassimo : Infinity;
    if (rotta !== null) {
      this.puntoFisso = this.quotaFissa = null;
      tf = rotta;
      tr = k.destra * c.lato * 0.5;
    } else if (fermeDita) {
      if (!this.puntoFisso && piano < 1.2) this.puntoFisso = { x: s.posizione.x + s.velocita.x * 0.9, z: s.posizione.z + s.velocita.z * 0.9 };
      if (this.puntoFisso) {
        const dx = (this.puntoFisso.x - s.posizione.x) * c.tienePosizione;
        const dz = (this.puntoFisso.z - s.posizione.z) * c.tienePosizione;
        tf = limita(dx * sp - dz * cp, -4, 4);
        tr = limita(dx * cp + dz * sp, -4, 4);
      } else tf = tr = 0;
    } else {
      this.puntoFisso = null;
      tf = limita(k.avanti > 0 ? k.avanti * c.avanti : k.avanti * c.indietro, -fine, fine);
      tr = limita(k.destra * c.lato, -fine, fine);
    }

    // --- accelerazione richiesta, con i limiti di assetto dell'elicottero
    const g = GRAVITA;
    const tira = gradino(-k.avanti, 0.1, 0.8);
    // quando la potenza è al limite, prima viene la quota e poi la velocità
    const sforzo = 1 - 0.75 * gradino(s.potenza, 0.88, 1.02);
    const spinge = plana ? g * Math.tan(c.tiraGradi * RAD) : g * Math.tan(c.acceleraGradi * RAD) * (k.hovering ? 0.35 : mescola(0.3, 1, Math.abs(k.avanti))) * sforzo;
    const frena = g * Math.tan((plana ? mescola(c.tiraGradi, 8, gradino(s.altezza, 60, 110)) : mescola(k.hovering ? c.tiraGradi * 0.75 : c.frenaGradi, c.tiraGradi, tira)) * RAD);
    const guadagno = c.frenaVelocita * mescola(1, 0.6, veloce);
    let af = limita((tf - vf) * guadagno, -frena, Math.max(spinge, 1.2));
    const laterale = g * Math.tan(c.acceleraGradi * 0.8 * RAD);
    let ar = limita((tr - vr) * guadagno, -laterale, laterale);
    // correzione lenta degli errori costanti (vento, assetto), tenuta negli assi del mondo
    const accumula = (1 - veloce) * (Math.abs(tf - vf) < 3 && Math.abs(tr - vr) < 3 ? 1 : 0) * (s.appoggio > 0.05 ? 0 : 1);
    const ki = (guadagno * guadagno * 0.3 * dt * accumula) / (1 + 2.5 * peso);
    this.somma.x = limita(this.somma.x + ((tf - vf) * sp + (tr - vr) * cp) * ki, -1.6, 1.6);
    this.somma.z = limita(this.somma.z + (-(tf - vf) * cp + (tr - vr) * sp) * ki, -1.6, 1.6);
    const { trazione: t } = s;
    af += this.somma.x * sp - this.somma.z * cp + s.disturbo.z - (t.x * sp - t.z * cp) / s.massa;
    ar += this.somma.x * cp + this.somma.z * sp - s.disturbo.x - (t.x * cp + t.z * sp) / s.massa;
    // con un peso appeso la spinta è più grande: per la stessa accelerazione basta inclinarsi meno
    const leggero = 1 / (1 + peso);
    af *= leggero;
    ar *= leggero;

    // --- assetto richiesto: beccheggio (muso su positivo) e rollio (destra giù positivo)
    let becch = Math.atan2(-af, g) + s.albero;
    const bassa = gradino(s.altezza, 1, 9);
    becch = limita(becch, -mescola(7, (plana ? c.tiraGradi : c.acceleraGradi) + 8, bassa) * RAD, mescola(9, c.tiraGradi + 4, bassa) * RAD);
    const daFermo = Math.atan2(ar, g);
    const inVirata = k.destra * c.virataGradi * RAD - (Math.abs(k.destra) < 0.05 ? limita(vr * 0.02, -0.12, 0.12) : 0);
    // planando ci si raddrizza molto prima: all'ultimo non c'è potenza per rimediare
    const inclina = mescola(6, c.virataGradi, plana ? gradino(s.altezza, 8, 40) : bassa) * RAD;
    const roll = limita(mescola(daFermo, inVirata, veloce), -inclina, inclina);
    const passoAssetto = c.rapidita * RAD * dt;
    this.becch = avvicina(this.becch, becch, passoAssetto * mescola(0.4, 1, limita(Math.abs(becch - this.becch) / 0.08, 0, 1)));
    this.roll = avvicina(this.roll, roll, passoAssetto * 1.7 * mescola(0.4, 1, limita(Math.abs(roll - this.roll) / 0.08, 0, 1)));

    // --- prua: ferma da soli, coordinata in virata
    // planando, a un passo da terra non si gira più: toccando di traverso ci si ribalta
    const vRuota = k.gira * c.ruota * RAD * (plana ? gradino(s.altezza, 2, 15) : 1);
    let giro: number;
    if (veloce < 0.15 && k.gira === 0) {
      this.pruaFissa ??= angolo(s.prua - s.omega.y * 0.35);
      giro = limita(angolo(this.pruaFissa - s.prua) * 1.1, -c.ruota * RAD, c.ruota * RAD);
    } else {
      this.pruaFissa = null;
      const deriva = Math.atan2(vr, Math.max(vf, 5));
      const coordinata = (g * Math.tan(this.roll)) / Math.max(vf, 12) + deriva * 0.9;
      giro = mescola(vRuota, coordinata + vRuota * 0.3, veloce);
    }

    const voluto = new Quaternion().setFromEuler(new Euler(this.becch, -s.prua, -this.roll, 'YXZ'));
    const e = s.rotazione.clone().invert().multiply(voluto);
    const segno = e.w < 0 ? -2 : 2;
    const omega = new Vector3(0, -giro, 0).applyQuaternion(s.rotazione.clone().invert());
    omega.x += e.x * segno * c.assetto;
    omega.z += e.z * segno * c.assetto;
    const a = omega.sub(s.omega).multiplyScalar(c.prontezza);
    a.y = limita(a.y, -1.6, 1.6);
    a.multiplyScalar(1 - Math.min(1, s.appoggio * 1.3));

    const su = Math.max(0.5, new Vector3(0, 1, 0).applyQuaternion(s.rotazione).y);
    return { spinta: Math.max(0, (s.massa * (g + ay) - Math.min(0, s.trazione.y)) / su), passo: 0, momento: this.momento(a), compensaCoppia: true, tutto: plana };
  }

  /**
   * Motori spenti: si scende quanto basta perché l'aria tenga il rotore a regime, avanzando. Vicino a terra si alza il muso
   * per frenare, e l'energia rimasta nelle pale attutisce l'arrivo. Il pilota sceglie solo dove andare.
   */
  private planata(s: Strumenti, k: Comandi, vf: number): { ay: number; rotta: number } {
    const p = CONFIG.volo.planata;
    const h = Math.max(0, Math.min(s.altezza, s.suolo + s.altezza - s.davanti(1.2)) - 1);
    const vy = s.velocita.y;
    // la discesa più veloce che da qui si riesce ancora a fermare: per sé, e per il carico che tocca prima
    const daFermare = (tocca: number, metri: number) => -Math.sqrt(tocca ** 2 + 2 * p.frena * Math.max(0, metri));
    const ferma = Math.max(daFermare(p.tocca, h), s.sottoCarico === null ? -Infinity : daFermare(p.toccaCarico, s.sottoCarico - 0.3));
    const regime = Math.max(vy - s.sostegno! * 0.8, -p.scendeMassimo);
    const ay = regime > ferma ? limita((regime - vy) * 1.6, -p.lascia, this.c.spintaVerticale) : limita(p.frena * limita(-vy / 4, 0, 1) + (ferma - vy) * 2.2, -p.lascia, 12);
    const vuole = p.avanti * (1 + k.avanti * (k.avanti > 0 ? 0.35 : 0.8));
    // da poca quota non c'è il tempo di prendere velocità; e quella che c'è si perde prima di toccare
    return { ay, rotta: Math.min(vuole, p.arriva + Math.max(0, h - 3) * p.richiama, Math.max(vf, (h - 10) * 0.5)) };
  }
}

/** Ritardo del primo ordine con anticipo parziale: il comando arriva prima, il disco segue comunque in ritardo. */
export class Disco {
  avanti = 0;
  destra = 0;
  private prima = { avanti: 0, destra: 0 };

  passo(dt: number, avanti: number, destra: number, ritardo: number, massimo: number): void {
    const anticipo = (x: number, p: number) => limita(x + ((x - p) / dt) * ritardo * 0.45, -massimo, massimo);
    const a = anticipo(avanti, this.prima.avanti);
    const d = anticipo(destra, this.prima.destra);
    this.prima = { avanti: mescola(this.prima.avanti, avanti, 0.35), destra: mescola(this.prima.destra, destra, 0.35) };
    this.avanti = insegui(this.avanti, a, ritardo, dt);
    this.destra = insegui(this.destra, d, ritardo, dt);
  }
}
