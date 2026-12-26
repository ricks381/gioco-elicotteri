import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cameraWorldMatrix, float, Fn, hash, If, instanceIndex, int, mix, property, select, smoothstep, uint, uniform, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { CONFIG } from '../config';
import { limita } from '../physics/numeri';
import type { VentoRotore } from '../physics/ventoRotore';
import { luce } from '../world/luce';
import { FONDI, GRANI, type Grano, type LeggiSuolo } from './superfici';
import type { Coppia, Numero, Quaterna } from './tipi';

/** Ricordi della scia: uno ogni decimo di secondo, per tre secondi. Un granello parte da dov'era l'elicottero quando si è alzato. */
const RICORDI = 32;
const OGNI = 0.1;
/** Attorno alla scia: otto direzioni per due distanze, ognuna con il suo terreno. */
const [SPICCHI, ANELLI] = [8, 2];

/**
 * Come vola ogni cosa. `grande` = larghezza in metri; `lungo` = quante volte più lungo che largo;
 * `salta` = altezza dei salti (m); `corre` = quanto segue l'aria; `gira` = quanto si rigira; `colore` sRGB.
 */
const ASPETTO: Record<Grano, { grande: number; lungo: number; salta: number; corre: number; gira: number; colore: number }> = {
  sabbia: { grande: 0.016, lungo: 8, salta: 0.5, corre: 0.75, gira: 0, colore: 0xc9a978 },
  sassolini: { grande: 0.034, lungo: 1.3, salta: 0.55, corre: 0.4, gira: 1, colore: 0x8f8574 },
  fili: { grande: 0.02, lungo: 7, salta: 1.5, corre: 0.5, gira: 1, colore: 0x9a9a52 },
  foglie: { grande: 0.075, lungo: 1.5, salta: 3.2, corre: 0.42, gira: 1, colore: 0x8a6a34 },
  neve: { grande: 0.026, lungo: 5, salta: 0.8, corre: 0.7, gira: 0, colore: 0xffffff },
  carta: { grande: 0.13, lungo: 1.4, salta: 2.2, corre: 0.4, gira: 1, colore: 0xe8e4da },
  gocce: { grande: 0.026, lungo: 6, salta: 1.5, corre: 0.55, gira: 0, colore: 0xf4f9fc },
};

/**
 * Sabbia, sassolini, fili d'erba, foglie, neve e gocce che corrono via da sotto il rotore.
 * Nessuna memoria: posizione e vita si calcolano nei vertici dal numero del granello e dal tempo.
 */
export class Granelli {
  readonly mesh: THREE.Mesh;
  private readonly tempo = uniform(0);
  private readonly testa = uniform(0);
  /** Quanti ce ne sono dove il terreno ne alza di più. */
  private readonly pieno = uniform(CONFIG.polvere.granelli);
  private readonly posti = Array.from({ length: RICORDI }, () => new THREE.Vector4());
  private readonly forze = Array.from({ length: RICORDI }, () => new THREE.Vector4(0, 0, 8, 0));
  /** Per spicchio: che granello, quanti, vento da cui comincia. */
  private readonly settori = Array.from({ length: SPICCHI * ANELLI }, () => new THREE.Vector4());
  private indice = 0;
  private attesa = 0;
  private ultimo = -10;

  constructor(quota: (p: Coppia) => Numero) {
    const m = new THREE.MeshBasicNodeMaterial({ name: 'granelli', side: THREE.DoubleSide });
    const posti = uniformArray(this.posti, 'vec4');
    const forze = uniformArray(this.forze, 'vec4');
    const settori = uniformArray(this.settori, 'vec4');
    const forme = uniformArray(GRANI.map((g) => { const a = ASPETTO[g]; return new THREE.Vector4(a.grande, a.lungo, a.salta, a.corre); }), 'vec4');
    const tinte = uniformArray(GRANI.map((g) => { const a = ASPETTO[g]; const c = new THREE.Color(a.colore); return new THREE.Vector4(c.r, c.g, c.b, a.gira); }), 'vec4');
    const prendi = (a: { element(i: unknown): unknown }, i: unknown) => a.element(i) as unknown as Quaterna;
    const angolo = attribute<'vec3'>('position', 'vec3');
    const tinta = property('vec3', 'tintaGranello');
    m.positionNode = Fn(() => {
      const id = uint(instanceIndex);
      const caso = (k: number, altro: unknown = uint(0)) => hash(id.mul(uint(31)).add(uint(k * 7919 + 13)).add(altro as never)) as unknown as Numero;
      const vita = caso(1).mul(1.3).add(0.7).toVar();
      const giro = this.tempo.div(vita).add(caso(2).mul(37)).toVar();
      const volta = uint(giro.floor()).mul(uint(104729)).toVar();
      const f = giro.fract().toVar();
      const eta = f.mul(vita).toVar();
      const quando = int(this.testa.sub(eta.div(OGNI).floor()).add(RICORDI * 4)).mod(int(RICORDI)).toVar();
      const posto = prendi(posti as never, quando).toVar();
      const forza = prendi(forze as never, quando).toVar();
      const esce = vec3(0, -1e4, 0).toVar();
      If(forza.x.greaterThan(4), () => {
        const a = caso(3, volta).toVar();
        const s0 = caso(4, volta).mul(1.35).add(0.4).toVar();
        const dove = int(a.mul(SPICCHI).floor().clamp(0, SPICCHI - 1)).add(select(s0.greaterThan(1.05), int(SPICCHI), int(0))).toVar();
        const settore = prendi(settori as never, dove).toVar();
        // dove se ne alzano pochi volano solo i primi della fila: gli altri non si mandano nemmeno alla scheda video
        If(float(id).add(0.5).div(this.pieno).lessThan(settore.y), () => {
          const che = int(settore.x.add(0.5)).toVar();
          const forma = prendi(forme as never, che).toVar();
          const colore = prendi(tinte as never, che).toVar();
          const ang = a.mul(Math.PI * 2);
          const verso = vec2(ang.sin(), ang.cos().negate()).toVar();
          const lungo = verso.dot(vec2(posto.zw.sub(posto.xy)).div(posto.zw.sub(posto.xy).length().max(0.01)));
          const soffia = forza.x.mul(select(s0.lessThan(1), s0, s0.pow(-1.1))).mul(forza.w.mul(lungo.mul(lungo).mul(-2).add(1)).add(1)).toVar();
          const corre = soffia.mul(forma.w).mul(caso(6).mul(0.6).add(0.55)).toVar();
          // parte forte e rallenta; chi si rigira fa anche una curva
          const strada = corre.mul(eta).mul(eta.mul(-0.16).add(1).max(0.55)).toVar();
          const fianco = vec2(verso.y.negate(), verso.x);
          const curva = colore.w.mul(caso(7).sub(0.5)).mul(eta).mul(eta).mul(3.4);
          const centro = mix(posto.xy, posto.zw, caso(8, volta)).add(verso.mul(s0.mul(forza.z).add(strada))).add(fianco.mul(curva)).toVar();
          const terra = quota(centro as unknown as Coppia).max(select(settore.w.greaterThan(0.5), forza.y, float(-1e3))).toVar();
          // a salti sempre più bassi; le cose leggere salgono in un salto solo
          const salti = select(forma.z.greaterThan(1), float(1), caso(9).mul(2.4).add(1).floor());
          const fase = f.mul(salti).toVar();
          const arco = fase.fract().mul(fase.fract().oneMinus()).mul(4);
          const alto = arco.mul(forma.z).mul(caso(10).mul(caso(11)).mul(1.9).add(0.12)).mul(smoothstep(4, 22, soffia).mul(0.8).add(0.35)).mul(fase.floor().mul(0.55).add(1).reciprocal()).toVar();
          const p = vec3(centro.x, terra.add(0.03).add(alto), centro.y).toVar();
          const via = cameraPosition.sub(p).toVar();
          const d = via.length().toVar();
          // mai più piccoli di un puntino: lontano ne restano meno, della stessa grandezza
          const vera = forma.x.mul(caso(12).mul(0.9).add(0.55)).toVar();
          const minimo = d.mul(0.00085);
          const grande = vera.max(minimo).toVar();
          If(caso(13).lessThan(vera.div(grande).pow(1.5)).and(d.greaterThan(0.6)), () => {
            const [dx, dy] = [cameraWorldMatrix.mul(vec4(1, 0, 0, 0)).xyz.toVar(), cameraWorldMatrix.mul(vec4(0, 1, 0, 0)).xyz.toVar()];
            const v = vec3(verso.x, arco.sub(0.5).mul(-0.2), verso.y).toVar();
            const lib = this.tempo.mul(caso(14).mul(9).add(5)).add(caso(15).mul(6.28)).toVar();
            const asse2 = mix(vec2(v.dot(dx), v.dot(dy)), vec2(lib.cos(), lib.sin()), colore.w).toVar();
            const vede = asse2.length().clamp(0.15, 1).toVar();
            asse2.divAssign(asse2.length().max(0.01));
            const [d1, d2] = [dx.mul(asse2.x).add(dy.mul(asse2.y)), dy.mul(asse2.x).sub(dx.mul(asse2.y))];
            // le foglie si vedono ora di piatto ora di taglio
            const piatto = mix(float(1), lib.mul(0.77).sin().abs().mul(0.85).add(0.15), colore.w);
            const svanisce = smoothstep(0, 0.06, f).mul(smoothstep(1, 0.8, f));
            const piano = p.toVar();
            p.addAssign(d1.mul(angolo.x).mul(grande.mul(mix(forma.y.mul(vede), forma.y, colore.w))).add(d2.mul(angolo.y).mul(grande).mul(piatto)).mul(svanisce));
            const sole = luce.diretta.mul(mix(float(0.13), lib.mul(1.3).sin().mul(0.13).add(0.22), colore.w));
            // sabbia, neve e gocce in controluce si accendono
            const contro = smoothstep(0.3, 1, via.div(d).dot(luce.verso).negate()).mul(colore.w.oneMinus()).mul(1.5).add(1);
            const vario = caso(16).mul(0.5).add(0.72);
            tinta.assign(colore.rgb.mul(vario).mul(sole.mul(contro).add(luce.cielo.mul(0.45))));
            // un foglio è un rettangolo vero, che rotola nell'aria con una piega lungo la diagonale
            If(che.equal(int(GRANI.indexOf('carta'))), () => {
              p.assign(piano);
              const [g1, g2] = [lib.mul(0.31).toVar(), lib.mul(0.62).add(caso(15).mul(9)).toVar()];
              const lungoF = vec3(g1.cos(), g2.mul(0.7).sin().mul(0.35), g1.sin()).normalize().toVar();
              const primo = vec3(g1.sin().negate().mul(g2.cos()), g2.sin(), g1.cos().mul(g2.cos()));
              const largoF = primo.sub(lungoF.mul(primo.dot(lungoF))).normalize().toVar();
              const dritto = lungoF.cross(largoF).toVar();
              const q = vec2(angolo.x.sub(angolo.y), angolo.x.add(angolo.y));
              const piega = angolo.y.abs().mul(caso(17).mul(0.9).add(0.15)).toVar();
              p.addAssign(lungoF.mul(q.x.mul(forma.y)).add(largoF.mul(q.y)).add(dritto.mul(piega)).mul(grande).mul(svanisce));
              // i due lembi guardano da parti diverse: uno prende più sole dell'altro, e un po' ne passa attraverso
              const guarda = dritto.add(largoF.sub(lungoF).mul(angolo.y.mul(piega).mul(2.4))).normalize().dot(luce.verso).abs();
              // quasi tutti bianchi, qualcuno di cartone
              const tipo = mix(colore.rgb, vec3(0.36, 0.23, 0.13), caso(18).greaterThan(0.8).toFloat());
              tinta.assign(tipo.mul(caso(16).mul(0.2).add(0.8)).mul(luce.diretta.mul(guarda.mul(0.27).add(0.05)).add(luce.cielo.mul(0.45))));
            });
            esce.assign(p);
          });
        });
      });
      return esce;
    })();
    // la proprietà si scrive insieme alla posizione; assegnare direttamente un `varying` non basta: il valore iniziale vince
    m.colorNode = varying(tinta, 'vGranello');
    const g = new THREE.InstancedBufferGeometry();
    // un rombo: a pochi punti di grandezza sembra una scheggia, non un quadrato
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0, -0.5, 0, 0.5, 0, 0, 0, 0.5, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.instanceCount = CONFIG.polvere.granelli;
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.name = 'granelli';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  passo(dt: number, scia: VentoRotore, leggi: LeggiSuolo): void {
    this.attesa += dt;
    if (scia.forza > 4) this.ultimo = this.tempo.value;
    if (this.attesa < OGNI) return;
    this.attesa -= OGNI;
    this.indice = (this.indice + 1) % RICORDI;
    this.posti[this.indice]!.set(scia.da.x, scia.da.y, scia.a.x, scia.a.y);
    this.forze[this.indice]!.set(scia.forza, scia.suolo, scia.raggio, scia.lati);
    // ogni volta si riguarda il terreno di una sola coppia di spicchi: in meno di un secondo il giro è completo
    const i = this.indice % SPICCHI;
    const a = ((i + 0.5) / SPICCHI) * Math.PI * 2;
    for (let r = 0; r < ANELLI; r++) {
      const s = scia.raggio * (r ? 1.45 : 0.75);
      const f = FONDI[leggi.che((scia.da.x + scia.a.x) / 2 + Math.sin(a) * s, (scia.da.y + scia.a.y) / 2 - Math.cos(a) * s)];
      this.settori[r * SPICCHI + i]!.set(f.grano, f.quanti * limita((scia.forza - f.soglia) / 14, 0, 1), f.soglia, f.grano === GRANI.indexOf('gocce') ? 1 : 0);
    }
  }

  /** `quanti` = da 0 a 1, meno sui dispositivi in affanno. */
  aggiorna(tempo: number, quanti: number): void {
    this.tempo.value = tempo % 4096;
    this.testa.value = this.indice;
    this.mesh.visible = this.tempo.value - this.ultimo < RICORDI * OGNI && this.tempo.value >= this.ultimo;
    this.pieno.value = CONFIG.polvere.granelli * quanti;
    (this.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.ceil(this.pieno.value * Math.max(0.001, ...this.settori.map((s) => s.y)));
  }

  svuota(): void {
    for (const f of this.forze) f.x = 0;
    this.ultimo = -10;
  }
}
