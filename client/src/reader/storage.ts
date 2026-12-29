// Файлы книг и места в них, только в этом телефоне. Ключ начинается с номера аккаунта:
// в одном Telegram их бывает несколько, а хранилище общее. Система может всё это стереть.

export interface Place {
  cfi: string;
  fraction: number;
  hash: string; // в каком файле это место
  at: number;
}
export interface StoredFile {
  blob: Blob;
  hash: string;
}

const STORES = ['files', 'places'] as const;
type Store = (typeof STORES)[number];
const WAIT = 5_000; // на iPhone хранилище иногда не отвечает вовсе

let db: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  return (db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('kk.reader', 1);
    r.onupgradeneeded = () => {
      for (const s of STORES) r.result.createObjectStore(s);
    };
    r.onsuccess = () => {
      // система закрыла базу, пока приложение было свёрнуто: в следующий раз откроем заново
      r.result.onclose = () => (db = null);
      r.result.onversionchange = () => (r.result.close(), (db = null));
      resolve(r.result);
    };
    r.onerror = () => reject(r.error);
    setTimeout(() => reject(new Error('storage timeout')), WAIT);
  }).catch((e) => {
    db = null;
    throw e;
  }));
}

async function run<T>(store: Store, mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>, again = true): Promise<T> {
  const d = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = d.transaction(store, mode);
      const r = act(tx.objectStore(store));
      tx.oncomplete = () => resolve(r.result);
      tx.onerror = tx.onabort = () => reject(tx.error ?? r.error);
      // после сворачивания хранилище иногда молчит. Большой файл пишется дольше
      setTimeout(() => reject(new Error('storage timeout')), store === 'files' && mode === 'readwrite' ? 60_000 : WAIT);
    });
  } catch (e) {
    // iPhone рвёт соединение после сворачивания и не сообщает об этом
    db = null;
    if (again && (e as Error | null)?.name !== 'QuotaExceededError') return run(store, mode, act, false);
    throw e;
  }
}

const key = (uid: string, workId: string) => `${uid}/${workId}`;

export const hasFile = async (uid: string, id: string) => (await run('files', 'readonly', (s) => s.count(key(uid, id)))) > 0;
export const getFile = (uid: string, id: string) => run<StoredFile | undefined>('files', 'readonly', (s) => s.get(key(uid, id)));
export const putFile = (uid: string, id: string, f: StoredFile) => run('files', 'readwrite', (s) => s.put(f, key(uid, id)));
export const dropFile = (uid: string, id: string) => run('files', 'readwrite', (s) => s.delete(key(uid, id)));
export const getPlace = (uid: string, id: string) => run<Place | undefined>('places', 'readonly', (s) => s.get(key(uid, id)));
export const putPlace = (uid: string, id: string, p: Place) => run('places', 'readwrite', (s) => s.put(p, key(uid, id)));

// Отпечаток с номером человека внутри: по нему не узнать, что двое читают один файл
export async function fingerprint(uid: string, file: Blob): Promise<string> {
  const sum = await crypto.subtle.digest('SHA-256', await new Blob([uid, '\n', file]).arrayBuffer());
  return [...new Uint8Array(sum)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
