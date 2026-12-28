// Имя профиля: по нему ищут и дают ссылку t.me/бот?start=u_имя
export const HANDLE = /^[a-z][a-z0-9_]{2,19}$/;
export const BIO = 160;
export const COMMENT = 1000;
const TAKEN = new Set(['admin', 'administrator', 'moderator', 'support', 'help', 'kinokubrik', 'official', 'telegram', 'letterboxd', 'tmdb', 'null', 'undefined']);

export const cleanHandle = (s: string) => s.trim().replace(/^@/, '').toLowerCase();
export const goodHandle = (s: string) => HANDLE.test(s) && !TAKEN.has(s);
// Ниже — случайность, а не вкус
export const MATCH_COMMON = 20;
