import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import type { Gioco } from '../core/gioco';
import type { Sessione } from '../core/sessione';
import type { Telecamera } from '../core/telecamere';
import type { Carico } from '../physics/carico';
import { GRAVITA, gradino, insegui, limita } from '../physics/numeri';
import type { StatoMotore } from '../physics/turbina';
import type { IdElicottero } from '../vehicles/dati';
import { LUOGHI } from '../world/luoghi';
import tracciati from '../world/tracciati.json';
import { C, type Canale, filaVuota, RIPOSO } from './canali';
import { racconta, suona } from './motore';
import type { Suono } from './ricette';

const SUONO = 343;

/** Quanto si sente una cosa a `d` metri, se a `raggio` metri è a metà. */
export const vicinanza = (d: number, raggio: number, ripido = 2): number => 1 / (1 + (Math.max(0, d) / raggio) ** ripido);

/**
 * Schiocco delle pale, da 0 a 1: nasce quando il rotore ripassa nella scia della pala precedente,
 * cioè scendendo piano mentre si va avanti, e in virata stretta.
 */
export function schiocco(aria: number, scende: number, carico: number): number {
  const avanti = gradino(aria, 8, 18) * (1 - gradino(aria, 55, 80));
  const discesa = gradino(scende, 1, 2.6) * (1 - gradino(scende, 7, 12));
  return limita(Math.max(avanti * discesa, gradino(aria, 9, 22) * gradino(carico, 1.1, 1.5)), 0, 1);
}

/** Millesimi di secondo tra il suono diretto e quello rimbalzato a terra. */
export function ecoTerreno(lato: number, altoElicottero: number, altoOrecchio: number): number {
  const [a, b] = [Math.max(0.5, altoElicottero), Math.max(0.5, altoOrecchio)];
  return ((Math.hypot(lato, a + b) - Math.hypot(lato, a - b)) / SUONO) * 1000;
}

/** Giri della turbina: la fisica conosce solo quelli del rotore, ma la turbina parte prima e si sente per prima. */
export class GiriTurbina {
  giri = 0;
  starter = 0;

  passo(dt: number, stato: StatoMotore, durata: number, potenza: number): void {
    if (stato === 'avviamento') {
      // il motorino la porta su, poi il fuoco fa il resto
      this.giri = Math.min(0.92, this.giri + dt * (this.giri < 0.24 ? 1.1 : 1.6) / (durata * 0.62));
      this.starter = this.giri < 0.62 ? Math.min(1, this.starter + dt * 3) : insegui(this.starter, 0, 0.5, dt);
      return;
    }
    this.starter = insegui(this.starter, 0, 0.4, dt);
    this.giri = stato === 'acceso' ? insegui(this.giri, 0.9 + 0.11 * limita(potenza, 0, 1.1), 0.7, dt) : insegui(this.giri, 0, 3.6, dt);
    if (this.giri < 0.003) this.giri = 0;
  }

  /** Partenza già in volo: tutto a regime da subito. */
  subito(acceso: boolean): void {
    this.giri = acceso ? 0.95 : 0;
    this.starter = 0;
  }
}

/** Ascolta il gioco: a ogni fotogramma traduce elicottero, telecamera e luogo nei numeri che muovono i suoni. */
export class Ascolto {
  /** Fruscio della radio: lo accende chi parla. */
  radio = 0;
  private readonly fila = filaVuota();
  private readonly turbina = new GiriTurbina();
  private chi: IdElicottero | null = null;
  private vista: Telecamera | null = null;
  private lontano = 0;
  private doppler = 1;
  private attesa = 0;
  private lavorava = 0;
  private readonly luogo = { riva: 0, largo: 0, bosco: 0, torrente: 0 };
  private readonly bagnati = new WeakSet<Carico>();
  /** Quando ogni oggetto ha suonato l'ultima volta: rimbalzando non deve fare una mitraglia. */
  private readonly battuti = new WeakMap<Carico, number>();
  private readonly qui = new THREE.Vector3();
  private readonly destra = new THREE.Vector3();

  constructor(private readonly gioco: Gioco) {}

  private di(valori: Partial<Record<Canale, number>>): void {
    for (const k in valori) this.fila[C[k as Canale]] = valori[k as Canale]!;
  }

  /** Forza e lato di un suono che nasce in un punto della mappa. */
  da(p: { x: number; y: number; z: number }): { quanto: number; lato: number } {
    const v = new THREE.Vector3(p.x, p.y, p.z).sub(this.qui);
    const d = v.length();
    const dentro = this.fila[C.dentro]! * (1 - 0.6 * this.fila[C.aperto]!);
    return { quanto: vicinanza(d, CONFIG.suoni.vicino * 1.4, 1.2) * (1 - 0.55 * dentro), lato: d > 0.1 ? v.dot(this.destra) / d : 0 };
  }

  /** Un suono breve che arriva da un punto della mappa. */
  colpo(nome: Suono, quanto: number, p: { x: number; y: number; z: number }): void {
    const { quanto: q, lato } = this.da(p);
    suona(nome, quanto * q, lato);
  }

  /** Un oggetto che tocca qualcosa: la voce dipende dal materiale, la forza dalla velocità. */
  urto(c: Carico, velocita: number): void {
    const ora = this.gioco.sessione?.volo.tempo ?? 0;
    if (Math.abs(ora - (this.battuti.get(c) ?? -1)) < 0.3) return;
    this.battuti.set(c, ora);
    this.colpo(c.dati.suono, limita(velocita / 5, 0.12, 1.3), c.adesso.posizione);
  }

  aggiorna(dt: number): void {
    const { gioco, fila } = this;
    const { camera } = gioco.motore;
    this.qui.copy(camera.position);
    this.destra.set(1, 0, 0).applyQuaternion(camera.quaternion);
    fila.fill(0);
    for (const k in RIPOSO) fila[C[k as Canale]] = RIPOSO[k as Canale]!;
    const s = gioco.sessione;
    this.di({ vivo: s && gioco.congelato ? 0 : 1, radio: this.radio });
    if (s) this.elicottero(dt, s);
    else this.chi = null;
    if (s) this.attrezzi(s);
    this.ambiente(dt, s);
    racconta(fila);
  }

  private elicottero(dt: number, s: Sessione): void {
    const v = s.volo;
    const l = v.letture;
    const e = s.elicottero;
    const { dati } = v;
    const { camera } = this.gioco.motore;
    const { tipo } = s.telecamere;
    const { impianti } = e;
    if (this.chi !== s.attivo) {
      this.chi = s.attivo;
      this.turbina.subito(v.motore.stato === 'acceso');
    }
    const fermo = this.gioco.congelato || dt <= 0;
    if (!fermo) this.turbina.passo(dt * this.gioco.rallenta, v.motore.stato, v.motore.durataAvvio, l.potenza);

    // --- dove sono i rotori rispetto a chi ascolta
    const { position: p, quaternion: q } = e.radice;
    const punto = (c: readonly number[]) => new THREE.Vector3(c[0], c[1], c[2]).applyQuaternion(q).add(p);
    const { rotori, coda } = dati.volo;
    const a = punto(rotori[0]!.centro).sub(this.qui);
    const b = punto(rotori[1]?.centro ?? coda!.centro).sub(this.qui);
    const m = punto([0, 1, 1]).sub(this.qui);
    const lato = (x: THREE.Vector3) => x.dot(this.destra) / Math.max(1.5, x.length());
    const centro = rotori[1] ? a.clone().add(b).multiplyScalar(0.5) : a;
    const d = centro.length();
    const muso = new THREE.Vector3(0, 0, -1).applyQuaternion(q);

    // Doppler: quanto in fretta cambia la distanza. A ogni cambio di telecamera si riparte da zero
    const salto = this.vista !== tipo || Math.abs(d - this.lontano) > 140 * Math.max(dt, 0.016) || fermo;
    const corre = salto ? 0 : (d - this.lontano) / dt;
    this.doppler = salto ? 1 : insegui(this.doppler, limita(SUONO / (SUONO + corre), 0.72, 1.4), 0.12, dt);
    this.lontano = d;
    this.vista = tipo;

    const dentro = tipo === 'abitacolo' || (tipo === 'portellone' && s.attivo === 'ch47') ? 1 : tipo === 'portellone' ? 0.35 : 0;
    const varco = Math.max(impianti.portellone.posto * (s.attivo === 'ch47' && tipo === 'abitacolo' ? 0.65 : 1), impianti.porta.posto * 0.85);
    const terra = this.gioco.rilievo.altezza(this.qui.x, this.qui.z);
    const fuoriGiri = v.distrutto ? 0 : v.giri;
    this.di({
      tipo: s.attivo === 'ch47' ? 1 : 0,
      giri: fuoriGiri,
      turbina: v.distrutto ? 0 : this.turbina.giri,
      starter: this.turbina.starter,
      sforzo: l.potenza,
      spinta: limita(l.carico * (1 + 0.6 * ((v.traino?.massa ?? 0) / 10_000)) * (1 - 0.7 * l.appoggio), 0, 1.7),
      schiocco: l.appoggio > 0.2 ? 0 : schiocco(l.aria, -l.verticale, l.carico),
      aria: l.aria,
      pedali: limita(0.35 * l.potenza + 0.6 * Math.abs(v.comandi.gira) + Math.abs(l.omega.y) * 0.3, 0, 1),
      vortice: l.vortice,
      soffio: limita(v.scia.forza / 20, 0, 1),
      fase: (v.adesso.fase / (2 * Math.PI)) % 1,
      segui: fuoriGiri < 0.35 && this.gioco.rallenta === 1 ? 1 : 0,
      distanza: d,
      dietro: rotori[1] ? b.length() - a.length() : 0,
      latoA: lato(a),
      latoB: lato(b),
      latoM: lato(m),
      fronte: d > 0.5 ? -centro.dot(muso) / d : 0,
      dentro,
      aperto: tipo === 'portellone' && s.attivo === 'seahawk' ? 1 : dentro ? varco : 0,
      doppler: this.doppler,
      eco: ecoTerreno(Math.hypot(centro.x, centro.z), l.altezza + 3, this.qui.y - terra),
      rotola: l.appoggio > 0.25 ? l.suolo : 0,
    });
    this.di(this.addosso(camera, s, d, dentro));
  }

  /** Sabbia, pioggia e spruzzi che battono sulla fusoliera: si sentono da dentro, o standoci accanto. */
  private addosso(camera: THREE.Camera, s: Sessione, d: number, dentro: number): Partial<Record<Canale, number>> {
    const { effetti, meteo, superficie } = this.gioco;
    const accanto = Math.max(dentro, 0.35 * vicinanza(d, 30));
    const { addosso, umida } = effetti.polvere;
    const quanta = limita(addosso * 6, 0, 1);
    const p = s.elicottero.radice.position;
    const soffia = limita(s.volo.scia.forza / 18, 0, 1);
    const sullAcqua = soffia > 0.05 && superficie.che(p.x, p.z) === 'acqua' ? soffia : 0;
    return {
      sabbia: (quanta * (1 - umida) + meteo.adesso.polvere * meteo.sabbia * 0.5) * accanto,
      gocce: meteo.adesso.pioggia * (dentro || 0.25 * vicinanza(d, 20)),
      spruzzi: Math.max(quanta * umida * accanto, sullAcqua * 0.8 * vicinanza(camera.position.distanceTo(p), 40)),
    };
  }

  /** Motorini, corda, verricello e carichi che toccano l'acqua. */
  private attrezzi(s: Sessione): void {
    const { portellone, porta, pieghe } = s.elicottero.impianti;
    const { corda, attrezzo } = s.operazioni;
    const { quanto } = this.da(s.elicottero.radice.position);
    const lavora = !pieghe.ferma ? 88 : !portellone.ferma || !porta.ferma ? 120 : 0;
    if (!lavora && this.lavorava && !this.gioco.congelato) this.colpo('fineCorsa', 0.8, s.elicottero.radice.position);
    if (!this.gioco.congelato) this.lavorava = lavora;
    // quanto peso c'è sulla corda, rispetto a quanto ne regge
    const tiro = corda.riposto ? 0 : corda.tensione / (corda.capacita * GRAVITA);
    this.di({
      motorino: lavora * Math.min(1, quanto * 1.6),
      verricello: Math.abs(corda.velocita) > 0.05 ? corda.velocita * Math.min(1, quanto * 1.4) : 0,
      tiro,
      cigola: gradino(tiro, 0.3, 1.05) * 0.75 * (0.35 + 0.65 * vicinanza(this.qui.distanceTo(attrezzo.punta), 45)),
    });
    for (const o of s.operazioni.oggetti) {
      const c = o.carico;
      // anche posato piano si deve sentire; non però mentre si assesta all'inizio del volo
      if (c.urto > 0.35 && c.messoDa > 0.5 && !this.gioco.congelato) this.urto(c, c.urto);
      const dentro = c.immersione > 0.04;
      if (dentro && !this.bagnati.has(c)) {
        this.bagnati.add(c);
        const giu = Math.abs(c.adesso.posizione.y - c.prima.posizione.y) * CONFIG.fisica.passiAlSecondo;
        if (giu > 0.4) this.colpo('spruzzo', limita(0.25 + giu / 7, 0, 1), c.adesso.posizione);
      } else if (!dentro) this.bagnati.delete(c);
    }
  }

  /** Che cosa c'è attorno a chi ascolta. Il terreno si guarda quattro volte al secondo: non cambia più in fretta. */
  private ambiente(dt: number, s: Sessione | null): void {
    const { gioco, qui, luogo } = this;
    const { meteo, cielo, rilievo } = gioco;
    this.attesa -= dt;
    const terra = Math.max(0, rilievo.altezza(qui.x, qui.z));
    const alto = Math.max(0, qui.y - terra);
    if (this.attesa <= 0) {
      this.attesa = 0.25;
      this.guardaAttorno();
    }
    const basso = vicinanza(alto, 70, 1.6);
    const { pioggia, vento } = meteo.adesso;
    const giorno = gradino(cielo.altezzaSole, -0.09, 0.03);
    const l = s?.volo.letture;
    const soffia = l ? Math.hypot(l.vento.x, l.vento.z) : Math.max(CONFIG.vento.scelte[gioco.impostazioni.vento], vento);
    const { faro, porto, paese, rifugio } = LUOGHI;
    const a = (p: { x: number; z: number }) => Math.hypot(qui.x - p.x, qui.z - p.z);
    const [dFaro, dPorto] = [a(faro), a(porto)];
    const uccelli = dFaro < dPorto ? faro : porto;
    // in volo l'aria che corre attorno alla telecamera fa vento anche lei, ma poco: il resto lo copre l'elicottero
    const corre = l ? 0.16 * l.aria : 0;
    this.di({
      riva: luogo.riva * basso,
      largo: luogo.largo * vicinanza(qui.y, 60, 1.4),
      onde: gioco.onde.voluto,
      vento: soffia + corre,
      fischia: Math.max(gradino(qui.y, 420, 900), 0.8 * vicinanza(a(rifugio), 260), 0.7 * vicinanza(dFaro, 120)),
      pioggia,
      gabbiani: vicinanza(Math.min(dFaro, dPorto), 170) * giorno * (1 - pioggia * 0.8) * vicinanza(alto, 90),
      latoGabbiani: limita(((uccelli.x - qui.x) * this.destra.x + (uccelli.z - qui.z) * this.destra.z) / 60, -1, 1),
      paese: vicinanza(a(paese), 190) * vicinanza(alto, 90) * (0.3 + 0.7 * giorno),
      porto: vicinanza(dPorto, 320),
      bosco: luogo.bosco * basso,
      torrente: luogo.torrente * basso,
      notte: (1 - giorno) * (1 - gradino(pioggia, 0.05, 0.3)) * vicinanza(alto, 28) * (1 - luogo.largo) * (1 - gradino(qui.y, 600, 900)) * (1 - gradino(soffia, 7, 12)),
    });
  }

  private guardaAttorno(): void {
    const { qui, luogo, gioco } = this;
    let vicina = Infinity;
    let mare = 0;
    let bosco = 0;
    const sotto = gioco.rilievo.altezza(qui.x, qui.z) < 0;
    for (const r of [18, 45, 90, 170, 300]) for (let k = 0; k < 8; k++) {
      const [x, z] = [qui.x + Math.cos(k * 0.785) * r, qui.z + Math.sin(k * 0.785) * r];
      const acqua = gioco.rilievo.altezza(x, z) < 0;
      if (acqua !== sotto) vicina = Math.min(vicina, r);
      if (acqua) mare += 1 / 40;
      if (r === 45 && !acqua && gioco.superficie.che(x, z) === 'sottobosco') bosco += 1 / 8;
    }
    let ruscello = Infinity;
    for (const [x, z] of tracciati.torrente as unknown as number[][]) ruscello = Math.min(ruscello, Math.hypot(x! - qui.x, z! - qui.z));
    Object.assign(luogo, { riva: vicinanza(vicina, 75, 1.6), largo: mare, bosco, torrente: vicinanza(ruscello, 45) });
  }
}
