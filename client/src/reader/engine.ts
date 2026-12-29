import { View, type FoliateBook } from './foliate/view.js';
import { EPUB } from './foliate/epub.js';
import { makeFB2 } from './foliate/fb2.js';
import { BlobReader, BlobWriter, configure, TextWriter, ZipReader, type Entry } from './foliate/vendor/zip.js';
import { unzlibSync } from './foliate/vendor/fflate.js';
import { harden } from './harden.ts';
import { BookError, type Format } from './types.ts';

// Движок целиком в этом файле и папке foliate: он грузится, только когда открывают книгу.

const MB = 1024 * 1024;
const MAX: Record<Format, number> = { epub: 50 * MB, fb2: 20 * MB };
const MAX_ENTRY = 100 * MB; // одна запись архива после распаковки

// iPhone до iOS 16.4 и старый Android сами deflate не распакуют. fflate в копии движка умеет только
// zlib, поэтому добавляем к данным его заголовок; контрольную сумму он не сверяет.
class InflateFallback extends TransformStream<Uint8Array, Uint8Array> {
  constructor(format: string) {
    if (format !== 'deflate-raw') throw new Error(format);
    const parts: Uint8Array[] = [];
    super({
      transform: (chunk) => void parts.push(chunk.slice()),
      flush(ctl) {
        const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 6));
        all.set([0x78, 0x9c]);
        let at = 2;
        for (const p of parts) (all.set(p, at), (at += p.length));
        ctl.enqueue(unzlibSync(all));
      },
    });
  }
}

async function openZip(file: Blob) {
  configure({ useWebWorkers: false, DecompressionStreamZlib: InflateFallback });
  const entries = await new ZipReader(new BlobReader(file)).getEntries();
  const map = new Map(entries.filter((e) => !e.directory).map((e) => [e.filename, e]));
  const read = <T>(name: string, writer: { __out?: T }): Promise<T> | null => {
    const e = map.get(name);
    if (!e) return null;
    if (e.encrypted) throw new BookError('protected');
    if (e.uncompressedSize > MAX_ENTRY) throw new BookError('large');
    return e.getData(writer);
  };
  return {
    map,
    loadText: (name: string) => read(name, new TextWriter()),
    loadBlob: (name: string, type?: string) => read(name, new BlobWriter(type)),
    getSize: (name: string) => map.get(name)?.uncompressedSize ?? 0,
  };
}

// В начале FB2 всегда <FictionBook, а имя файла бывает любым. Нули убираем ради UTF-16.
async function isFb2(blob: Blob) {
  const head = new TextDecoder('latin1').decode(await blob.slice(0, 8192).arrayBuffer()).replaceAll('\0', '');
  return /<([\w-]+:)?FictionBook[\s>]/.test(head);
}

// Зашифрованные шрифты бывают и у обычной книги. Защищена та, у которой зашифрован сам текст.
async function isProtected(zip: Awaited<ReturnType<typeof openZip>>, book: FoliateBook) {
  const xml = await zip.loadText('META-INF/encryption.xml');
  if (!xml) return false;
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const locked = new Set(
    [...doc.getElementsByTagNameNS('*', 'CipherReference')].map((el) => {
      const uri = (el.getAttribute('URI') ?? '').replace(/^\//, '');
      try {
        return decodeURI(uri);
      } catch {
        return uri;
      }
    }),
  );
  return book.sections.some((s) => locked.has(String(s.id)));
}

async function openEpub(file: Blob, zip: Awaited<ReturnType<typeof openZip>>) {
  if (file.size > MAX.epub) throw new BookError('large');
  const book = await new EPUB(zip).init();
  if (await isProtected(zip, book)) throw new BookError('protected');
  const spine = new Set(book.sections.map((s) => s.id));
  book.transformTarget?.addEventListener('data', (e) => {
    const { detail } = e as CustomEvent<{ data: string | Promise<string>; type: string; readonly name: string }>;
    const { type, name } = detail;
    if (!/^(application\/xhtml\+xml|text\/html|image\/svg\+xml)$/.test(type)) return;
    if (type === 'image/svg+xml') {
      if (!spine.has(name)) return; // обычная картинка: внутри <img> ни скриптов, ни сети
      detail.type = 'application/xhtml+xml';
    }
    detail.data = Promise.resolve(detail.data).then((text) => harden(text, type));
  });
  return book;
}

async function openFb2(blob: Blob) {
  if (blob.size > MAX.fb2) throw new BookError('large');
  return makeFB2(blob);
}

export async function openBook(file: Blob): Promise<{ book: FoliateBook; format: Format; damaged: boolean }> {
  const magic = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  const isZip = magic[0] === 0x50 && magic[1] === 0x4b && magic[2] === 3 && magic[3] === 4;
  if (isZip && typeof TransformStream === 'undefined') throw new BookError('system');
  try {
    let book: FoliateBook;
    let format: Format = 'fb2';
    if (isZip) {
      const zip = await openZip(file);
      if (zip.map.has('META-INF/container.xml')) {
        format = 'epub';
        book = await openEpub(file, zip);
      } else {
        const fb2: Entry | undefined = [...zip.map.values()].find((e) => /\.fb2$/i.test(e.filename)) ?? (zip.map.size === 1 ? [...zip.map.values()][0] : undefined);
        if (!fb2) throw new BookError('unreadable');
        if (fb2.uncompressedSize > MAX.fb2) throw new BookError('large');
        const blob = (await zip.loadBlob(fb2.filename))!;
        if (!(await isFb2(blob))) throw new BookError('unreadable');
        book = await openFb2(blob);
      }
    } else if (await isFb2(file)) book = await openFb2(file);
    else throw new BookError('unreadable');
    if (!book.sections.some((s) => s.linear !== 'no')) throw new BookError('unreadable');
    return { book, format, damaged: !!book.damaged };
  } catch (e) {
    // что именно не разобралось, дальше не несём: в тексте ошибки бывают куски книги
    throw e instanceof BookError ? e : new BookError('unreadable');
  }
}

type Name = string | Record<string, string> | { name?: Name } | undefined;
const plain = (v: Name): string => (typeof v === 'string' ? v : !v ? '' : 'name' in v && v.name ? plain(v.name as Name) : plain(Object.values(v)[0] as Name)).trim();

// Название и автор из самого файла. Нет названия: берём имя файла
export async function aboutBook(file: File): Promise<{ title: string; authors: string[] }> {
  const { book } = await openBook(file);
  const m = book.metadata as { title?: Name; author?: Name | Name[] } | undefined;
  const authors = (Array.isArray(m?.author) ? m.author : [m?.author]).map(plain).filter(Boolean);
  const title = plain(m?.title) || file.name.replace(/(\.(fb2|epub|zip))+$/i, '').replace(/_+/g, ' ').trim();
  book.destroy?.();
  return { title, authors };
}

export interface Look {
  bg: string;
  ink: string;
  dark: boolean;
}

const styles = ({ bg, ink, dark }: Look, size: number): [string, string] => [
  // Свои стили книги важнее этих
  `html { font-family: Georgia, serif; line-height: 1.5; } p { hyphens: auto; -webkit-hyphens: auto; }`,
  // А эти важнее книги. cursor нужен iPhone: без него он не сообщает о нажатии на простой текст
  `@namespace epub "http://www.idpf.org/2007/ops";
  html { font-size: ${size}px !important; background: ${bg} !important; color: ${ink}; cursor: pointer; -webkit-tap-highlight-color: transparent; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
  body { background: transparent !important; color: inherit; }
  a:any-link { color: inherit; }
  ${dark ? 'body, body * { color: inherit !important; background-color: transparent !important; border-color: currentColor !important; }' : ''}`,
];

export function createView(box: HTMLElement) {
  const view = new View();
  view.style.cssText = 'display:block;width:100%;height:100%';
  box.append(view);
  return {
    view,
    async show(book: FoliateBook, look: Look, size: number) {
      await view.open(book);
      const r = view.renderer;
      r.setAttribute('margin', '16px');
      r.setAttribute('gap', '10%');
      r.setAttribute('max-column-count', '1');
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) r.setAttribute('animated', '');
      r.setStyles(styles(look, size));
    },
    close() {
      view.close();
      view.remove();
      view.book?.destroy?.();
    },
  };
}
export type { FoliateBook };
