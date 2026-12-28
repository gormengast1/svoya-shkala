// Книга недоверенная. Страница разрешает картинки с любых сайтов ради постеров, и книга могла бы
// ими сообщать, кто и когда её читает. Поэтому у каждой главы свой запрет, строже общего.
export const CHAPTER_CSP = "default-src 'none'; img-src blob: data:; media-src blob: data:; font-src 'self' blob: data:; style-src 'unsafe-inline' blob:; script-src 'none'";
export const CSP_META = `<meta http-equiv="Content-Security-Policy" content="${CHAPTER_CSP}"/>`;

const XHTML = 'http://www.w3.org/1999/xhtml';
const DROP = 'script, iframe, frame, object, embed, applet, base, form > [type=submit], link:not([rel~=stylesheet]), meta[http-equiv]';

// Глава EPUB перед показом: запрет первым в <head>, всё, что могло бы сработать мимо него, убрано.
export function harden(text: string, type: string): string {
  const doc = new DOMParser().parseFromString(text, type as DOMParserSupportedType);
  // <?xml-stylesheet?> грузится раньше, чем браузер дойдёт до запрета
  for (const n of [...doc.childNodes]) if (n.nodeType === Node.PROCESSING_INSTRUCTION_NODE) n.remove();
  for (const el of doc.querySelectorAll(DROP)) el.remove();
  for (const el of doc.querySelectorAll('*')) {
    for (const { name } of [...el.attributes]) if (/^on/i.test(name) || name === 'ping') el.removeAttribute(name);
  }
  if (type === 'image/svg+xml') {
    return `<html xmlns="${XHTML}"><head>${CSP_META}</head><body>${new XMLSerializer().serializeToString(doc.documentElement)}</body></html>`;
  }
  let head = doc.querySelector('head');
  if (!head) {
    head = doc.createElementNS(XHTML, 'head') as HTMLHeadElement;
    doc.documentElement.prepend(head);
  }
  const meta = doc.createElementNS(XHTML, 'meta');
  meta.setAttribute('http-equiv', 'Content-Security-Policy');
  meta.setAttribute('content', CHAPTER_CSP);
  head.prepend(meta);
  return type === 'text/html' ? `<!doctype html>${doc.documentElement.outerHTML}` : new XMLSerializer().serializeToString(doc);
}
