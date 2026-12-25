import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three/webgpu';
import { CONFIG } from '../config';
import { STRATI, strato } from '../fx/ombre';
import type { Agganciabile } from '../physics/carico';
import type { Comandi, Modalita } from '../physics/controllo';
import type { Onde } from '../physics/onde';
import { MondoFisico, type Ostacolo } from '../physics/mondo';
import { gradino, limita } from '../physics/numeri';
import { Volo, type Evento, type Partenza } from '../physics/volo';
import type { IdElicottero } from '../vehicles/dati';
import type { Elicottero } from '../vehicles/elicottero';
import type { Cortile } from '../loads/cortile';
import { Operazioni, type EventoCarico } from '../loads/operazioni';
import { Sagoma } from '../loads/sagoma';
import type { EventoSoccorso } from '../loads/soccorso';
import type { Visitatore } from '../world/costruzioni';
import { FARO } from '../world/faro';
import { BASE, LUOGHI, postoElicottero, type Luogo } from '../world/luoghi';
import type { Rilievo } from '../world/rilievo';
import type { Impostazioni } from './impostazioni';
import type { Motore } from './motore';
import { Telecamere } from './telecamere';

/** Chi segue il volo durante una missione. */
export interface Incaricato {
  evento(e: Evento | EventoCarico): void;
  /** Dopo un incidente, a schermo buio: si riparte dal punto di controllo. */
  ripresa(): void;
}

/** `guida` = dice cosa fare dopo: in missione non serve, lo dice già l'obiettivo. */
export type Avviso = { testo: string; tono: 'normale' | 'bene' | 'attenzione' | 'grave'; dura?: number; guida?: true };

interface Detrito {
  corpo: RAPIER.RigidBody;
  oggetto: THREE.Object3D;
}

/** Un volo: mondo fisico, i due elicotteri, telecamere, eventi, incidenti e ripartenze. */
export class Sessione {
  readonly telecamere: Telecamere;
  readonly voli: ReadonlyMap<IdElicottero, Volo>;
  /** Corda, gancio e oggetti da sollevare. */
  readonly operazioni: Operazioni;
  attivo: IdElicottero = 'seahawk';
  /** Messaggi per il pilota. */
  avvisa: (a: Avviso) => void = () => {};
  /** Suoni e animazioni dell'interfaccia. */
  alEvento: (e: Evento | EventoCarico) => void = () => {};
  /** Da 0 a 1: quanto coprire lo schermo durante la ripartenza. */
  buio = 0;
  /** Dove si vuole andare, scelto sulla mappa. */
  destinazione: { x: number; z: number; nome: string } | null = null;
  /** Missione in corso: l'obiettivo di adesso, da mostrare al posto della destinazione, e chi la segue. */
  obiettivo: { x: number; z: number; nome: string; raggio: number } | null = null;
  incarico: Incaricato | null = null;
  /** Modalità di comando obbligata (nelle lezioni), qualunque sia quella scelta nelle impostazioni. */
  obbligata: Modalita | null = null;
  /** Da dove si è partiti l'ultima volta, se non dal piazzale di casa: lì si torna dopo un incidente. */
  private partenza: Partenza | null = null;
  private detriti: Detrito[] = [];
  private dopoIncidente: number | null = null;
  private avvisatoLimite = 0;
  /** Fuori dai confini i comandi li tiene il gioco. */
  private mano = false;
  private fermo = 0;

  private constructor(
    private readonly mondo: MondoFisico,
    private readonly motore: Motore,
    private readonly elicotteri: ReadonlyMap<IdElicottero, Elicottero>,
    readonly rilievo: Rilievo,
    ostacoli: readonly Ostacolo[],
    cortile: Cortile,
    private readonly impostazioni: Impostazioni,
    seme: number,
  ) {
    for (const o of ostacoli) mondo.aggiungi(o);
    // da qui i raggi trovano piazzale e moli: serve a posare elicotteri e oggetti alla quota giusta
    mondo.aggiorna();
    this.telecamere = new Telecamere(motore, mondo);
    this.voli = new Map([...elicotteri.keys()].map((id) => [id, new Volo(mondo, id, seme)]));
    this.operazioni = new Operazioni(mondo, this.voli, cortile);
    this.operazioni.alEvento = (e) => this.evento(e);
    this.operazioni.alSoccorso = (e) => this.soccorso(e);
    const { trasporti, sagome } = this.operazioni;
    for (const [id, t] of trasporti) sagome.set(t, new Sagoma(elicotteri.get(id)!, cortile.modelli));
    trasporti.get('ch47')!.motivo = () => 'Il Chinook pesa più di 11 tonnellate: qui nessuno può sollevarlo';
    trasporti.get('seahawk')!.motivo = () => (elicotteri.get('seahawk')!.impianti.pieghe.t === 1 ? null : 'Prima ripiega pale e coda del Seahawk{pieghe|, dal suo pannello|: a terra, @}');
    motore.scena.add(this.operazioni.gruppo);
    for (const id of this.voli.keys()) this.posto(id);
    this.applicaImpostazioni();
  }

  static async crea(motore: Motore, elicotteri: ReadonlyMap<IdElicottero, Elicottero>, rilievo: Rilievo, ostacoli: readonly Ostacolo[], cortile: Cortile, impostazioni: Impostazioni, seme: number, onde: Onde): Promise<Sessione> {
    const mondo = await MondoFisico.crea(rilievo, BASE);
    mondo.acqua = (x, z) => {
      const fondo = -rilievo.altezza(x, z);
      return fondo < -onde.massima ? null : onde.altezza(x, z, fondo);
    };
    return new Sessione(mondo, motore, elicotteri, rilievo, ostacoli, cortile, impostazioni, seme);
  }

  get volo(): Volo {
    return this.voli.get(this.attivo)!;
  }

  get elicottero(): Elicottero {
    return this.elicotteri.get(this.attivo)!;
  }

  /** Rimette un elicottero al suo posto sul piazzale, parcheggiato. */
  private posto(id: IdElicottero): void {
    const v = this.voli.get(id)!;
    const { x, z } = postoElicottero(id);
    this.operazioni.libera(x, z, 12);
    v.riparti({ x, z });
    v.parcheggia(true);
  }

  /** Mette l'elicottero che non si pilota in un punto della mappa, parcheggiato: con pale e coda ripiegate, o aperte. */
  parcheggiaAltro(id: IdElicottero, dove: Partenza | null, ripiegato: boolean): void {
    const v = this.voli.get(id)!;
    this.elicotteri.get(id)!.impianti.pieghe.subito(ripiegato ? 1 : 0);
    if (!dove) return this.posto(id);
    this.operazioni.libera(dove.x, dove.z, 12);
    v.riparti(dove);
    v.parcheggia(true);
    v.vuoto = true;
  }

  private tempo: Parameters<Sessione['soffia']>[0] = { vento: 0, raffiche: 0 };

  get modalita(): Modalita {
    return this.obbligata ?? this.impostazioni.modalita;
  }

  /** Vento, carburante e modalità scelti nelle impostazioni. */
  applicaImpostazioni(): void {
    const i = this.impostazioni;
    for (const v of this.voli.values()) {
      v.vento.scossoni = this.modalita === 'assistita' ? CONFIG.vento.isolotto.assistita : 1;
      v.vento.faro = { x: FARO.x, z: FARO.z, base: FARO.base, alto: 26 };
      v.consumaCarburante = i.carburante;
      v.motore.durataAvvio = i.avvioRapido ? CONFIG.volo.avvioRapido : CONFIG.volo.avvioCompleto;
    }
    this.soffia(this.tempo);
    const v = this.volo;
    if (v.controllo.modalita !== this.modalita) {
      v.controllo.modalita = this.modalita;
      v.comandi.collettivo = limita(v.letture.passo, 0, 1);
    }
  }

  /** Vento del tempo che fa: vince il più forte tra questo e quello scelto nelle impostazioni. Quello di una missione, che ha anche una direzione (`da`), vale da solo. */
  soffia(tempo: { vento: number; raffiche: number; da?: number }): void {
    this.tempo = tempo;
    for (const v of this.voli.values()) {
      v.vento.velocita = tempo.da !== undefined ? tempo.vento : Math.max(CONFIG.vento.scelte[this.impostazioni.vento], tempo.vento);
      v.vento.raffiche = tempo.raffiche;
      v.vento.da = tempo.da ?? CONFIG.vento.da;
    }
  }

  /** Prende i comandi di un elicottero, dal suo posto o da un punto scelto. */
  inizia(id: IdElicottero, dove?: Partenza): void {
    this.pulisci();
    this.operazioni.daCapo(id);
    for (const altro of this.voli.keys()) {
      this.elicotteri.get(altro)!.nascondiPale(false);
      this.elicotteri.get(altro)!.fermaPale();
      this.posto(altro);
    }
    this.attivo = id;
    const v = this.volo;
    if (dove) v.riparti(dove);
    else v.parcheggia(false);
    v.controllo.modalita = this.modalita;
    this.applicaImpostazioni();
    this.telecamere.azzera();
    // si parte con portellone, rampa e porta che si chiudono, e già chiusi se si comincia in volo
    if (dove?.altezza) this.elicottero.impianti.azzera();
    else this.elicottero.impianti.chiudi();
    if (dove?.acceso) v.motore.pronto();
    else if (!dove?.altezza) {
      v.motore.accendi();
      this.avvisa({ testo: 'Avvio dei motori…', tono: 'normale', dura: v.motore.durataAvvio });
    }
  }

  /** Riporta tutti alla base. */
  allaBase(): void {
    this.partenza = null;
    this.inizia(this.attivo);
  }

  /** Comincia da terra in un luogo della mappa. */
  partiDa(l: Luogo): void {
    this.partenza = l.parti && l.parti !== 'casa' ? l.parti : null;
    if (this.partenza) this.operazioni.libera(this.partenza.x, this.partenza.z, 14);
    this.inizia(this.attivo, this.partenza ?? undefined);
  }

  private controllaArrivo(): void {
    const d = this.destinazione;
    const p = this.volo.adesso.posizione;
    if (!d || Math.hypot(d.x - p.x, d.z - p.z) > CONFIG.mappa.arrivo) return;
    this.avvisa({ testo: d.nome === 'Destinazione' ? 'Sei arrivato' : `Sei arrivato: ${d.nome}`, tono: 'bene' });
    this.destinazione = null;
  }

  /** Passa all'altro elicottero: quello lasciato resta dov'è. */
  cambia(id: IdElicottero): void {
    if (id === this.attivo || !this.puoCambiare) return;
    this.volo.parcheggia(true);
    this.operazioni.attiva(id);
    this.attivo = id;
    const v = this.volo;
    // trasportato e finito male: si riparte dal suo posto
    const dritto = new THREE.Vector3(0, 1, 0).applyQuaternion(v.adesso.rotazione).y;
    if (v.distrutto || dritto < 0.85) this.posto(id);
    v.parcheggia(false);
    v.controllo.modalita = this.modalita;
    v.controllo.azzera();
    this.telecamere.azzera();
    this.accendi();
  }

  /** Avvia i motori, se pale e coda sono al loro posto. */
  accendi(): void {
    if (!this.elicottero.impianti.prontoAlVolo) {
      this.avvisa({ testo: 'Prima apri pale e coda {pieghe|dal pannello|con @}', tono: 'attenzione', dura: 4 });
      return;
    }
    this.volo.motore.accendi();
    this.avvisa({ testo: 'Avvio dei motori…', tono: 'normale', dura: this.volo.motore.durataAvvio });
  }

  /** Pale e coda si ripiegano solo a terra, a motori spenti e rotore fermo. */
  get puoRipiegare(): boolean {
    return this.elicottero.dati.ripiega && this.puoCambiare && this.volo.motore.stato === 'spento' && !this.volo.distrutto;
  }

  get puoAprire(): boolean {
    return this.elicottero.dati.aperture.length > 0 && !this.volo.distrutto && this.volo.letture.aria * 3.6 < CONFIG.impianti.portelloneMassimo;
  }

  get puoCambiare(): boolean {
    return !this.volo.distrutto && this.volo.controllo.posato && this.volo.letture.suolo < 0.5 && this.volo.letture.appoggio > 0.5;
  }

  /** Fermo e posato in una delle due basi: tutto l'aeroporto, o la piazzola dell'isolotto. */
  get sulPiazzale(): boolean {
    const p = this.volo.adesso.posizione;
    const { aeroporto: a, faro } = LUOGHI;
    return this.puoCambiare && ((p.x > a.x0 && p.x < a.x1 && p.z > a.z0 && p.z < a.z1) || Math.hypot(p.x - faro.x, p.z - faro.z) < faro.raggio);
  }

  /** Fermo alla base da un po': il serbatoio si riempie da solo. */
  get rifornisce(): boolean {
    return this.sulPiazzale && this.fermo > 1.5 && this.volo.carburante < this.volo.carattere.carburante - 1;
  }

  /** Come lo vede chi sta a terra: auto, gabbiani, segnalatore. */
  get visitatore(): Visitatore {
    const v = this.volo;
    return { p: this.elicottero.radice.position, prua: v.letture.prua, alto: v.letture.altezza, gira: v.giri > 0.25, soffio: (x, z) => v.scia.soffia(x, z), mondo: this.mondo };
  }

  private pulisci(): void {
    for (const d of this.detriti) {
      this.mondo.rapier.removeRigidBody(d.corpo);
      d.oggetto.removeFromParent();
    }
    this.detriti = [];
    this.dopoIncidente = null;
    this.buio = 0;
    this.fermo = 0;
    this.avvisatoLimite = 0;
    this.mano = false;
  }

  passo(dt: number): void {
    this.operazioni.prima(dt);
    const suoi = this.guida();
    for (const [id, v] of this.voli) {
      const { impianti } = this.elicotteri.get(id)!;
      impianti.passo(dt);
      v.ripiegato(impianti.pieghe.t > 0.6);
      v.passo(dt);
    }
    if (suoi) Object.assign(this.volo.comandi, suoi);
    this.mondo.passo();
    for (const v of this.voli.values()) v.dopo(dt);
    this.operazioni.dopo(dt);
    const v = this.volo;
    this.fermo = v.letture.suolo < 0.5 && v.letture.appoggio > 0.5 ? this.fermo + dt : 0;
    if (this.rifornisce) v.carburante = Math.min(v.carattere.carburante, v.carburante + CONFIG.volo.rifornimento * dt);
    // in una base aggiustano anche il motore
    if (this.sulPiazzale && this.fermo > 1.5 && v.motore.salute < 1) {
      v.motore.salute = Math.min(1, v.motore.salute + CONFIG.volo.riparazione * dt);
      if (v.motore.salute === 1) this.avvisa({ testo: 'Motore riparato', tono: 'bene' });
    }
    for (const e of v.eventi.splice(0)) this.evento(e);
    for (const altro of this.voli.values()) {
      if (altro === v) continue;
      // l'altro elicottero si fa sentire solo se, appeso o lasciato cadere, prende un colpo
      for (const e of altro.eventi.splice(0)) if (e.tipo === 'incidente' && !this.incarico) this.avvisa({ testo: `${altro.dati.nome} distrutto. Con Riparti dalla base torna intero`, tono: 'grave', dura: 6 });
    }
    if (v.lasciaCarico) {
      const { nome } = this.operazioni.corda.carico!;
      this.operazioni.sgancia();
      if (!this.operazioni.corda.carico) this.avvisa({ testo: `${nome} a terra: sganciato da solo`, tono: 'normale' });
    }
    this.confini(dt);
    this.controllaArrivo();
    if (v.bagnato > 0 && !v.distrutto && v.bagnato - dt <= 0.5 && v.bagnato > 0.5) this.avvisa({ testo: 'Sei in acqua: risali subito, la fusoliera si riempie', tono: 'grave', dura: 5 });
    if (this.dopoIncidente !== null) {
      this.dopoIncidente += dt;
      const { attesa, dissolvenza } = CONFIG.incidente;
      this.buio = gradino(this.dopoIncidente, attesa, attesa + dissolvenza);
      if (this.buio >= 1) {
        const buio = this.buio;
        if (this.incarico) this.incarico.ripresa();
        else this.inizia(this.attivo, this.partenza ?? undefined);
        this.buio = buio;
      }
    } else if (this.buio > 0) this.buio = Math.max(0, this.buio - dt / CONFIG.incidente.dissolvenza);
  }

  /** Oscura lo schermo e riparte, come dopo un incidente ma senza aver rotto niente. */
  sfuma(): void {
    this.dopoIncidente ??= 0;
  }

  /** Dopo un incidente, o mentre si sta per ripartire. */
  get inRipartenza(): boolean {
    return this.dopoIncidente !== null;
  }

  private evento(e: Evento | EventoCarico): void {
    this.incarico?.evento(e);
    const kmh = (v: number) => v.toLocaleString('it-IT', { maximumFractionDigits: 1 });
    if (e.tipo === 'atterraggio') {
      if (e.voto === 'perfetto') this.avvisa({ testo: 'Atterraggio perfetto', tono: 'bene' });
      else if (e.voto === 'duro') this.avvisa({ testo: `Atterraggio duro: ${kmh(e.velocita)} m/s. Scendi più piano`, tono: 'attenzione' });
      else this.avvisa({ testo: `Danni: hai toccato a ${kmh(e.velocita)} m/s. Il motore ha perso potenza`, tono: 'grave', dura: 5 });
      this.telecamere.scuoti(limita((e.velocita - 0.8) / 5, 0, 0.8));
    } else if (e.tipo === 'incidente') {
      this.avvisa({ testo: { pale: 'Le pale hanno urtato un ostacolo', schianto: 'Impatto troppo violento', acqua: 'Finito in acqua' }[e.causa], tono: 'grave', dura: 4 });
      this.telecamere.scuoti(1);
      this.dopoIncidente = 0;
      this.operazioni.sgancia();
      this.operazioni.attiva(this.attivo);
      this.spezzaPale();
    } else if (e.tipo === 'senzaCarburante') this.avvisa({ testo: 'Carburante finito', tono: 'grave', dura: 5 });
    else if (e.tipo === 'aggancio') this.agganciato(e.chi);
    else if (e.tipo === 'botta') {
      const danni = Math.round((1 - e.salute) * 100);
      this.avvisa({ testo: `${e.chi.nome}: urto a ${kmh(e.velocita)} m/s, danni ${danni}%`, tono: danni > 50 ? 'grave' : 'attenzione', dura: 4 });
      if (e.chi.corda) this.telecamere.scuoti(limita(e.velocita / 12, 0.1, 0.5));
    }
    this.alEvento(e);
  }

  private soccorso(e: EventoSoccorso): void {
    if (e.tipo === 'pronto') this.avvisa({ testo: 'Verricello pronto: vai sopra la persona e {gancio|tocca Cala cavo}', tono: 'bene', dura: 6, guida: true });
    else if (e.tipo === 'aBordo') this.avvisa({ testo: e.restano ? `A bordo! ${e.restano === 1 ? 'Ne resta una' : `Ne restano ${e.restano}`}` : this.incarico ? 'Sono tutti a bordo' : 'Persona a bordo. Atterra per farla scendere', tono: 'bene', dura: 6 });
    else this.avvisa({ testo: e.salva ? 'La persona è in salvo' : 'La persona è scesa', tono: 'bene', dura: 6 });
  }

  private agganciato(chi: Agganciabile): void {
    const { corda } = this.operazioni;
    if (chi.persona) return this.avvisa({ testo: 'Persona agganciata: {gancio|tocca Porta a bordo} e resta fermo', tono: 'bene', dura: 6, guida: true });
    const t = (kg: number) => Math.round(kg).toLocaleString('it-IT');
    if (corda.troppo) this.avvisa({ testo: `${chi.nome}: ${t(chi.massa)} kg, troppo pesante. Il gancio regge ${t(corda.capacita)} kg`, tono: 'grave', dura: 6 });
    else this.avvisa({ testo: `Aggancio riuscito: ${chi.nome}, ${t(chi.massa)} kg. Sali piano per tendere la corda`, tono: 'bene', dura: 5, guida: true });
  }

  /** Le pale si staccano e volano via con la velocità che avevano. */
  private spezzaPale(): void {
    const v = this.volo;
    const e = this.elicottero;
    e.anima(v, 1, 0);
    const giri = Math.max(0.25, v.giri);
    const omega = (v.dati.volo.giri / 60) * 2 * Math.PI * giri * CONFIG.incidente.slancio;
    const pale = e.copiaPale();
    e.nascondiPale(true);
    const perRotore = pale.length / v.dati.volo.rotori.length;
    const asse = new THREE.Vector3(0, 1, 0).applyQuaternion(v.adesso.rotazione);
    pale.forEach((oggetto, i) => {
      const r = v.dati.volo.rotori[Math.floor(i / perRotore)]!;
      const direzione = new THREE.Vector3().fromArray(oggetto.userData.direzione as number[]);
      const q = oggetto.quaternion.clone();
      const corpo = this.mondo.rapier.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(oggetto.position.x, oggetto.position.y, oggetto.position.z).setRotation(q).setCcdEnabled(true).setAngularDamping(0.4));
      const lungo = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), direzione);
      const centro = direzione.clone().multiplyScalar(r.raggio * 0.55);
      this.mondo.rapier.createCollider(RAPIER.ColliderDesc.cuboid(r.raggio * 0.42, 0.06, 0.22).setTranslation(centro.x, centro.y - 0.15, centro.z).setRotation(lungo).setMass(95).setFriction(0.6), corpo);
      const giro = asse.clone().multiplyScalar(omega * r.senso);
      const via = direzione.clone().applyQuaternion(q).cross(asse).multiplyScalar(-omega * r.senso * r.raggio * 0.55).add(v.letture.velocita);
      corpo.setLinvel(via, true);
      corpo.setAngvel(giro, true);
      this.motore.scena.add(oggetto);
      strato(oggetto, STRATI.mondo);
      this.detriti.push({ corpo, oggetto });
    });
  }

  /** Al bordo della mappa: prima un avviso, poi una mano invisibile gira l'elicottero e lo riporta piano verso il centro. */
  private confini(dt: number): void {
    const v = this.volo;
    const p = v.adesso.posizione;
    const lontano = Math.max(Math.abs(p.x), Math.abs(p.z));
    const { avviso, ritorno } = CONFIG.confini;
    const manca = LUOGHI.lato / 2 - lontano;
    this.avvisatoLimite = manca < avviso ? this.avvisatoLimite - dt : 0;
    if (manca >= ritorno || this.dopoIncidente !== null) {
      if (this.mano && manca > ritorno * 1.6) {
        this.mano = false;
        this.applicaImpostazioni();
      }
    } else if (!this.mano && !v.controllo.posato) {
      this.mano = true;
      this.avvisatoLimite = 0;
    }
    if (this.avvisatoLimite < 0 || (manca < avviso && this.avvisatoLimite === 0)) {
      this.avvisa(this.mano ? { testo: 'Fine della mappa: ti riporto indietro', tono: 'attenzione', dura: 4 } : { testo: 'La mappa finisce qui vicino: torna indietro', tono: 'attenzione', dura: 4 });
      this.avvisatoLimite = 6;
    }
  }

  /** Comandi della mano invisibile: velocità verso il centro della mappa, muso che ci si gira. Restituisce quelli del pilota, da rimettere. */
  private guida(): Comandi | null {
    if (!this.mano) return null;
    const v = this.volo;
    const suoi = { ...v.comandi };
    const p = v.adesso.posizione;
    const verso = Math.atan2(-p.x, p.z);
    const prua = v.letture.prua;
    const scarto = Math.atan2(Math.sin(verso - prua), Math.cos(verso - prua));
    v.controllo.modalita = 'assistita';
    Object.assign(v.comandi, { avanti: 0.45 * Math.cos(scarto), destra: 0.45 * Math.sin(scarto), gira: limita(scarto, -0.5, 0.5), su: suoi.su });
    return suoi;
  }

  /** Posizione interpolata tra gli ultimi due passi, animazioni e telecamera. */
  anima(alfa: number, dt: number): void {
    for (const [id, v] of this.voli) this.elicotteri.get(id)!.anima(v, alfa, dt);
    this.operazioni.anima(alfa, dt);
    for (const d of this.detriti) {
      d.oggetto.position.copy(d.corpo.translation());
      d.oggetto.quaternion.copy(d.corpo.rotation() as THREE.Quaternion);
    }
    const { prima, adesso } = this.volo;
    this.telecamere.aggiorna(dt, this.volo, new THREE.Vector3().lerpVectors(prima.posizione, adesso.posizione, alfa), new THREE.Quaternion().slerpQuaternions(prima.rotazione, adesso.rotazione, alfa), this.operazioni.corda, this.operazioni.attrezzo.vista);
  }

  /** Torna alla vetrina: elicotteri ai loro posti, pale al loro posto. */
  finisci(): void {
    this.pulisci();
    this.operazioni.finisci();
    for (const [id, e] of this.elicotteri) {
      this.posto(id);
      e.nascondiPale(false);
      e.fermaPale();
    }
  }
}
