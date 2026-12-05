// Публичная лента канала t.me/s/<канал> → посты (номер, дата, текст).
// Без зависимостей: разметка ленты стабильная (tgme_widget_message), берём только нужное.

export interface ChannelPost {
  id: number; // номер поста в канале
  url: string; // https://t.me/<канал>/<номер> — ссылка на оригинал в карточке события
  at: Date;
  text: string;
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' };

export function htmlToText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+|#39);/gi, (m, e: string) => {
      if (e[0] === '#') return String.fromCodePoint(e[1]?.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
      return ENT[e.toLowerCase()] ?? m;
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizeChannel(input: string): string | null {
  const m = /^(?:https?:\/\/)?(?:t\.me\/(?:s\/)?|@)?([A-Za-z][A-Za-z0-9_]{3,31})\/?$/.exec(input.trim());
  return m ? m[1]!.toLowerCase() : null;
}

export function parseChannelPage(html: string, channel: string): ChannelPost[] {
  const out: ChannelPost[] = [];
  // каждый пост начинается с data-post="канал/номер"
  const parts = html.split(/(?=<div[^>]+class="tgme_widget_message[ "][^>]*data-post=")/);
  for (const part of parts) {
    const idM = /data-post="([^"/]+)\/(\d+)"/.exec(part);
    if (!idM || idM[1]!.toLowerCase() !== channel.toLowerCase()) continue;
    const textM = /<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/.exec(part);
    const timeM = /<time[^>]+datetime="([^"]+)"/.exec(part);
    if (!textM || !timeM) continue; // фото без подписи, опрос, сервисное сообщение
    const at = new Date(timeM[1]!);
    if (Number.isNaN(at.getTime())) continue;
    const id = +idM[2]!;
    out.push({ id, url: `https://t.me/${idM[1]}/${id}`, at, text: htmlToText(textM[1]!) });
  }
  return out.sort((a, b) => a.id - b.id);
}

/** Похоже ли на анонс: есть время и название в «ёлочках» (или латиницей с годом). */
export function looksLikeAnnounce(text: string): boolean {
  return (/«[^»]+»/.test(text) || /[—–-]\s*[A-Z][^\n(]{1,60}\(\d{4}\)/.test(text)) && /\d{1,2}:\d{2}|\d\s*[ap]\.?m/i.test(text);
}

/** Только новые посты: номер больше последнего прочитанного и не старше 14 дней. */
export function newPosts(posts: readonly ChannelPost[], lastId: number | null, now: Date): ChannelPost[] {
  return posts.filter((p) => (lastId == null || p.id > lastId) && now.getTime() - p.at.getTime() <= 14 * 864e5);
}
