// Toglie dai modelli le immagini che si vedono solo da vicino (cabina, abitacolo, piloti) e le mette in public/modelli/dettagli/:
// il gioco le scarica durante il menu. Nel modello resta la stessa immagine in piccolo, per i secondi in cui quella grande non c'è ancora.
// Uso: node tools/dettagli.mjs   (lo fa già `npm run modelli`; rifarlo non cambia nulla)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const DETTAGLI = [
  'seahawk-cabina-colore', 'seahawk-cabina-dettaglio', 'seahawk-abitacolo-colore', 'seahawk-abitacolo-dettaglio',
  'ch47-fodera', 'ch47-fodera-dettaglio', 'ch47-plancia', 'ch47-plancia-dettaglio',
  'pilota-colore', 'pilota-normali', 'pilota-orm',
];
/** Livelli più grandi che si tolgono: due = un sedicesimo del peso. */
const TOLTI = 2;
const DOVE = 'public/modelli/dettagli';
const allinea = (n) => (n + 3) & ~3;

/** La stessa immagine KTX2 senza i primi livelli. I livelli sono compressi uno per uno: non si perde nulla di ciò che resta. */
export function rimpicciolisci(k, tolti = TOLTI) {
  const livelli = k.readUInt32LE(40);
  const lz = k.readUInt32LE(44) === 1;
  const [dfd, dfdL, kvd, kvdL] = [48, 52, 56, 60].map((o) => k.readUInt32LE(o));
  const [sgd, sgdL] = [64, 72].map((o) => Number(k.readBigUInt64LE(o)));
  const resta = livelli - tolti;
  const testa = Buffer.from(k.subarray(0, 80 + 24 * resta));
  testa.writeUInt32LE(k.readUInt32LE(20) >> tolti, 20);
  testa.writeUInt32LE(k.readUInt32LE(24) >> tolti, 24);
  testa.writeUInt32LE(resta, 40);
  const pezzi = [testa];
  let dove = testa.length;
  const metti = (b, passo) => {
    const vuoto = (passo - (dove % passo)) % passo;
    pezzi.push(Buffer.alloc(vuoto), b);
    dove += vuoto + b.length;
    return dove - b.length;
  };
  testa.writeUInt32LE(metti(k.subarray(dfd, dfd + dfdL), 4), 48);
  if (kvdL) testa.writeUInt32LE(metti(k.subarray(kvd, kvd + kvdL), 4), 56);
  if (sgdL) {
    // ETC1S: dopo venti byte di misure c'è una scheda di venti byte per ogni livello, dal più grande
    const s = k.subarray(sgd, sgd + sgdL);
    const nuovo = lz ? Buffer.concat([s.subarray(0, 20), s.subarray(20 + 20 * tolti)]) : s;
    testa.writeBigUInt64LE(BigInt(metti(nuovo, 8)), 64);
    testa.writeBigUInt64LE(BigInt(nuovo.length), 72);
  }
  // nel file i livelli stanno dal più piccolo al più grande
  for (let i = resta - 1; i >= 0; i--) {
    const [o, l, u] = [0, 8, 16].map((x) => k.readBigUInt64LE(80 + 24 * (i + tolti) + x));
    const qui = metti(k.subarray(Number(o), Number(o + l)), 1);
    [BigInt(qui), l, u].forEach((v, x) => testa.writeBigUInt64LE(v, 80 + 24 * i + 8 * x));
  }
  return Buffer.concat(pezzi);
}

/** Divide un modello: riscrive il file con le immagini piccole e salva a parte quelle grandi. Restituisce i byte risparmiati. */
export function dividi(file) {
  const d = readFileSync(file);
  const lungo = d.readUInt32LE(12);
  const j = JSON.parse(d.subarray(20, 20 + lungo).toString('utf8'));
  const bin = d.subarray(28 + lungo);
  mkdirSync(DOVE, { recursive: true });
  const nuove = new Map();
  for (const im of j.images) {
    if (!DETTAGLI.includes(im.name)) continue;
    const v = j.bufferViews[im.bufferView];
    const k = bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    // già divisa: la grande è nella sua cartella
    if (k.readUInt32LE(20) < 1024) continue;
    // i piloti sono gli stessi nei due elicotteri: si scaricano una volta sola
    const uscita = `${DOVE}/${im.name}.ktx2`;
    if (im.name.startsWith('pilota') && existsSync(uscita) && !readFileSync(uscita).equals(k)) console.log(`attenzione: ${im.name} non è più uguale nei due modelli, vale l'ultima`);
    writeFileSync(uscita, k);
    nuove.set(im.bufferView, rimpicciolisci(k));
  }
  if (!nuove.size) return 0;
  const pezzi = [];
  let dove = 0;
  for (const i of j.bufferViews.map((_, i) => i).filter((i) => !j.bufferViews[i].buffer).sort((a, b) => (j.bufferViews[a].byteOffset ?? 0) - (j.bufferViews[b].byteOffset ?? 0))) sposta(j.bufferViews[i], nuove.get(i));
  function sposta(v, nuovo) {
    // i dati compressi con Meshopt stanno nell'estensione, non nella vista
    const m = v.extensions?.EXT_meshopt_compression;
    if (m) return;
    const b = nuovo ?? bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength);
    [v.byteOffset, v.byteLength] = [dove, b.length];
    pezzi.push(b, Buffer.alloc(allinea(b.length) - b.length));
    dove += allinea(b.length);
  }
  for (const v of j.bufferViews) {
    const m = v.extensions?.EXT_meshopt_compression;
    if (!m) continue;
    const b = bin.subarray(m.byteOffset ?? 0, (m.byteOffset ?? 0) + m.byteLength);
    m.byteOffset = dove;
    pezzi.push(b, Buffer.alloc(allinea(b.length) - b.length));
    dove += allinea(b.length);
  }
  j.buffers[0].byteLength = dove;
  const testo = Buffer.from(JSON.stringify(j));
  const json = Buffer.concat([testo, Buffer.alloc(allinea(testo.length) - testo.length, 0x20)]);
  const testa = Buffer.alloc(20);
  testa.write('glTF');
  testa.writeUInt32LE(2, 4);
  testa.writeUInt32LE(28 + json.length + dove, 8);
  testa.writeUInt32LE(json.length, 12);
  testa.write('JSON', 16);
  const testaBin = Buffer.alloc(8);
  testaBin.writeUInt32LE(dove, 0);
  testaBin.write('BIN\0', 4);
  const tutto = Buffer.concat([testa, json, testaBin, ...pezzi]);
  writeFileSync(file, tutto);
  return d.length - tutto.length;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const m of ['seahawk', 'ch47']) console.log(m, `${(dividi(`public/modelli/${m}.glb`) / 1e6).toFixed(2)} MB in meno`);
}
