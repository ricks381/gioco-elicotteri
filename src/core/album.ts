/** Foto scattate col controller: restano nel gioco, su questo iPad, finché non si condividono o si eliminano con un tocco. */
export interface Foto {
  id: number;
  data: number;
  immagine: Blob;
}

const NOME = 'elicotteri';
const MAGAZZINO = 'foto';

const attendi = <T>(r: IDBRequest<T>): Promise<T> =>
  new Promise((bene, male) => {
    r.onsuccess = () => bene(r.result);
    r.onerror = () => male(r.error ?? new Error('memoria non disponibile'));
  });

async function apri(): Promise<IDBDatabase> {
  const r = indexedDB.open(NOME, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(MAGAZZINO, { keyPath: 'id', autoIncrement: true });
  return attendi(r);
}

async function usa<T>(modo: IDBTransactionMode, cosa: (m: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await apri();
  try {
    const t = db.transaction(MAGAZZINO, modo);
    const finita = new Promise<void>((bene, male) => {
      t.oncomplete = () => bene();
      t.onerror = t.onabort = () => male(t.error ?? new Error('memoria piena'));
    });
    const esito = await attendi(cosa(t.objectStore(MAGAZZINO)));
    // la foto è al sicuro solo quando la transazione è chiusa
    await finita;
    return esito;
  } finally {
    db.close();
  }
}

export const salvaFoto = (immagine: Blob): Promise<IDBValidKey> => usa('readwrite', (m) => m.add({ data: Date.now(), immagine }));
/** Dalla più recente. */
export const leggiFoto = async (): Promise<Foto[]> => ((await usa('readonly', (m) => m.getAll())) as Foto[]).reverse();
export const eliminaFoto = (id: number): Promise<undefined> => usa('readwrite', (m) => m.delete(id));
export const quanteFoto = (): Promise<number> => usa('readonly', (m) => m.count());
