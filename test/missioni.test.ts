import { describe, expect, it } from 'vitest';
import { leggiArchivio } from '../src/missioni/archivio';
import { LEZIONI, MISSIONI, TUTTE, trovaMissione } from '../src/missioni/dati';
import { Partita, type EventoMissione, type Lettura, type StatoOggetto } from '../src/missioni/motore';
import type { Missione } from '../src/missioni/tipi';
import { vota } from '../src/missioni/voto';
import { OGGETTI } from '../src/loads/posti';
import { LUOGHI } from '../src/world/luoghi';

const DT = 1 / 10;

/** Un volo finto: si sposta dove gli si dice, senza fisica. */
function finto(m: Missione) {
  const cose = new Map<string, StatoOggetto>([...(m.oggetti ?? []), ...(m.trasporta ? [{ id: 'seahawk', ...m.trasporta }] : [])].map((o) => [o.id, { x: o.x, z: o.z, altezza: 0, fermo: true, salute: 1, affondato: false, detto: o.id === 'cassa' ? 'la cassa' : 'il carico' }]));
  const l: Lettura = {
    x: m.parte.x, z: m.parte.z, altezza: m.parte.altezza ?? 0, suolo: 0, prua: (m.parte.prua * Math.PI) / 180, posato: !m.parte.altezza, motore: 'acceso', hovering: false, distrutto: false, senzaCarburante: false,
    appeso: null, calato: false, vicino: false, inclinazione: 0, oggetto: (id) => cose.get(id) ?? null, verricello: { vuole: false, pronto: false, persona: false, sale: false }, aBordo: 0, prossima: m.naufraghi?.[0] ?? null,
  };
  const p = new Partita(m);
  const eventi: EventoMissione[] = [];
  const passa = (s: number) => {
    for (let i = 0; i < s / DT; i++) eventi.push(...p.passo(DT, l));
  };
  /** Fa ciò che il passo chiede. */
  const fai = () => {
    const q = p.passoAttuale;
    const vai = (d: { x: number; z: number }, altezza: number) => Object.assign(l, { x: d.x, z: d.z, altezza, posato: altezza === 0 });
    if (q.fa === 'sali') vai(l, q.altezza!);
    else if (q.fa === 'hovering') l.hovering = true;
    else if (q.fa === 'raggiungi') vai(q.dove!, 20);
    else if (q.fa === 'cerca') vai(cose.get(q.cosa!)!, 30);
    else if (q.fa === 'fermo') vai(q.dove ?? l, 10);
    else if (q.fa === 'gira') l.prua = Math.atan2(q.dove!.x - l.x, l.z - q.dove!.z);
    else if (q.fa === 'atterra') vai(q.dove ?? l, 0);
    else if (q.fa === 'aggancia') l.appeso = q.cosa!;
    else if (q.fa === 'consegna') {
      Object.assign(cose.get(q.cosa!)!, { x: q.dove!.x, z: q.dove!.z });
      l.appeso = null;
    } else l.aBordo++;
    passa((q.secondi ?? 1) + 1);
  };
  return { l, p, cose, eventi, passa, fai };
}

describe('dati delle missioni', () => {
  it('nomi unici e intro di due righe', () => {
    expect(new Set(TUTTE.map((m) => m.id)).size).toBe(TUTTE.length);
    for (const m of TUTTE) expect(m.intro.every((r) => r.length > 10 && r.length < 120), m.id).toBe(true);
    expect(LEZIONI.length).toBe(5);
    expect(LEZIONI.every((m) => m.lezione)).toBe(true);
    expect(MISSIONI.some((m) => m.lezione)).toBe(false);
  });
  it('ogni passo ha ciò che gli serve', () => {
    const mezzo = LUOGHI.lato / 2;
    for (const m of TUTTE) {
      const id = `${m.id}`;
      for (const o of m.oggetti ?? []) expect(OGGETTI.some((k) => k.id === o.id), `${id}: ${o.id}`).toBe(true);
      for (const p of m.passi) {
        if (['raggiungi', 'consegna', 'gira'].includes(p.fa)) expect(p.dove, `${id}: ${p.frase}`).toBeDefined();
        if (['aggancia', 'consegna', 'cerca'].includes(p.fa)) expect(m.oggetti?.some((o) => o.id === p.cosa) || (p.cosa === 'seahawk' && !!m.trasporta), `${id}: ${p.frase}`).toBe(true);
        if (p.fa === 'recupera') expect(m.naufraghi?.length, id).toBeGreaterThan(0);
        if (p.dove) expect(Math.max(Math.abs(p.dove.x), Math.abs(p.dove.z)), id).toBeLessThan(mezzo - 600);
        expect(p.frase.length, `${id}: ${p.frase}`).toBeLessThan(46);
      }
      expect(m.tempi[0]).toBeLessThan(m.tempi[1]);
    }
  });
});

describe('motore delle missioni', () => {
  it.each(TUTTE.map((m) => [m.id, m] as const))('%s si completa facendo ciò che chiede', (_, m) => {
    const v = finto(m);
    for (let i = 0; i < m.passi.length + (m.naufraghi?.length ?? 0) && !v.p.finita; i++) v.fai();
    expect(v.p.finita).toBe(true);
    expect(v.eventi.filter((e) => e.tipo === 'passo').length).toBe(m.passi.length);
    expect(v.eventi.at(-1)).toEqual({ tipo: 'finita' });
    // un punto di controllo dopo ogni passo e dopo ogni persona, tranne l'ultimo
    expect(v.eventi.filter((e) => e.tipo === 'punto').length).toBe(m.passi.length - 1 + Math.max(0, (m.naufraghi?.length ?? 0) - 1));
    expect(vota(m, v.p.misure).stelle).toBe(3);
  });

  it('un passo non riesce da solo: serve arrivarci davvero', () => {
    const v = finto(trovaMissione('primo-volo')!);
    v.passa(5);
    expect(v.p.indice).toBe(0);
    v.l.altezza = 14;
    v.passa(1);
    expect(v.p.indice).toBe(0);
    v.l.altezza = 15.2;
    v.passa(0.3);
    expect(v.p.indice).toBe(1);
    expect(v.p.obiettivo(v.l).dove).toEqual(v.p.missione.passi[1]!.dove);
  });

  it('se il carico cade lo fa riprendere, e la consegna fuori dal cerchio non vale', () => {
    const v = finto(trovaMissione('posta-faro')!);
    v.fai();
    expect(v.p.indice).toBe(1);
    const cassa = v.cose.get('cassa')!;
    // cade in mare a metà strada: l'obiettivo diventa la cassa
    v.l.appeso = null;
    Object.assign(cassa, { x: -1500, z: 200 });
    expect(v.p.obiettivo(v.l)).toMatchObject({ dove: { x: -1500, z: 200 }, frase: 'Il carico è caduto: riprendilo' });
    Object.assign(v.l, { x: LUOGHI.faro.x, z: LUOGHI.faro.z });
    v.passa(2);
    expect(v.p.indice).toBe(1);
    v.l.appeso = 'cassa';
    v.passa(1);
    expect(v.p.indice).toBe(2);
    // appoggiata a 14 metri dal centro: fuori
    v.l.appeso = null;
    Object.assign(cassa, { x: LUOGHI.faro.x + 14, z: LUOGHI.faro.z });
    v.passa(2);
    expect(v.p.finita).toBe(false);
    expect(v.p.obiettivo(v.l).frase).toBe('È fuori dal cerchio: riprendilo');
    Object.assign(cassa, { x: LUOGHI.faro.x + 7 });
    v.passa(2);
    expect(v.p.finita).toBe(true);
    const voto = vota(v.p.missione, v.p.misure);
    expect(voto.voci[1]).toMatchObject({ stelle: 1, perche: 'a 7,0 m dal centro del cerchio' });
  });

  it('carico rotto, affondato o serbatoio vuoto: si riparte dal punto di controllo', () => {
    for (const [guasto, perche] of [['rotto', 'Il carico si è rotto'], ['affondato', 'Il carico è affondato'], ['carburante', 'Carburante finito']] as const) {
      const v = finto(trovaMissione('posta-faro')!);
      v.fai();
      const cassa = v.cose.get('cassa')!;
      if (guasto === 'rotto') cassa.salute = 0;
      else if (guasto === 'affondato') cassa.affondato = true;
      else Object.assign(v.l, { senzaCarburante: true, posato: true });
      v.passa(1);
      expect(v.eventi.at(-1)).toEqual({ tipo: 'perso', perche });
      // finché non si riparte non succede altro
      v.passa(5);
      expect(v.eventi.filter((e) => e.tipo === 'perso').length).toBe(1);
      Object.assign(cassa, { salute: 1, affondato: false });
      Object.assign(v.l, { senzaCarburante: false, posato: false });
      v.p.riprendi();
      v.fai();
      v.fai();
      expect(v.p.finita).toBe(true);
      expect(vota(v.p.missione, v.p.misure).voci[2].stelle).toBe(1);
    }
  });

  it('più carichi di fila: ognuno al suo posto, e quello sbagliato va posato', () => {
    const v = finto(trovaMissione('porto')!);
    v.l.appeso = 'container';
    v.passa(2);
    expect(v.p.indice).toBe(0);
    expect(v.p.obiettivo(v.l)).toMatchObject({ frase: 'Hai agganciato un’altra cosa' });
    expect(v.p.obiettivo(v.l).aiuto).toContain('posalo');
    v.l.appeso = null;
    v.fai();
    // posato il primo non si pretende più di averlo appeso
    v.fai();
    expect(v.p.indice).toBe(2);
    expect(v.p.obiettivo(v.l).frase).toBe('L’altro è in fondo al molo');
  });

  it('nella tempesta si cerca a orecchio, senza freccia, e la voce dice il vero', () => {
    const v = finto(trovaMissione('sabbia')!);
    v.fai();
    const o = v.cose.get('fuoristrada-deserto')!;
    const senti = (dx: number, dz: number, prua: number) => {
      Object.assign(v.l, { x: o.x + dx, z: o.z + dz, prua: (prua * Math.PI) / 180, altezza: 40 });
      const k = v.p.obiettivo(v.l);
      expect(k.dove).toBeNull();
      return k.aiuto;
    };
    expect(senti(0, 420, 0)).toBe('“Siamo davanti a te, a circa 400 metri”');
    expect(senti(-300, 0, 0)).toBe('“Siamo alla tua destra, a circa 300 metri”');
    expect(senti(0, -200, 10)).toBe('“Siamo dietro di te, a destra, a circa 200 metri”');
    expect(senti(0, 80, 40)).toBe('“Siamo davanti, un po’ a sinistra, vicinissimi: guarda in basso”');
    v.passa(1);
    expect(v.p.indice).toBe(1);
    // sopra, ma troppo in alto per vederlo
    Object.assign(v.l, { x: o.x, z: o.z + 20, altezza: 90 });
    v.passa(1);
    expect(v.p.indice).toBe(1);
    expect(v.p.obiettivo(v.l).aiuto).toContain('Scendi');
    v.l.altezza = 40;
    v.passa(0.2);
    expect(v.p.indice).toBe(2);
  });

  it('conta le persone, e un incidente non fa perdere quelle già salvate', () => {
    const v = finto(trovaMissione('uomo-in-mare')!);
    v.fai();
    v.fai();
    expect(v.p.obiettivo(v.l).conto).toBe('1 di 3');
    v.p.incidente();
    v.l.distrutto = true;
    v.passa(4);
    v.l.distrutto = false;
    v.p.riprendi(1);
    v.passa(1);
    expect(v.p.obiettivo(v.l).conto).toBe('1 di 3');
    v.fai();
    v.fai();
    expect(v.p.indice).toBe(2);
    expect(v.p.misure.errori.length).toBe(3);
  });

  it('suggerisce la cosa giusta al momento giusto', () => {
    const v = finto(trovaMissione('gancio')!);
    const aiuto = () => v.p.obiettivo(v.l).aiuto;
    v.l.motore = 'spento';
    v.l.posato = true;
    expect(aiuto()).toContain('Accendi i motori');
    Object.assign(v.l, { motore: 'acceso', posato: false });
    expect(aiuto()).toContain('Vai sopra la cassa');
    Object.assign(v.l, v.cose.get('cassa'), { altezza: 12 });
    expect(aiuto()).toContain('Cala gancio');
    v.l.calato = true;
    expect(aiuto()).toContain('Scendi piano');
    v.l.vicino = true;
    expect(aiuto()).toContain('Tocca Aggancia');
  });
});

describe('voto', () => {
  const m = trovaMissione('primo-volo')!;
  const base = { tempo: 100, errori: [{ cosa: 'atterraggio' as const, scarto: 1, grave: 0.1 }], colpo: 0.8, danni: 0, incidenti: 0 };
  it('tre voci, ognuna con il suo perché', () => {
    expect(vota(m, base)).toMatchObject({ stelle: 3, voci: [{ stelle: 3 }, { stelle: 3 }, { stelle: 3 }] });
    const lento = vota(m, { ...base, tempo: m.tempi[1] + 30 });
    expect(lento.voci[0].stelle).toBe(1);
    expect(lento.voci[0].perche).toContain('due stelle');
    expect(lento.consiglio).toContain('velocità');
    const duro = vota(m, { ...base, colpo: 2.4 });
    expect(duro.voci[2]).toMatchObject({ stelle: 2, perche: 'hai toccato terra a 2,4 m/s: sotto 1,5 è morbido' });
    expect(vota(m, { ...base, tempo: 9999, colpo: 5, incidenti: 2 }).stelle).toBe(1);
  });

  it('una cosa sola andata male lascia due stelle, due ne lasciano una', () => {
    const [tre, due] = m.tempi;
    const medio = [{ cosa: 'atterraggio' as const, scarto: 5, grave: 0.6 }];
    const male = [{ cosa: 'atterraggio' as const, scarto: 9, grave: 0.95 }];
    // il primo tentativo di una persona vera: piano, preciso, ma con un incidente
    expect(vota(m, { ...base, tempo: (tre + due) / 2, incidenti: 1 })).toMatchObject({ stelle: 2, voci: [{ stelle: 2 }, { stelle: 3 }, { stelle: 1 }] });
    expect(vota(m, { ...base, tempo: (tre + due) / 2, errori: medio, incidenti: 1 }).stelle).toBe(2);
    expect(vota(m, { ...base, tempo: due + 60, errori: medio }).stelle).toBe(2);
    expect(vota(m, { ...base, tempo: due + 60, errori: male }).stelle).toBe(1);
    // per tre stelle basta che una voce sola sia da due
    expect(vota(m, { ...base, errori: medio }).stelle).toBe(3);
    expect(vota(m, { ...base, tempo: (tre + due) / 2, errori: medio }).stelle).toBe(2);
  });

  it('in ogni missione le due stelle lasciano almeno metà tempo in più delle tre', () => {
    for (const { id, tempi: [tre, due] } of MISSIONI) expect(due / tre, id).toBeGreaterThan(1.5);
  });
});

describe('archivio', () => {
  it('tiene solo ciò che ha senso', () => {
    expect(leggiArchivio(null)).toEqual({});
    expect(leggiArchivio('{rotto')).toEqual({});
    expect(leggiArchivio('{"primo-volo":{"stelle":3,"tempo":200},"inventata":{"stelle":3,"tempo":1},"posta-faro":{"stelle":9,"tempo":1},"decollo":null}')).toEqual({ 'primo-volo': { stelle: 3, tempo: 200 } });
  });
});
