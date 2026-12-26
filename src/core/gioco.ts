import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CONFIG } from '../config';
import type { Motivo } from '../input/fuoco';
import { ELICOTTERI, ID_ELICOTTERI, type GruppoParti, type IdElicottero } from '../vehicles/dati';
import { Dettagli } from '../vehicles/dettagli';
import { Elicottero } from '../vehicles/elicottero';
import { Cortile } from '../loads/cortile';
import { Funi } from '../loads/funi';
import { Modelli } from '../loads/modelli';
import { Composizione } from '../fx/composizione';
import { premi } from '../fx/contatto';
import { Effetti } from '../fx/effetti';
import { Nuvola, ombraPolvere } from '../fx/nuvola';
import { type Corpo, type DiscoOmbra, Ombre, STRATI, vedeTutto } from '../fx/ombre';
import type { LeggiSuolo } from '../fx/superfici';
import { Turni } from '../fx/turni';
import { Campo } from '../world/campo';
import { Cielo } from '../world/cielo';
import { Costruzioni } from '../world/costruzioni';
import { Erba } from '../world/erba';
import { apriMondo, FILE_MONDO } from '../world/genera';
import { Mare } from '../world/mare';
import { type IdMeteo, Meteo, nelDeserto } from '../world/meteo';
import { Pioggia } from '../fx/pioggia';
import { OmbraMonti } from '../world/ombraMonti';
import { Onde } from '../physics/onde';
import { BASE, postoElicottero } from '../world/luoghi';
import { caricaPiante, FILE_PIANTE, Vegetazione } from '../world/piante';
import { insegui } from '../physics/numeri';
import { presenze } from '../world/presenze';
import type { Rilievo } from '../world/rilievo';
import type { Suolo } from '../world/suolo';
import { caricaSuperfici, FILE_SUPERFICI } from '../world/superfici';
import { Terreno } from '../world/terreno';
import type { Incarico } from '../missioni/incarico';
import { Segnale } from '../missioni/segnale';
import type { Partenza } from '../physics/volo';
import { CicloFisso } from './ciclo';
import { copri, erroreGrave, registraErrore, scarica } from './errori';
import { caricaImpostazioni } from './impostazioni';
import type { Motore } from './motore';
import type { Parametri } from './parametri';
import type { Sessione } from './sessione';
import { RisoluzioneAutomatica } from './risoluzione';
import { Riquadro } from './riquadro';
import { type Riassunto, Statistiche } from './statistiche';
import type { Telecamera } from './telecamere';
import { type Inquadratura, tragitto } from './tragitto';

export type Vista = IdElicottero | 'entrambi';

export interface Misure extends Riassunto {
  msCpu: number;
  msGpu: number | null;
  larghezza: number;
  altezza: number;
  disegni: number;
  triangoli: number;
  memoria: number;
}

/** Motore, mondo e ciclo del gioco. Fuori dal volo mostra la vetrina con i due elicotteri fermi sul piazzale. */
export class Gioco {
  readonly elicotteri = new Map<IdElicottero, Elicottero>();
  readonly ciclo = new CicloFisso(1 / CONFIG.fisica.passiAlSecondo, CONFIG.fisica.maxPassiPerFotogramma, (dt) => this.passo(dt));
  readonly statistiche = new Statistiche(600);
  /** Chiamata prima di ogni fotogramma (la usa la prova automatica). */
  primaDiDisegnare: ((dt: number) => void) | null = null;
  /** Avvisa il menu quando cambiano la vista o le parti mostrate, da qualunque parte arrivi il cambio. */
  alCambio: (() => void) | null = null;
  vista: Vista = 'entrambi';
  partiVisibili = false;
  /** Fermo del tutto: nemmeno il disegno (app in secondo piano). */
  inPausa = false;
  /** Tempo di gioco fermo, ma l'immagine resta viva (menu di pausa, telecamera foto). */
  congelato = false;
  /** Il volo in corso, se c'è. */
  sessione: Sessione | null = null;
  readonly impostazioni = caricaImpostazioni();
  /** Legge dita, tastiera e controller: il primo lavoro di ogni fotogramma, anche nei menu e in pausa. */
  leggiIngressi: ((dt: number) => void) | null = null;
  /** Velocità del tempo di gioco: 1 = normale, meno finché è aperta la ruota delle azioni. */
  rallenta = 1;
  /** Scrive i comandi del pilota prima di ogni fotogramma, e si aggiorna subito dopo il disegno. */
  leggiComandi: ((dt: number) => void) | null = null;
  dopoIlDisegno: ((dt: number) => void) | null = null;
  /** Ultimo lavoro del fotogramma, in volo e nella vetrina: racconta ai suoni che cosa sta succedendo. */
  ascolta: ((dt: number) => void) | null = null;
  /** Avvisa quando il sistema interrompe il gioco. */
  alleInterruzioni: ((m: Motivo) => void) | null = null;
  /** In volo la risoluzione si adatta da sola ai tempi misurati; gli script di prova la fissano. */
  risoluzioneAutomatica = true;

  private readonly adatta = new RisoluzioneAutomatica();
  private preparata: Promise<Sessione> | null = null;
  rilievo!: Rilievo;
  cielo!: Cielo;
  private ombre!: Ombre;
  private monti!: OmbraMonti;
  /** Che tempo fa, ora del giorno (0-24) e quante ore passano ogni minuto. */
  readonly meteo: Meteo;
  oraGiorno: number;
  scorre = 0;
  private dovEra = new THREE.Vector3(1e6, 0, 0);
  private suoloNebbia = 0;
  private terreno!: Terreno;
  private mare!: Mare;
  readonly onde = new Onde();
  private campo!: Campo;
  effetti!: Effetti;
  /** Che cosa c'è in un punto della mappa: lo chiedono polvere, granelli e suoni. */
  superficie!: LeggiSuolo;
  private pioggia!: Pioggia;
  /** Vero mentre si sceglie nel pannello "Ora e meteo": il volo aspetta, il cielo si muove. */
  sceglieTempo = false;
  /** Secondi veri dell'ultimo fotogramma. */
  private reale = 0;
  costruzioni!: Costruzioni;
  private vegetazione!: Vegetazione;
  private erba!: Erba;
  private readonly dettagli = new Dettagli();
  /** Gli oggetti da sollevare: arrivano subito dopo l'avvio, per non far aspettare la prima immagine. */
  cortile: Cortile | null = null;
  private inArrivo: Promise<Cortile> | null = null;
  /** La missione in corso, con il vento e il mare che vuole lei. */
  incarico: Incarico | null = null;
  imposto: { vento: { vento: number; raffiche: number; da: number }; mare: number } | null = null;
  /** Cerchio e colonna di luce dove bisogna andare. */
  private readonly segnale = new Segnale();
  private tempo = 0;
  private disegnato = 0;
  /** Vista dal gancio in un angolo. */
  readonly riquadro: Riquadro;
  readonly composizione: Composizione;
  private readonly controlli: OrbitControls;
  private timer: THREE.GPUTimer;
  private readonly cpu = new Statistiche(120);
  private readonly gpu = new Statistiche(60);
  private misuraInCorso = false;
  private lavoro = { disegni: 0, triangoli: 0 };
  private ultimo: number | null = null;

  // telecamera della vetrina: stato precedente e attuale, per interpolare tra due passi di fisica
  private rotazione = { prima: 0, ora: 0 };
  private applicata = 0;
  /** Un solo lavoro pesante per fotogramma. */
  private readonly turni = new Turni();
  private gira = true;
  private passaggio: { t: number; da: Inquadratura; a: Inquadratura } | null = null;
  private inProva: { elicottero: Elicottero; gruppo: GruppoParti; t: number } | null = null;

  constructor(readonly motore: Motore, private readonly parametri: Parametri) {
    const { camera, renderer } = motore;
    this.timer = new THREE.GPUTimer(renderer);
    this.oraGiorno = parametri.ora;
    this.meteo = new Meteo(parametri.meteo);
    vedeTutto(camera);
    this.riquadro = new Riquadro(motore);
    this.composizione = new Composizione(motore);
    this.controlli = new OrbitControls(camera, renderer.domElement);
    const v = CONFIG.vetrina;
    Object.assign(this.controlli, { enableDamping: true, dampingFactor: 0.08, enablePan: false, minDistance: v.distanzaMinima, maxDistance: v.distanzaMassima, maxPolarAngle: Math.PI * 0.62, rotateSpeed: 0.7 });
    this.controlli.addEventListener('start', () => {
      this.gira = false;
      this.passaggio = null;
    });
  }

  async carica(avanzamento: (frazione: number) => void): Promise<void> {
    const { renderer, scena } = this.motore;
    const file = [...Object.values(ELICOTTERI).map((d) => d.file), ...FILE_MONDO, ...FILE_SUPERFICI.terreno, ...FILE_SUPERFICI.edifici, ...FILE_PIANTE];
    const pesi = file.map((f) => __PESI__[f]!);
    const letti = pesi.map(() => 0);
    const totale = pesi.reduce((a, b) => a + b, 0);
    const letto = (nome: string, i = file.indexOf(nome)) => (byte: number) => {
      letti[i] = Math.min(byte, pesi[i]!);
      avanzamento((0.9 * letti.reduce((a, b) => a + b, 0)) / totale);
    };
    this.cielo = new Cielo(renderer, scena);
    const pila = (p: 'terreno' | 'edifici') => caricaSuperfici(p, renderer, (i) => letto(FILE_SUPERFICI[p][i]!));
    const suolo = pila('terreno');
    let terraVera!: Suolo;
    const sbuffi = Nuvola.scarica();
    const piante = caricaPiante(renderer, (i) => letto(FILE_PIANTE[i]!));
    const [campo, muri, terra] = await Promise.all([
      Campo.crea(),
      pila('edifici'),
      suolo,
      Promise.all([apriMondo((i) => letto(FILE_MONDO[i]!)), suolo]).then(([mondo, superfici]) => {
        this.rilievo = mondo.rilievo;
        this.terreno = new Terreno(mondo, superfici);
        this.mare = new Mare(this.onde, mondo);
        return mondo;
      }).then(async (mondo) => {
        terraVera = mondo.terra;
        this.vegetazione = new Vegetazione(mondo.alberi, await piante, mondo.rilievo.lato);
      }),
      ...ID_ELICOTTERI.map(async (id) => {
        this.elicotteri.set(id, await Elicottero.carica(id, renderer, this.dettagli, letto(ELICOTTERI[id].file)));
      }),
    ]);
    this.campo = campo;
    this.monti = new OmbraMonti(this.rilievo);
    this.ombre = new Ombre(this.cielo.sole, [(p) => this.cielo.ombraNubi(p), (p) => this.monti.luce(p), ombraPolvere]);
    this.costruzioni = new Costruzioni(muri, terra, campo, this.rilievo);
    campo.ostacoli.forEach((o) => this.costruzioni.pavimenti.ostacolo(o));
    this.erba = new Erba((await piante).rami, this.rilievo, terraVera, this.costruzioni.pavimenti);
    scena.add(this.erba.mesh, this.terreno.gruppo, this.mare.mesh, campo.gruppo, this.costruzioni.gruppo, this.vegetazione.gruppo);
    this.superficie = this.leggiSuolo(terraVera);
    this.effetti = new Effetti(await sbuffi, this.composizione, this.superficie, this.terreno.quota);
    this.pioggia = new Pioggia(this.terreno.quota);
    scena.add(this.effetti.granelli.mesh, this.pioggia.gruppo, this.segnale.mesh);
    this.riquadro.superflui = ['granelli', 'pioggia', 'erba', 'gabbiani', 'aria', 'maniche', 'barche-largo'].map((n) => scena.getObjectByName(n)!);
    this.riquadro.orizzonte = { terra: scena.getObjectByName('orizzonte')!, lato: this.rilievo.lato };
    this.riquadro.mare = { acqua: this.mare.mesh, altezza: (x, z) => this.rilievo.altezza(x, z) };
    for (const id of ID_ELICOTTERI) scena.add(this.elicotteri.get(id)!.radice);
    this.alPosto();
    this.cielo.imposta(this.oraGiorno, this.meteo);
    this.guarda(this.parametri.heli ?? 'entrambi', true);
    this.mostraParti(this.parametri.parti);
    avanzamento(0.93);
    await this.compila();
    avanzamento(1);
  }

  /** Prepara i programmi della scheda video per tutto ciò che c'è nella scena, più l'aria che comparirà in volo. */
  private async compila(cosa?: THREE.Object3D): Promise<void> {
    const { renderer, scena, camera } = this.motore;
    try {
      if (cosa) await this.composizione.sulMondo(() => renderer.compileAsync(cosa, camera, scena));
      else {
        await this.composizione.sulMondo(() => renderer.compileAsync(scena, camera));
        await this.composizione.prepara(camera);
      }
    } catch (e) {
      // se nel frattempo la scheda video si è interrotta, i programmi si rifanno alla rinascita
      if (!this.motore.perso) throw e;
    }
  }

  private leggiSuolo(suolo: Suolo): LeggiSuolo {
    const { rilievo, onde } = this;
    const { pavimenti } = this.costruzioni;
    return {
      quota: (x, z) => {
        const terra = rilievo.altezza(x, z);
        return terra > onde.massima ? terra : Math.max(terra, onde.altezza(x, z, -terra));
      },
      che: (x, z) => {
        const terra = rilievo.altezza(x, z);
        if (terra < 0) return 'acqua';
        if (pavimenti.coperto(x, z)) return 'cemento';
        const m = suolo.materiale(x, z);
        if (m !== 'erba') return m;
        const campo = suolo.campo(x, z);
        if (campo) return campo === 'arato' ? 'terra' : campo === 'grano' ? 'secca' : 'erba';
        return suolo.bosco(x, z) ? 'sottobosco' : 'erba';
      },
    };
  }

  /** Mette i due elicotteri ai loro posti sul piazzale. */
  private alPosto(): void {
    for (const [id, e] of this.elicotteri) {
      const { x, y, z } = postoElicottero(id);
      e.radice.position.set(x, y, z);
      e.radice.rotation.set(0, -THREE.MathUtils.degToRad(this.parametri.hdg), 0);
    }
  }

  /** Scarica gli oggetti da sollevare e li mette al loro posto. Senza rete si riprova alla richiesta seguente. */
  oggetti(): Promise<Cortile> {
    const { renderer, scena } = this.motore;
    this.inArrivo ??= Modelli.carica(renderer, this.costruzioni.muratura.materiale)
      .then(async (m) => {
        const c = new Cortile(m, this.rilievo);
        await this.compila(c.gruppo);
        scena.add(c.gruppo);
        return (this.cortile = c);
      })
      .catch((e: unknown) => {
        this.inArrivo = null;
        throw e;
      });
    return this.inArrivo;
  }

  /** Scarica e prepara la fisica. Si può chiamare in anticipo, così il volo parte subito. */
  prepara(): Promise<Sessione> {
    this.preparata ??= Promise.all([scarica('il motore fisico', import('./sessione')), this.oggetti()])
      .then(([{ Sessione }, cortile]) => Sessione.crea(this.motore, this.elicotteri, this.rilievo, [...this.campo.ostacoli, ...this.costruzioni.ostacoli], cortile, this.impostazioni, this.parametri.seed, this.onde))
      .then((s) => {
        void this.arruola(s);
        void this.daVicino();
        return s;
      })
      .catch((e: unknown) => {
        this.preparata = null;
        throw e;
      });
    return this.preparata;
  }

  private nitide: Promise<void> | null = null;

  /** Le immagini grandi di cabina, abitacolo e piloti: anche queste durante il menu. Senza rete restano quelle piccole, e si riprova al volo seguente. */
  daVicino(): Promise<void> {
    return (this.nitide ??= this.dettagli.scarica(() => this.motore.renderer).catch((e: unknown) => {
      this.nitide = null;
      registraErrore(e);
    }));
  }

  /** Le persone del verricello arrivano dopo, senza far aspettare. Senza rete si riprova al volo seguente. */
  arruolata: Promise<void> | null = null;

  arruola(s: Sessione): Promise<void> {
    return (this.arruolata ??= (async () => {
      try {
        const { Squadra } = await import('../loads/squadra');
        const scena = await Squadra.scarica(this.motore.renderer);
        s.operazioni.arruola(scena, this.elicotteri.get('seahawk')!);
        s.operazioni.squadra!.tutteVisibili(true);
        await this.compila(this.motore.scena);
        s.operazioni.squadra!.tutteVisibili(false);
      } catch (e) {
        this.arruolata = null;
        registraErrore(e);
      }
    })());
  }

  /** Comincia a volare: dal posto sul piazzale, o da un punto preciso. */
  async vola(id: IdElicottero, dove?: Partenza): Promise<Sessione> {
    const s = await this.prepara();
    void this.arruola(s);
    void this.daVicino();
    this.fermaProva();
    this.passaggio = null;
    this.mostraParti(false);
    this.controlli.enabled = false;
    this.motore.spostaCentro(0);
    s.inizia(id, dove);
    this.effetti.svuota();
    this.congelato = false;
    this.rallenta = 1;
    this.sessione = s;
    return s;
  }

  /** Torna alla vetrina. */
  atterra(): void {
    const s = this.sessione;
    if (!s) return;
    this.sessione = null;
    this.congelato = false;
    this.rallenta = 1;
    s.finisci();
    this.incarico?.chiudi();
    this.incarico = null;
    // senza volo nessuno la fa avanzare: resterebbe ferma a mezz'aria nella vetrina
    this.effetti.svuota();
    this.alPosto();
    const { camera } = this.motore;
    camera.fov = CONFIG.disegno.campoVisivo;
    camera.up.set(0, 1, 0);
    this.motore.inquadra();
    this.controlli.enabled = true;
    this.guarda(s.attivo, true);
  }

  /** Cambia telecamera. In "foto" il tempo si ferma. */
  inquadra(t: Telecamera): void {
    this.sessione?.telecamere.scegli(t);
    this.congelato = t === 'foto';
  }

  /** Inquadra uno dei due elicotteri o entrambi. */
  guarda(vista: Vista, subito = false): void {
    this.vista = vista;
    const v = CONFIG.vetrina;
    const bersaglio = new THREE.Vector3(BASE.x + (v.postoSeahawk + v.postoChinook) / 2, BASE.y + 2, BASE.z);
    let distanza = 42;
    if (vista !== 'entrambi') {
      const d = ELICOTTERI[vista].inquadratura;
      bersaglio.set(this.elicotteri.get(vista)!.radice.position.x, BASE.y + d.altezza, BASE.z);
      distanza = d.distanza;
    }
    // mentre si scelgono ora e meteo si guarda quasi rasoterra: l'orizzonte scende e il cielo riempie lo schermo
    const posizione = new THREE.Vector3(-0.62, this.sceglieTempo ? v.bassa : v.alta, -0.77).normalize().multiplyScalar(distanza).add(bersaglio);
    this.vaiA(posizione, bersaglio, subito);
    this.alCambio?.();
  }

  /** Porta la telecamera in un punto con un movimento morbido. */
  private vaiA(posizione: THREE.Vector3, bersaglio: THREE.Vector3, subito = false): void {
    if (subito) this.telecamera(posizione, bersaglio);
    else this.passaggio = { t: 0, da: { posizione: this.motore.camera.position.clone(), bersaglio: this.controlli.target.clone() }, a: { posizione, bersaglio } };
  }

  /** Mette la telecamera in un punto preciso. */
  telecamera(posizione: THREE.Vector3, bersaglio: THREE.Vector3): void {
    this.passaggio = null;
    this.motore.camera.position.copy(posizione);
    this.controlli.target.copy(bersaglio);
    this.motore.camera.lookAt(bersaglio);
    this.controlli.update();
  }

  /** Vetrina: gira attorno all'elicottero di tanti radianti, a destra e in su, e si avvicina (positivo) o si allontana. */
  orbita(destra: number, su: number, avvicina: number): void {
    if (this.sessione || (destra === 0 && su === 0 && avvicina === 0)) return;
    this.gira = false;
    this.passaggio = null;
    const { camera } = this.motore;
    const { target, minDistance, maxDistance, maxPolarAngle } = this.controlli;
    const s = new THREE.Spherical().setFromVector3(camera.position.clone().sub(target));
    s.theta += destra;
    s.phi = THREE.MathUtils.clamp(s.phi + su, 0.15, maxPolarAngle);
    s.radius = THREE.MathUtils.clamp(s.radius * Math.exp(-avvicina), minDistance, maxDistance);
    camera.position.setFromSpherical(s).add(target);
  }

  giraDaSola(attiva: boolean): void {
    this.gira = attiva;
  }

  ora(ora: number): void {
    this.oraGiorno = ((ora % 24) + 24) % 24;
    this.cielo.imposta(this.oraGiorno, this.meteo);
  }

  /** Che tempo fa: `subito` per le foto e l'avvio, altrimenti cambia poco a poco. */
  cambiaMeteo(quale: IdMeteo, subito = false): void {
    this.meteo.scegli(quale, subito);
    if (subito) this.cielo.imposta(this.oraGiorno, this.meteo);
  }

  mostraParti(attivo: boolean): void {
    this.partiVisibili = attivo;
    for (const e of this.elicotteri.values()) e.mostraParti(attivo);
    this.alCambio?.();
  }

  /** Fa oscillare una parte mobile per mostrare che è separata e dove ha il perno. */
  provaParte(id: IdElicottero, gruppo: GruppoParti): void {
    this.fermaProva();
    const elicottero = this.elicotteri.get(id)!;
    // la parte si muove quando la telecamera è arrivata a guardarla
    this.inProva = { elicottero, gruppo, t: -CONFIG.vetrina.passaggio / CONFIG.vetrina.durataProva };
    this.gira = false;
    elicottero.radice.updateWorldMatrix(true, false);
    const [da, verso] = gruppo.sguardo.map((p) => new THREE.Vector3(...p).applyMatrix4(elicottero.radice.matrixWorld));
    this.vaiA(da!, verso!);
  }

  private fermaProva(): void {
    if (this.inProva) {
      this.inProva.elicottero.muovi(this.inProva.gruppo, 0, 1);
      this.inProva.elicottero.evidenzia(this.inProva.gruppo, 0);
    }
    this.inProva = null;
  }

  private passo(dt: number): void {
    this.tempo += dt;
    // il vento della tempesta alza il mare anche se nelle impostazioni è calmo
    this.onde.voluto = this.imposto?.mare ?? Math.max(CONFIG.mare.scelte[this.impostazioni.mare], this.meteo.adesso.vento * CONFIG.mare.colVento);
    this.onde.passo(dt);
    if (this.sessione) {
      this.sessione.soffia(this.imposto?.vento ?? this.meteo.adesso);
      this.sessione.passo(dt);
      this.incarico?.passo(dt);
      this.effetti.passo(dt, this.sessione.volo, this.sessione.elicottero.radice, this.cielo.direzione);
      return;
    }
    this.rotazione.prima = this.rotazione.ora;
    if (this.gira && !this.passaggio) this.rotazione.ora += THREE.MathUtils.degToRad(CONFIG.vetrina.rotazione) * dt;
    if (this.passaggio) this.passaggio.t += dt / CONFIG.vetrina.passaggio;
    if (this.inProva) this.inProva.t += dt / CONFIG.vetrina.durataProva;
  }

  /** Applica lo stato alla scena, interpolando tra gli ultimi due passi. */
  private applicaVetrina(): void {
    const { camera } = this.motore;
    const angolo = THREE.MathUtils.lerp(this.rotazione.prima, this.rotazione.ora, this.ciclo.alfa);
    const delta = angolo - this.applicata;
    this.applicata = angolo;
    if (delta !== 0) camera.position.sub(this.controlli.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), delta).add(this.controlli.target);

    const p = this.passaggio;
    if (p) {
      const { posizione, bersaglio } = tragitto(p.da, p.a, THREE.MathUtils.smootherstep(p.t, 0, 1));
      camera.position.copy(posizione);
      this.controlli.target.copy(bersaglio);
      if (p.t >= 1) this.passaggio = null;
    }
    this.controlli.update();
    camera.position.y = Math.max(camera.position.y, this.rilievo.altezza(camera.position.x, camera.position.z) + 0.4);
    camera.lookAt(this.controlli.target);

    const s = this.inProva;
    if (s) {
      if (s.t >= 1) this.fermaProva();
      else if (s.t > 0) {
        const g = CONFIG.vetrina.gradiProva;
        const su = Math.sin(s.t * Math.PI);
        s.elicottero.muovi(s.gruppo, s.gruppo.soloInSu ? -g * su * su : g * Math.sin(s.t * Math.PI * 2) * su, g);
        s.elicottero.evidenzia(s.gruppo, Math.sin(s.t * Math.PI * 4) ** 2);
      }
    }
  }

  /** Applica lo stato alla scena, interpolando tra gli ultimi due passi, e prepara ciò che dipende dalla telecamera. */
  applica(): void {
    const { camera } = this.motore;
    const ora = this.tempo + this.ciclo.alfa * this.ciclo.dt;
    const dt = THREE.MathUtils.clamp(ora - this.disegnato, 0, 0.25);
    this.disegnato = ora;
    const centro = new THREE.Vector3(BASE.x + 0.5, BASE.y, BASE.z);
    let alto = 0;
    let vento = new THREE.Vector3();
    if (this.sessione) {
      this.sessione.anima(this.ciclo.alfa, this.congelato ? 0 : dt);
      const v = this.sessione.volo;
      centro.copy(this.sessione.elicottero.radice.position);
      alto = v.letture.altezza;
      vento = v.letture.vento;
    } else {
      this.applicaVetrina();
      vento.set(Math.max(CONFIG.vento.scelte[this.impostazioni.vento], this.meteo.adesso.vento), 0, 0);
    }
    camera.updateMatrixWorld();
    for (const [id, e] of this.elicotteri) e.guardatoDa(camera, this.congelato ? 0 : dt, this.sessione?.attivo === id && this.sessione.telecamere.tipo === 'abitacolo');
    // mentre si sceglie il tempo il volo è fermo, ma il cielo cambia sotto gli occhi
    const dtCielo = !this.congelato ? dt : this.sceglieTempo ? this.reale : 0;
    this.turni.comincia(this.riquadro.acceso);
    this.faiCielo(vento, dtCielo);
    this.piove(vento, ora, dtCielo);
    this.sporca(this.congelato ? 0 : dt);
    this.segna(ora, dt);
    this.faiOmbre(alto, dt);
    const giu = this.vistaDalGancio();
    this.terreno.aggiorna(camera, giu);
    this.mare.aggiorna(camera, giu, this.cielo.sole, this.cielo.direzione);
    const scia = this.sessione?.volo.scia ?? null;
    const abbondanza = this.risoluzioneAutomatica ? this.adatta.abbondanza : 1;
    this.effetti.aggiorna(camera, ora, this.sessione?.volo ?? null, this.sessione?.elicottero.radice ?? null, abbondanza, this.sessione?.elicottero.faroAcceso ?? null);
    this.campo.aggiorna(vento, ora, scia && ((x, z) => scia.raso(x, z)));
    this.costruzioni.aggiorna(camera.position, this.cielo.altezzaSole, ora, this.congelato ? 0 : dt, vento, this.onde, this.sessione?.visitatore ?? null);
    this.vegetazione.aggiorna(camera, giu, vento, ora, this.cielo.sole, this.cielo.direzione);
    this.erba.aggiorna(camera.position, vento, ora, this.cielo.sole, this.cielo.direzione, abbondanza);
    if (this.sessione) this.vegetazione.solide(this.sessione.visitatore.mondo, centro);
    Funi.guarda(camera, this.motore.renderer.domElement.height);
    this.cortile?.aggiorna(camera);
    this.sessione?.operazioni.squadra?.guardataDa(camera);
  }

  private segna(ora: number, dt: number): void {
    const s = this.sessione;
    const meta = s && s.telecamere.tipo !== 'foto' ? s.obiettivo : null;
    const chi = s?.operazioni.corda.carico?.corpo.translation() ?? s?.volo.adesso.posizione ?? this.dovEra;
    this.segnale.aggiorna(meta, new THREE.Vector3().copy(chi as THREE.Vector3), (x, z) => Math.max(0, s!.visitatore.mondo.appoggio(x, z).quota), THREE.MathUtils.smoothstep(this.cielo.altezzaSole, -0.1, 0.3), ora, dt);
  }

  /** Fa passare le ore e cambiare il tempo, e tiene il cielo attorno alla telecamera. */
  private faiCielo(vento: THREE.Vector3, dt: number): void {
    const { position } = this.motore.camera;
    if (!this.congelato) this.oraGiorno = (this.oraGiorno + (this.scorre * dt) / 60 + 24) % 24;
    this.meteo.sabbia = nelDeserto(position.x, position.z);
    // arrivando di colpo in un altro posto si trova già il tempo che fa lì
    if (this.meteo.quale === 'sabbia' && position.distanceTo(this.dovEra) > 200) this.meteo.scegli('sabbia', true);
    this.meteo.passo(dt, this.sceglieTempo ? CONFIG.cielo.cambiaMeteoScegliendo : CONFIG.cielo.cambiaMeteo);
    // la nebbia si posa nel punto più basso qui attorno; dopo un salto da un'altra parte ci arriva subito
    let basso = Infinity;
    for (const [x, z] of [[0, 0], [260, 0], [-260, 0], [0, 260], [0, -260]] as const) basso = Math.min(basso, this.rilievo.altezza(position.x + x, position.z + z));
    basso = Math.max(0, basso);
    this.suoloNebbia = position.distanceTo(this.dovEra) > 200 ? basso : insegui(this.suoloNebbia, basso, 5, dt);
    this.dovEra.copy(position);
    this.cielo.suolo(this.suoloNebbia);
    this.cielo.segui(position);
    this.cielo.aggiorna(this.oraGiorno, this.meteo, vento, dt, this.turni);
    this.monti.aggiorna(this.cielo.direzione);
  }

  /** Elicotteri puliti e asciutti: la sabbia di una missione non si porta nella prossima. */
  lava(): void {
    for (const e of this.elicotteri.values()) e.stato.polvere.value = e.stato.bagnato.value = 0;
  }

  /** Polvere, spruzzi e pioggia restano addosso all'elicottero che ci vola dentro. */
  private sporca(dt: number): void {
    const c = CONFIG.sporco;
    const pioggia = this.meteo.adesso.pioggia;
    const { addosso, umida } = this.effetti.polvere;
    for (const [id, e] of this.elicotteri) {
      const suo = this.sessione?.attivo === id ? Math.min(1.5, (addosso * (1 + CONFIG.polvere.grumi / CONFIG.polvere.foschia)) / 0.195) : 0;
      const tempesta = this.meteo.adesso.polvere * this.meteo.sabbia * 0.4;
      const acqua = Math.max(pioggia, Math.min(1, suo * umida * 2.5));
      const { bagnato, polvere, tempo } = e.stato;
      tempo.value = this.tempo % 1024;
      bagnato.value = THREE.MathUtils.clamp(bagnato.value + dt * (acqua > bagnato.value ? acqua / c.bagna : -1 / c.asciuga), 0, 1);
      polvere.value = THREE.MathUtils.clamp(polvere.value + dt * ((suo * (1 - umida) + tempesta) / c.impolvera - bagnato.value / c.lava), 0, c.massimo);
    }
  }

  /** Gocce che cadono. Nell'abitacolo e sotto la pancia non piove. */
  private piove(vento: THREE.Vector3, ora: number, dt: number): void {
    const { camera } = this.motore;
    let e: Elicottero | null = this.sessione?.elicottero ?? null;
    for (const altro of this.elicotteri.values()) if (!this.sessione && altro.radice.visible && (!e || altro.radice.position.distanceTo(camera.position) < e.radice.position.distanceTo(camera.position))) e = altro;
    this.pioggia.aggiorna(camera, vento, this.meteo.adesso.pioggia, ora, dt, e && { inverso: e.stato.inverso.value, tetto: new THREE.Vector3(...e.dati.coperto) });
  }

  /** Decide chi va nella mappa dedicata delle ombre: in volo l'elicottero attivo con corda e carico, in vetrina tutti e due. */
  private faiOmbre(alto: number, dt: number): void {
    const { camera } = this.motore;
    const s = this.sessione;
    const corpi: Corpo[] = [];
    const dischi: DiscoOmbra[] = [];
    for (const [id, e] of this.elicotteri) {
      const suo = !s || id === s.attivo;
      const portato = !!s?.operazioni.porta(id);
      e.inStrato(suo || portato ? STRATI.elicottero : STRATI.mondo);
      if (suo) corpi.push(e.corpo());
      if (suo) dischi.push(...e.dischiOmbra());
    }
    const altro = s?.operazioni.corpo();
    if (altro) corpi.push(altro);
    const vicini = [...this.elicotteri.values()].filter((e) => e.radice.visible && e.radice.position.distanceTo(camera.position) < 160).flatMap((e) => e.contatti());
    if (altro && altro.raggio > 1) vicini.push([...altro.centro.toArray(), altro.raggio * 0.7]);
    premi(vicini);
    const { x, z } = camera.position;
    this.ombre.aggiorna(camera, this.cielo.direzione, corpi, dischi, alto, Math.max(0, this.rilievo.altezza(x, z)), dt, this.turni);
  }

  avvia(): void {
    this.motore.alGuasto = () => void this.rinasci();
    // interrotta mentre si caricava: si comincia dalla ripresa
    if (this.motore.perso) void this.rinasci();
    this.gira60();
    // il `blur` lo segue la regia: col controller può non essere un'interruzione vera (vedi `Fuoco`)
    document.addEventListener('visibilitychange', () => {
      this.pausa(document.hidden);
      this.alleInterruzioni?.({ testo: 'gioco in secondo piano' });
    });
    addEventListener('pagehide', () => this.alleInterruzioni?.({ testo: 'pagina chiusa' }));
  }

  private gira60(): void {
    this.motore.renderer.setAnimationLoop((t: number) => this.fotogramma(t));
  }

  /** Momenti delle ultime interruzioni della scheda video, in millisecondi. */
  private guasti: number[] = [];

  /**
   * La scheda video si è interrotta (memoria piena, app in secondo piano a lungo, calore). Volo, missione e mondo stanno nella memoria normale:
   * si aspetta di essere in primo piano, si riparte con una scheda nuova e si riprende dallo stesso istante.
   */
  async rinasci(): Promise<void> {
    const c = CONFIG.guasto;
    const adesso = performance.now();
    this.guasti = [...this.guasti.filter((t) => adesso - t < c.entro * 1000), adesso];
    const scopri = copri('Un attimo…', 'La scheda video dell’iPad si è interrotta. Riprendo da dove eri.');
    try {
      if (this.guasti.length > c.massimo) throw new Error(`${this.guasti.length} interruzioni in pochi minuti`);
      for (let prova = 1; ; prova++) {
        while (document.hidden) await new Promise((r) => document.addEventListener('visibilitychange', r, { once: true }));
        await new Promise((r) => setTimeout(r, c.attesa * prova * 1000));
        try {
          await this.motore.rinasci();
          break;
        } catch (e) {
          registraErrore(e);
          if (prova >= c.tentativi) throw e;
        }
      }
      const { renderer } = this.motore;
      // l'interruzione dice che si chiedeva troppo: si riparte più leggeri, e si risale con calma
      if (this.risoluzioneAutomatica) this.motore.risoluzione(this.adatta.ricomincia());
      this.timer = new THREE.GPUTimer(renderer);
      this.misuraInCorso = false;
      this.composizione.rinasci();
      this.cielo.rinasci(renderer);
      this.ombre.daRifare();
      this.riquadro.rinasci();
      await this.compila();
      this.ultimo = null;
      this.azzeraMisure();
      this.disegna();
      this.gira60();
    } catch (e) {
      erroreGrave('La scheda video si è interrotta', e);
    } finally {
      scopri();
    }
  }

  pausa(ferma: boolean): void {
    this.inPausa = ferma;
    this.ultimo = null;
  }

  private fotogramma(t: number): void {
    if (this.inPausa || this.motore.perso) return;
    const ms = this.ultimo === null ? null : t - this.ultimo;
    // iPad caldo e già al minimo: uno sì e uno no, 30 costanti
    if (this.adatta.mezzi && this.risoluzioneAutomatica && this.sessione && !this.congelato && ms !== null && ms < 25) return;
    this.ultimo = t;
    if (ms === null) return this.disegna();
    this.statistiche.aggiungi(ms);
    this.avanza(ms);
    if (this.sessione && !this.congelato && this.risoluzioneAutomatica) {
      const gpu = this.gpu.riassunto();
      const nuova = this.adatta.aggiungi(ms, gpu.campioni ? gpu.msMedi : null);
      if (nuova !== null) this.motore.risoluzione(nuova);
    }
  }

  /** Un fotogramma intero: comandi, fisica, disegno, interfaccia. Senza disegno serve solo agli script di prova. */
  avanza(ms: number, disegna = true): void {
    const dt = (this.reale = Math.min(ms / 1000, 0.25));
    this.leggiIngressi?.(dt);
    this.leggiComandi?.(dt * this.rallenta);
    if (!this.congelato) this.ciclo.avanza((ms / 1000) * this.rallenta);
    this.primaDiDisegnare?.(ms / 1000);
    if (disegna) this.disegna();
    else this.applica();
    this.dopoIlDisegno?.(dt);
    this.ascolta?.(dt);
  }

  /** Disegna un fotogramma con lo stato attuale. */
  disegna(): void {
    const { renderer, scena, camera } = this.motore;
    const conta = renderer.info.render;
    const inizio = performance.now();
    this.applica();
    const cronometra = !this.misuraInCorso;
    if (cronometra) this.timer.begin();
    // i contatori si azzerano da soli a ogni fotogramma: si leggono qui, appena disegnato
    const prima = { d: conta.drawCalls, t: conta.triangles };
    this.riquadro.disegna(this.turni.vistaGancio);
    this.composizione.sulMondo(() => {
      presenze.per(camera, () => renderer.render(scena, camera));
      this.lavoro = { disegni: conta.drawCalls - prima.d, triangoli: Math.round(conta.triangles - prima.t) };
    });
    this.composizione.finisci(camera);
    if (cronometra) {
      this.misuraInCorso = true;
      this.timer
        .end()
        .then((r) => r && this.gpu.aggiungi(r.delta))
        .catch(registraErrore)
        .finally(() => (this.misuraInCorso = false));
    }
    this.cpu.aggiungi(performance.now() - inizio);
  }

  /** Punta la vista dal gancio; null se non si mostra. */
  private vistaDalGancio(): THREE.PerspectiveCamera | null {
    const s = this.sessione;
    const { attrezzo, corda } = s?.operazioni ?? {};
    const mostra = s && corda && attrezzo && !corda.riposto && s.telecamere.tipo !== 'gancio' && s.telecamere.tipo !== 'foto';
    if (!mostra) return this.riquadro.inquadra(null, new THREE.Vector3(), 0, new THREE.Vector3());
    const da = s.telecamere.occhioGancio(s.volo, s.elicottero.radice.position, s.elicottero.radice.quaternion, corda);
    return this.riquadro.inquadra(corda, attrezzo.vista, s.volo.letture.prua, da);
  }

  /** Ricomincia a misurare da zero (a ogni nuova scena di prova). */
  azzeraMisure(): void {
    this.statistiche.azzera();
    this.cpu.azzera();
    this.gpu.azzera();
  }

  misure(): Misure {
    const { info, domElement } = this.motore.renderer;
    const gpu = this.gpu.riassunto();
    return {
      ...this.statistiche.riassunto(),
      msCpu: this.cpu.riassunto().msMedi,
      msGpu: gpu.campioni ? gpu.msMedi : null,
      larghezza: domElement.width,
      altezza: domElement.height,
      ...this.lavoro,
      memoria: info.memory.total,
    };
  }
}
