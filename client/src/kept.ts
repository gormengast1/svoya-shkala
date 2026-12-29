// Прошлые ответы сервера в этом телефоне: приложение открывается сразу, а свежее подтягивается следом.
// Ключ начинается с аккаунта (в одном Telegram их бывает несколько), языка и версии приложения:
// после выкладки устройство ответов могло измениться, и старый экран бы уронил.

declare const __VERSION__: string;
const WAIT = 400; // на iPhone хранилище иногда не отвечает вовсе: тогда открываемся как раньше, с сервера
const STORE = 'kept';
// остальное (чужие профили, лента, поиск, квиз) незачем хранить: без свежего оно вводит в заблуждение
const SAVED = /^(user|me|home|series|recent|want|books|afisha|hot|lists|profile|social|countries|quotes|diary\.\d+|days\.\d+|year\.\d+)$/;

let scope: string | null = null;
let db: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  return (db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open('kk.kept', 1);
    r.onupgradeneeded = () => void r.result.createObjectStore(STORE);
    r.onsuccess = () => {
      r.result.onclose = () => (db = null);
      r.result.onversionchange = () => (r.result.close(), (db = null));
      resolve(r.result);
    };
    r.onerror = () => reject(r.error);
  }).catch((e: unknown) => {
    db = null;
    throw e;
  }));
}

const under = (prefix: string) => IDBKeyRange.bound(prefix, `${prefix}\uffff`);

async function load(prefix: string, account: string): Promise<Map<string, unknown>> {
  const s = (await open()).transaction(STORE, 'readwrite').objectStore(STORE);
  return new Promise((resolve, reject) => {
    const out = new Map<string, unknown>();
    const r = s.openCursor(under(account));
    r.onerror = () => reject(r.error);
    r.onsuccess = () => {
      const c = r.result;
      if (!c) return resolve(out);
      const key = String(c.key);
      if (key.startsWith(prefix)) out.set(key.slice(prefix.length), c.value);
      else if (!key.includes(`/${__VERSION__}/`)) c.delete(); // от прошлой версии приложения
      c.continue();
    };
  });
}

// Что сохранилось с прошлого раза. Любой сбой хранилища значит «ничего»
export async function openKept(uid: string, lang: string): Promise<Map<string, unknown>> {
  const account = `${uid}/`;
  scope = `${account}${__VERSION__}/${lang}/`;
  const late = new Promise<Map<string, unknown>>((r) => setTimeout(() => r(new Map()), WAIT));
  return Promise.race([load(scope, account).catch(() => new Map<string, unknown>()), late]);
}

export function keep(key: string, data: unknown) {
  if (!scope || !SAVED.test(key)) return;
  const full = scope + key;
  // места нет или хранилище закрыто: в следующий раз просто откроемся с сервера
  void open().then((d) => void d.transaction(STORE, 'readwrite').objectStore(STORE).put(data, full)).catch(() => {
    db = null; // iPhone рвёт соединение после сворачивания: в следующий раз откроем заново
  });
}

// Аккаунт удалён или закрыт: в телефоне от него ничего не остаётся
export async function forgetKept(uid: string): Promise<void> {
  scope = null;
  try {
    const tx = (await open()).transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(under(`${uid}/`));
    await new Promise((r) => (tx.oncomplete = tx.onerror = tx.onabort = r));
  } catch {
    // хранилища нет, значит, и стирать нечего
  }
}
