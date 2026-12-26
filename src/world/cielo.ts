import * as THREE from 'three/webgpu';
import { cameraPosition, dot, exp, float, floor, fog, fract, Fn, If, length, max, mix, normalize, pmremTexture, positionWorld, pow, smoothstep, sqrt, uniform, vec2, vec3 } from 'three/tsl';
import { CONFIG } from '../config';
import type { Turni } from '../fx/turni';
import type { Coppia, Numero, Terna } from '../fx/tipi';
import { type AriaCielo, ariaCielo, type Colore, G, mediaCielo } from './aria-cielo';
import { luce } from './luce';
import { buio, Meteo, type Tempo } from './meteo';
import { Nubi } from './nubi';
import { direzioneLuna, direzioneSole } from './sole';

const colore = () => uniform(new THREE.Vector3());

/** Cielo, sole, luna, stelle, nuvole, riflessi, foschia e nebbia. Le ombre stanno in `src/fx/ombre.ts`. */
export class Cielo {
  /** La luce che fa le ombre: il sole, e di notte la luna. */
  readonly sole = new THREE.DirectionalLight(0xffffff, 1);
  /** Direzione verso chi illumina. */
  readonly direzione = new THREE.Vector3(0, 1, 0);
  /** Seno dell'altezza del sole vero, anche quando è sotto l'orizzonte. */
  altezzaSole = 1;
  readonly nubi = new Nubi();
  private readonly gruppo = new THREE.Group();
  private readonly volta: THREE.Mesh;
  private pmrem: THREE.PMREMGenerator;
  private riflessi: THREE.CubeRenderTarget | null = null;
  /** Il cielo da solo, per ricavarne i riflessi. Sempre la stessa: Three.js tiene in memoria tutto ciò che è legato a ogni scena disegnata. */
  private readonly soloCielo = new THREE.Scene();
  /** Ora e tempo per cui sono stati fatti i riflessi. */
  private fatti = '';
  private attesa = 0;

  private readonly u = {
    versoSole: uniform(new THREE.Vector3(0, 1, 0)),
    versoLuna: uniform(new THREE.Vector3(0, 1, 0)),
    alto: uniform(1),
    betaR: colore(), betaM: colore(), betaMTot: colore(), sole: colore(),
    /** Luce sulle nuvole: diretta e diffusa. */
    nubeSole: colore(), nubeCielo: colore(),
    notte: uniform(0),
    crepuscolo: uniform(0),
    /** 1 mentre si disegna il cielo per i riflessi: niente disco del sole, stelle e nuvole precise. */
    riflesso: uniform(0),
    disco: uniform(1),
    /** Colore della nebbia, densità della foschia, della nebbia al suolo e altezza a cui si dirada. */
    velo: colore(),
    grigio: uniform(0),
    foschia: uniform(1e-4),
    nebbia: uniform(0),
    spessa: uniform(60),
    suolo: uniform(0),
    /** Quanto l'occhio si è aperto: al sole basso tutto appare più chiaro di quanto sia. */
    occhio: uniform(1),
    /** Quanto le nuvole lontane si confondono col cielo. */
    velata: uniform(0.03),
  };

  constructor(renderer: THREE.WebGPURenderer, private readonly scena: THREE.Scene) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    const m = new THREE.NodeMaterial();
    m.name = 'cielo';
    m.side = THREE.BackSide;
    m.depthWrite = false;
    m.fog = false;
    m.colorNode = this.disegno();
    // una sfera fitta: facce enormi, tagliate accanto alla telecamera, da certe angolazioni diventavano di un colore solo
    this.volta = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 4), m);
    this.volta.scale.setScalar(CONFIG.disegno.lontano * 0.9);
    this.volta.frustumCulled = false;
    this.volta.renderOrder = 50;
    this.volta.name = 'cielo';
    this.gruppo.add(this.volta, this.sole, this.sole.target);
    scena.add(this.gruppo);
  }

  /** Stelle fisse: puntini in caselle a caso, di luce e tinta diverse. */
  private stelle(d: Terna): Terna {
    return Fn(() => {
      const strato = (fitte: number, rare: number) => {
        const p = d.mul(fitte).toVar();
        const c = floor(p).toVar();
        const q = fract(c.mul(vec3(0.1031, 0.103, 0.0973))).toVar();
        q.addAssign(dot(q, q.yzx.add(33.33)));
        const caso = fract(vec3(q.x.add(q.y).mul(q.z), q.x.add(q.z).mul(q.y), q.y.add(q.z).mul(q.x))).toVar();
        const o = fract(p).sub(0.5).sub(caso.zxy.sub(0.5).mul(0.6));
        const luce = smoothstep(0.17, 0.03, length(o)).mul(smoothstep(rare, 1, caso.x).pow(2).mul(1.6).add(0.12)).mul(caso.x.greaterThan(rare).toFloat());
        return mix(vec3(1, 0.86, 0.72), vec3(0.76, 0.87, 1), caso.y).mul(luce);
      };
      const via = d.dot(vec3(0.48, 0.42, -0.77)).toVar();
      const lattea = via.mul(via).mul(-14).exp().mul(this.nubi.leggi(vec2(d.x.add(d.z.mul(0.4)), d.y.add(d.z.mul(0.3))).mul(9) as unknown as Coppia, float(0) as Numero).mul(0.5).add(0.5));
      return strato(150, 0.965).add(strato(90, 0.982).mul(1.5)).add(vec3(0.2, 0.23, 0.32).mul(lattea).mul(0.3));
    })() as unknown as Terna;
  }

  private disegno(): Terna {
    const { u, nubi } = this;
    return Fn(() => {
      const d = normalize(positionWorld.sub(cameraPosition)).toVar();
      const y = d.y.max(0).toVar();
      // --- cielo sereno: la stessa formula di `volta` in aria-cielo.ts
      const giro = float(1).div(y.add(float(0.02739).div(y.mul(y.mul(26).add(18.6)).add(1))));
      const fex = exp(u.betaR.mul(8400).add(u.betaMTot.mul(1250)).mul(giro).negate()).toVar();
      const verso = dot(d, u.versoSole).toVar();
      const c = verso.mul(smoothstep(-0.15, 0, d.y)).mul(0.5).add(0.5);
      const faseR = float(0.05968310365946075).mul(c.mul(c).add(1));
      const inv = float(1).div(sqrt(max(float(1e-4), float(1 + G * G).sub(verso.mul(2 * G))))).toVar();
      const faseM = float(0.07957747154594767 * (1 - G * G)).mul(inv).mul(inv).mul(inv);
      const sparge = u.betaR.mul(faseR).add(u.betaM.mul(faseM)).div(u.betaR.add(u.betaMTot)).toVar();
      const base = u.sole.mul(sparge).mul(vec3(1).sub(fex)).max(0).toVar();
      const orizzonte = u.alto.oneMinus().clamp().pow(5);
      const tinta = base.mul(sqrt(base)).mul(mix(vec3(1), sqrt(u.sole.mul(sparge).mul(fex).max(0)), orizzonte)).mul(0.04).toVar();

      // --- tramonto finito: resta una fascia arancione verso il sole e il blu sopra
      const piano = normalize(vec2(u.versoSole.x, u.versoSole.z).add(1e-5));
      const lato = dot(normalize(d.xz.add(1e-5)), piano).mul(0.5).add(0.5).toVar();
      const fascia = exp(y.mul(-9)).mul(lato.mul(lato).mul(0.85).add(0.15));
      tinta.addAssign(vec3(0.95, 0.36, 0.13).mul(fascia).add(vec3(0.1, 0.17, 0.36).mul(exp(y.mul(-1.6))).mul(lato.mul(0.5).add(0.5))).mul(u.crepuscolo));
      // --- notte
      tinta.addAssign(mix(vec3(0.12, 0.17, 0.27), vec3(0.028, 0.05, 0.115), pow(y, 0.45)).mul(CONFIG.cielo.notte).mul(u.notte));

      const astri = vec3(0).toVar();
      If(u.riflesso.lessThan(0.5), () => {
        // disco del sole, più scuro al bordo
        const raggio = 0.0105;
        const dentro = float(1).sub(verso.oneMinus().mul(2 / (raggio * raggio))).clamp().toVar();
        astri.addAssign(u.sole.mul(fex).min(80).mul(0.12 * 760).mul(vec3(0.561, 0.479, 0.3568).add(vec3(0.6585, 0.7815, 0.9648).mul(sqrt(dentro)))).mul(smoothstep(0, 0.1, dentro)).mul(smoothstep(-0.004, 0.004, d.y)).mul(u.disco));
        If(u.notte.greaterThan(0.02), () => {
          astri.addAssign(this.stelle(d as unknown as Terna).mul(u.notte.mul(u.notte)).mul(smoothstep(0, 0.22, d.y)).mul(3.2));
          // luna quasi piena, con i suoi mari
          const r = 0.0085;
          const l = dot(d, u.versoLuna).toVar();
          const disco = float(1).sub(l.oneMinus().mul(2 / (r * r))).toVar();
          const lx = normalize(vec3(u.versoLuna.z, 0, u.versoLuna.x.negate()));
          const su = lx.cross(u.versoLuna);
          const m = vec2(dot(d, lx), dot(d, su)).div(r);
          const mari = smoothstep(-0.25, 0.35, this.nubi.leggi(m.mul(1.3).add(vec2(5.2, 3.1)) as unknown as Coppia, float(0) as Numero));
          const bordo = smoothstep(0, 0.14, disco);
          const fase = smoothstep(-0.55, 0.2, m.x.mul(0.8).add(m.y.mul(0.3)).add(sqrt(disco.clamp()).mul(0.75)));
          astri.addAssign(vec3(1, 0.96, 0.88).mul(bordo).mul(fase).mul(mix(float(1), float(0.55), mari)).mul(CONFIG.cielo.luna.disco).mul(u.notte));
          astri.addAssign(vec3(0.5, 0.62, 0.85).mul(exp(l.oneMinus().mul(-900)).mul(0.5).add(exp(l.oneMinus().mul(-60)).mul(0.09))).mul(u.notte).mul(CONFIG.cielo.notte));
        });
      });

      // --- nuvole
      const luceNube = vec3(0).toVar();
      const passa = float(1).toVar();
      If(u.riflesso.greaterThan(0.5), () => {
        // nei riflessi conta la media: altrimenti la luce di tutto il mondo cambierebbe con la nuvola del momento
        const copre = nubi.copertura.mul(nubi.copertura.mul(0.5).add(0.5)).mul(smoothstep(0.02, 0.35, d.y)).toVar();
        passa.assign(copre.mul(nubi.densita.mul(0.5).add(0.5)).oneMinus());
        luceNube.assign(u.nubeCielo.add(u.nubeSole.mul(nubi.densita.oneMinus().mul(0.35).add(0.08))).mul(passa.oneMinus()));
      }).ElseIf(d.y.greaterThan(0.012).and(nubi.copertura.greaterThan(0.01)), () => {
nubi.guarda(d as unknown as Terna, cameraPosition as unknown as Terna, dot(d, luce.verso) as unknown as Numero, luce.verso as unknown as Terna, u.nubeSole as unknown as Terna, u.nubeCielo as unknown as Terna, luceNube as never, passa as never);
      });
      // le nuvole lontane si perdono nella foschia, del colore del cielo che hanno dietro
      const sfuma = exp(giro.mul(u.velata).negate());
      const nube = luceNube.add(tinta.mul(passa)).toVar();
      const finita = mix(tinta, nube, sfuma).mul(u.occhio).add(astri.mul(mix(float(1), passa.mul(passa), sfuma))).toVar();

      // --- foschia e nebbia fino in fondo allo sguardo
      const strada = float(1).div(y.add(0.012));
      const spessore = u.nebbia.mul(u.spessa).mul(exp(cameraPosition.y.sub(u.suolo).max(0).div(u.spessa).negate())).add(u.foschia.sub(1.2e-4).max(0).mul(700)).mul(strada);
      return mix(finita, u.velo, exp(spessore.negate()).oneMinus().mul(max(u.grigio, smoothstep(0, 0.002, u.nebbia))));
    })() as unknown as Terna;
  }

  /** Tiene il cielo attorno alla telecamera. */
  segui(camera: THREE.Vector3): void {
    this.volta.position.copy(camera);
  }

  /** Mette sole, luna, luce e foschia all'ora e con il tempo indicati, e rifà i riflessi. */
  imposta(ora: number, meteo: Meteo): void {
    this.luci(ora, meteo);
    this.rifletti();
    this.fatti = this.chiave(ora, meteo.adesso);
    this.attesa = 0;
  }

  /** A ogni fotogramma: le nuvole scorrono e la luce segue l'orologio. I riflessi, più cari, si rifanno solo quando la luce è cambiata. */
  aggiorna(ora: number, meteo: Meteo, vento: THREE.Vector3, dt: number, turni: Turni): void {
    this.nubi.passo(vento, dt);
    this.luci(ora, meteo);
    this.attesa += dt;
    const chiave = this.chiave(ora, meteo.adesso);
    if (chiave === this.fatti || this.attesa < CONFIG.cielo.ogniRiflessi || !turni.raro()) return;
    this.rifletti();
    this.fatti = chiave;
    this.attesa = 0;
  }

  private chiave(ora: number, t: Tempo): string {
    // al tramonto la luce cambia in fretta, di notte e a mezzogiorno no
    const fine = Math.abs(this.altezzaSole) < 0.25 ? 60 : 15;
    return [Math.round(ora * fine), t.copertura * 25, t.densita * 20, t.sole * 20, Math.log2(t.vista) * 6, t.nebbia * 4000, t.polvere * 20].map(Math.round).join();
  }

  private luci(ora: number, meteo: Meteo): void {
    const { u, nubi } = this;
    const c = CONFIG.cielo;
    const t = meteo.adesso;
    const s = new THREE.Vector3(...direzioneSole(ora));
    const l = new THREE.Vector3(...direzioneLuna(ora));
    this.altezzaSole = s.y;
    const apre = (1 + (c.occhioSera - 1) * (1 - THREE.MathUtils.smoothstep(s.y, 0.06, 0.36))) * (1 + (c.occhioMezzogiorno - 1) * THREE.MathUtils.smoothstep(s.y, 0.36, 0.75));
    u.occhio.value = apre;
    const alto = Math.max(0, s.y);
    const notte = buio(s.y);
    u.versoSole.value.copy(s);
    u.versoLuna.value.copy(l);
    u.alto.value = s.y;
    const aria: AriaCielo = ariaCielo(s.y, c.azzurro, c.foschia);
    for (const k of ['betaR', 'betaM', 'betaMTot', 'sole'] as const) u[k].value.fromArray(aria[k]);
    u.notte.value = notte;
    u.crepuscolo.value = c.crepuscolo * THREE.MathUtils.smoothstep(s.y, -0.2, 0.0) * (1 - THREE.MathUtils.smoothstep(s.y, 0.0, 0.12));

    // basso sull'orizzonte: più debole e più caldo. Quando il sole è sparito il testimone passa alla luna
    const forza = c.forzaSole * THREE.MathUtils.smoothstep(alto, 0, 0.35);
    const diSole = s.y > -0.03;
    const tinta = new THREE.Color();
    if (diSole) tinta.setRGB(1, 0.55 + 0.4 * Math.min(1, alto / 0.8), 0.2 + 0.66 * Math.min(1, alto / 0.9));
    else tinta.setRGB(0.62, 0.76, 1);
    const chi = diSole ? s : l;
    const splende = diSole ? forza : c.luna.forza * THREE.MathUtils.smoothstep(l.y, 0.03, 0.3) * THREE.MathUtils.smoothstep(-s.y, 0.03, 0.17);
    this.direzione.copy(chi);
    // raso all'orizzonte le mappe delle ombre diventerebbero lunghissime
    this.direzione.y = Math.max(this.direzione.y, 0.035);
    this.direzione.normalize();
    this.sole.position.copy(this.direzione);
    this.sole.color.copy(tinta);
    this.sole.intensity = splende * t.sole * (diSole ? apre : 1);

    const media = new THREE.Vector3(...mediaCielo(aria, s.y));
    const buia = new THREE.Vector3(0.05, 0.078, 0.15).multiplyScalar(c.notte * notte);
    const sera = new THREE.Vector3(0.2, 0.14, 0.17).multiplyScalar(u.crepuscolo.value);
    const cielo = media.clone().add(buia).add(sera).multiplyScalar(apre);
    nubi.copertura.value = t.copertura;
    nubi.densita.value = t.densita;
    const nubeSole = new THREE.Vector3(tinta.r, tinta.g, tinta.b);
    // in quota il sole arriva ancora quando a terra è già tramontato
    const inQuota = c.forzaSole * THREE.MathUtils.smoothstep(s.y, -0.05, 0.3);
    if (diSole) nubeSole.multiplyScalar(inQuota * c.nubi.sole);
    else nubeSole.multiplyScalar(splende * c.nubi.sole);
    u.nubeSole.value.copy(nubeSole);
    const grigia = (cielo.x + cielo.y + cielo.z) / 3;
    u.nubeCielo.value.set(grigia, grigia, grigia).lerp(cielo, 0.55).multiplyScalar(c.nubi.cielo);

    // --- foschia, nebbia, sabbia sospesa
    const luceAria = new THREE.Vector3(tinta.r, tinta.g, tinta.b).multiplyScalar(this.sole.intensity * (0.016 + 0.02 * alto)).add(cielo.clone().multiplyScalar(1.05));
    const grigio = (luceAria.x + luceAria.y + luceAria.z) / 3;
    luceAria.lerp(new THREE.Vector3(grigio, grigio, grigio), 0.84).multiplyScalar(1 + 0.45 * t.grigio);
    const sabbia = new THREE.Vector3(1.18, 0.84, 0.5).multiplyScalar(grigio * 1.05);
    u.velo.value.copy(luceAria).lerp(sabbia, t.polvere);
    u.grigio.value = Math.max(t.grigio, t.polvere);
    u.foschia.value = 1 / t.vista;
    u.velata.value = 0.03 * Math.sqrt(9500 / t.vista);
    u.nebbia.value = t.nebbia;
    u.spessa.value = t.spessa;

    // di notte l'occhio si abitua: la luce diffusa conta di più, altrimenti non si vedrebbe dove atterrare
    // al crepuscolo il sole se n'è andato e la luna non basta ancora: senza un minimo sarebbe più buio che a mezzanotte
    const medio = (cielo.x + cielo.y + cielo.z) / 3;
    const cupo = c.occhioPioggia * THREE.MathUtils.smoothstep(t.grigio, 0.4, 0.85) * (1 - notte);
    const occhio = (1 + cupo) * Math.min(c.forzaCielo * c.occhioNotte, Math.max(c.forzaCielo * (1 + (c.occhioNotte - 1) * notte), (c.luceMinima * (1 - THREE.MathUtils.smoothstep(s.y, 0.05, 0.22))) / Math.max(1e-4, medio)));
    this.scena.environmentIntensity = occhio;

    luce.verso.value.copy(this.direzione);
    luce.diretta.value.copy(tinta).multiplyScalar(this.sole.intensity);
    // sotto le nuvole la luce diffusa è grigia, nella tempesta di sabbia è ocra
    const intorno = cielo.clone().lerp(u.velo.value, u.grigio.value * 0.92);
    luce.cielo.value.setRGB(...(intorno.toArray() as Colore)).multiplyScalar(occhio);
    luce.notte.value = notte;
    luce.bagnato.value = meteo.bagnato;
    luce.pioggia.value = t.pioggia;
  }

  /** Quota da cui si misura la nebbia bassa: il terreno attorno alla telecamera. */
  suolo(quota: number): void {
    this.u.suolo.value = quota;
  }

  /** Dopo un'interruzione della scheda video: i riflessi stavano solo lì, vanno rifatti. */
  rinasci(renderer: THREE.WebGPURenderer): void {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.fatti = '';
    this.rifletti();
  }

  private rifletti(): void {
    const { u } = this;
    // i riflessi si ricavano dal cielo stesso, senza il disco del sole (altrimenti farebbe macchie)
    const dove = this.volta.position.clone();
    this.gruppo.remove(this.volta);
    this.volta.position.set(0, 0, 0);
    this.soloCielo.add(this.volta);
    u.riflesso.value = 1;
    this.riflessi = this.pmrem.fromScene(this.soloCielo, 0.02, 1, CONFIG.disegno.lontano, this.riflessi ? { renderTarget: this.riflessi } : {});
    u.riflesso.value = 0;
    this.volta.position.copy(dove);
    this.gruppo.add(this.volta);
    this.scena.environment = this.riflessi.texture;
    // la foschia legge i riflessi, che cambiano da soli: rifarla obbligherebbe la scheda video a preparare di nuovo tutti i programmi
    this.scena.fogNode ??= this.foschia(this.riflessi.texture);
  }

  /** Foschia del colore del cielo in quella direzione, così l'orizzonte non ha un bordo netto; più la nebbia, fitta in basso. */
  private foschia(riflessi: THREE.Texture): THREE.Node {
    const { u } = this;
    const v = positionWorld.sub(cameraPosition);
    const versoOrizzonte = normalize(vec3(v.x, max(v.y, v.length().mul(0.015)), v.z));
    const quanta = Fn(() => {
      const lontano = v.length().toVar();
      const [da, a] = [cameraPosition.y, positionWorld.y].map((y) => y.sub(u.suolo).max(-30).div(u.spessa).toVar()) as unknown as [Numero, Numero];
      const salto = a.sub(da).toVar();
      // media della nebbia lungo lo sguardo, che scende o sale
      const media = salto.abs().lessThan(0.02).select(exp(da.add(a).mul(-0.5)), exp(da.negate()).sub(exp(a.negate())).div(salto));
      // le isole lontane non spariscono mai del tutto, se non nella nebbia
      return exp(lontano.mul(u.foschia.add(u.nebbia.mul(media))).negate()).oneMinus().mul(u.grigio.mul(0.12).add(0.88).max(smoothstep(0, 0.004, u.nebbia)));
    })();
    return fog(mix(pmremTexture(riflessi, versoOrizzonte, float(0.32)), u.velo, u.grigio.mul(0.8).max(smoothstep(0, 0.004, u.nebbia))), quanta);
  }

  /** Quanta luce del sole lasciano passare le nuvole su un punto. */
  ombraNubi(p: Terna): Numero {
    return this.nubi.ombra(p, luce.verso as unknown as Terna);
  }
}
