import type { Lang } from '../services/titles.ts';

// Что бот пишет людям, на трёх языках. Ответы автору (/stats, /faults) только по-русски.
const films = (n: number) => (n === 1 ? 'film' : 'films');
const ru = (n: number, one: string, few: string, many: string) => {
  const [a, b] = [n % 10, n % 100];
  return `${n} ${a === 1 && b !== 11 ? one : a >= 2 && a <= 4 && (b < 12 || b > 14) ? few : many}`;
};
const en = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const and = (xs: (string | false)[], word: string) => {
  const list = xs.filter(Boolean);
  return list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} ${word} ${list.at(-1)}`;
};
const RU = ['январе', 'феврале', 'марте', 'апреле', 'мае', 'июне', 'июле', 'августе', 'сентябре', 'октябре', 'ноябре', 'декабре'];
const UZ = ['Yanvarda', 'Fevralda', 'Martda', 'Aprelda', 'Mayda', 'Iyunda', 'Iyulda', 'Avgustda', 'Sentabrda', 'Oktabrda', 'Noyabrda', 'Dekabrda'];
const EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
type Month = { films: number; books: number; pages: number };

export const BOT_TEXTS = {
  open: { ru: 'Открыть', uz: 'Ochish', en: 'Open' },
  start: {
    ru: 'Кинокубрик: твой дневник фильмов и книг. Записывай, что посмотрел и прочитал, ставь оценки, собирай «Хочу посмотреть». Историю из Letterboxd можно перенести целиком',
    uz: 'Kinokubrik: film va kitoblar kundaligingiz. Koʻrgan va oʻqiganlaringizni yozing, baho bering, “Koʻrmoqchiman” roʻyxatini yigʻing. Letterboxd tarixini toʻliq koʻchirish mumkin',
    en: 'Kinokubrik is your diary of films and books. Log what you watch and read, rate it, keep a watchlist. You can import your whole Letterboxd history',
  },
  file: {
    ru: 'Чтобы перенести историю, открой «Перенос из Letterboxd» в приложении и выбери этот файл',
    uz: 'Tarixni koʻchirish uchun ilovada “Letterboxd’dan koʻchirish” boʻlimini oching va shu faylni tanlang',
    en: 'To import your history, open “Import from Letterboxd” in the app and choose this file',
  },
  pair: {
    ru: 'Тебя зовут выбрать фильм вдвоём. Открой: покажем, что вы оба хотите посмотреть',
    uz: 'Sizni birga film tanlashga chaqirishyapti. Oching: ikkalangiz koʻrmoqchi boʻlgan filmlarni koʻrsatamiz',
    en: 'You are invited to pick a film together. Open to see what you both want to watch',
  },
  pairJoined: {
    ru: (name: string) => `${name} выбирает с тобой. Открой: общие фильмы уже там`,
    uz: (name: string) => `${name} siz bilan tanlayapti. Oching: umumiy filmlar tayyor`,
    en: (name: string) => `${name} is picking with you. Open to see the films you share`,
  },
  quiz: {
    ru: 'Киноквиз дня: пять вопросов, у всех одинаковые',
    uz: 'Kun kinoviktorinasi: besh savol, hammaga bir xil',
    en: 'Film quiz of the day: five questions, the same for everyone',
  },
  list: {
    ru: 'Открой список: увидишь, что из него уже смотрел',
    uz: 'Roʻyxatni oching: undan nimalarni koʻrganingizni bilasiz',
    en: 'Open the list to see what you have already watched',
  },
  person: {
    ru: 'Открой: увидишь профиль, любимые фильмы и насколько у вас похож вкус',
    uz: 'Oching: profil, sevimli filmlar va didingiz qanchalik oʻxshashini koʻrasiz',
    en: 'Open to see the profile, favourite films and how close your tastes are',
  },
  follow: {
    ru: (name: string) => `На тебя подписка: ${name}`,
    uz: (name: string) => `Yangi obunachi: ${name}`,
    en: (name: string) => `New follower: ${name}`,
  },
  comment: {
    ru: (name: string) => `Новый ответ на твою рецензию: ${name}`,
    uz: (name: string) => `Taqrizingizga yangi javob: ${name}`,
    en: (name: string) => `New reply to your review: ${name}`,
  },
  // month с нуля; year есть только у декабря: итоги года готовы
  digest: {
    ru: (month: number, m: Month, year: number | null) => `В ${RU[month]} у тебя ${and([m.films > 0 && ru(m.films, 'фильм', 'фильма', 'фильмов'), m.books > 0 && ru(m.books, 'книга', 'книги', 'книг'), m.pages > 0 && ru(m.pages, 'страница', 'страницы', 'страниц')], 'и')}${year ? `. Итоги ${year} года собраны, посмотри` : ''}`,
    uz: (month: number, m: Month, year: number | null) => `${UZ[month]} sizda ${and([m.films > 0 && `${m.films} ta film`, m.books > 0 && `${m.books} ta kitob`, m.pages > 0 && `${m.pages} bet`], 'va')}${year ? `. ${year}-yil yakunlari tayyor, koʻring` : ''}`,
    en: (month: number, m: Month, year: number | null) => `Your ${EN[month]}: ${and([m.films > 0 && en(m.films, 'film'), m.books > 0 && en(m.books, 'book'), m.pages > 0 && en(m.pages, 'page')], 'and')}${year ? `. Your ${year} recap is ready` : ''}`,
  },
  staleBook: {
    ru: (title: string, page: number) => `«${title}» ${page ? `ждёт на странице ${page}` : 'ждёт с первой страницы'}. Если читаешь, отметь, где ты сейчас. Если нет, её можно отложить`,
    uz: (title: string, page: number) => `“${title}” ${page ? `${page}-betda` : 'birinchi betda'} kutyapti. Oʻqiyotgan boʻlsangiz, qayerdaligingizni belgilang. Oʻqimayotgan boʻlsangiz, keyinga qoldirish mumkin`,
    en: (title: string, page: number) => `“${title}” is waiting ${page ? `on page ${page}` : 'on page one'}. If you are reading it, mark where you are. If not, you can put it aside`,
  },
  stop: { ru: 'Больше не напоминать', uz: 'Boshqa eslatmaslik', en: 'Stop reminders' },
  stopped: { ru: 'Больше не напомню. Вернуть можно в настройках приложения', uz: 'Boshqa eslatmayman. Ilova sozlamalarida qayta yoqish mumkin', en: 'No more reminders. You can turn them back on in the app settings' },
  any: { ru: 'Всё в приложении, открывай', uz: 'Hammasi ilovada, oching', en: 'Everything is in the app, open it' },
  importStuck: {
    ru: (n: number, all: number) => `Перенесли ${n} из ${all}. База фильмов сейчас не отвечает: пришли тот же файл позже, повторов не будет`,
    uz: (n: number, all: number) => `${all} tadan ${n} tasi koʻchirildi. Filmlar bazasi hozir javob bermayapti: shu faylni keyinroq yuboring, takrorlar boʻlmaydi`,
    en: (n: number, all: number) => `Imported ${n} of ${all}. The film database isn't responding right now: send the same file later, there will be no duplicates`,
  },
  importPart: {
    ru: (n: number, all: number, lost: number) => `Перенесли ${n} из ${all}. Ещё ${lost} не нашли. Их можно найти поиском и записать руками`,
    uz: (n: number, all: number, lost: number) => `${all} tadan ${n} tasi koʻchirildi. Yana ${lost} tasi topilmadi. Ularni qidiruvdan topib, qoʻlda yozish mumkin`,
    en: (n: number, all: number, lost: number) => `Imported ${n} of ${all}. ${lost} ${films(lost)} not found. You can search for them and log them by hand`,
  },
  importDone: {
    ru: (n: number) => `Перенесли все ${n}. Дневник на месте`,
    uz: (n: number) => `Hammasi koʻchirildi: ${n} ta. Kundalik joyida`,
    en: (n: number) => `Imported all ${n}. Your diary is in place`,
  },
  importLists: {
    ru: (n: number) => `Списков из Letterboxd: ${n}, пока их видишь только ты`,
    uz: (n: number) => `Letterboxd roʻyxatlari: ${n} ta, hozircha ularni faqat siz koʻrasiz`,
    en: (n: number) => `Letterboxd lists: ${n}, only you can see them for now`,
  },
  picture: {
    year: { ru: 'Твой год. Можно переслать друзьям или поставить в историю', uz: 'Yilingiz. Doʻstlarga yuborish yoki hikoyaga qoʻyish mumkin', en: 'Your year. Forward it to friends or post it to your story' },
    block: { ru: 'Из твоих итогов года. Можно переслать друзьям или поставить в историю', uz: 'Yil yakunlaringizdan. Doʻstlarga yuborish yoki hikoyaga qoʻyish mumkin', en: 'From your year in review. Forward it to friends or post it to your story' },
    review: { ru: 'Твоя рецензия. Можно переслать друзьям или поставить в историю', uz: 'Taqrizingiz. Doʻstlarga yuborish yoki hikoyaga qoʻyish mumkin', en: 'Your review. Forward it to friends or post it to your story' },
    quiz: { ru: 'Твой результат. Можно переслать друзьям или поставить в историю', uz: 'Natijangiz. Doʻstlarga yuborish yoki hikoyaga qoʻyish mumkin', en: 'Your result. Forward it to friends or post it to your story' },
  },
  exportFilms: { ru: 'Твой дневник. Формат похож на экспорт Letterboxd', uz: 'Kundaligingiz. Formati Letterboxd eksportiga oʻxshash', en: 'Your diary. The format is similar to a Letterboxd export' },
  exportLists: { ru: 'Твои списки', uz: 'Roʻyxatlaringiz', en: 'Your lists' },
  exportNotes: { ru: 'Твои цитаты и заметки', uz: 'Iqtibos va qaydlaringiz', en: 'Your quotes and notes' },
  exportSeries: { ru: 'Твои сериалы: серии, дни и оценки', uz: 'Seriallaringiz: qismlar, kunlar va baholar', en: 'Your series: episodes, dates and ratings' },
  exportWant: { ru: 'Твой список «Хочу посмотреть»', uz: '“Koʻrmoqchiman” roʻyxatingiz', en: 'Your watchlist' },
  exportBooks: { ru: 'Твои книги', uz: 'Kitoblaringiz', en: 'Your books' },
} satisfies Record<string, Record<Lang, unknown> | Record<string, Record<Lang, string>>>;
