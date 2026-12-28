// Имя профиля: по нему ищут и дают ссылку t.me/бот?start=u_имя
export const HANDLE = /^[a-z][a-z0-9_]{2,19}$/;
export const BIO = 160;
export const COMMENT = 1000;
const TAKEN = new Set(['admin', 'administrator', 'moderator', 'support', 'help', 'kinokubrik', 'official', 'telegram', 'letterboxd', 'tmdb', 'null', 'undefined']);

export const cleanHandle = (s: string) => s.trim().replace(/^@/, '').toLowerCase();
export const goodHandle = (s: string) => HANDLE.test(s) && !TAKEN.has(s);
// Ниже — случайность, а не вкус
export const MATCH_COMMON = 20;

const LATIN: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h',
};
// Имя профиля для нового человека: из имени, а не из @имени в Telegram, его мы не показываем
export function handleFrom(name: string, spare = ''): string {
  const latin = [...name.toLowerCase()].map((c) => LATIN[c] ?? c).join('').normalize('NFD').replace(/[^a-z0-9]/g, '').replace(/^\d+/, '').slice(0, 14);
  const h = (latin.length >= 3 ? latin : 'kino') + (spare && `_${spare}`);
  return goodHandle(h) ? h : handleFrom('kino', spare || '1');
}
