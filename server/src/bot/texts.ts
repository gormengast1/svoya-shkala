import type { Lang } from '../services/titles.ts';

// Что бот пишет людям, на трёх языках. Ответы автору (/stats, /faults) только по-русски.
const films = (n: number) => (n === 1 ? 'film' : 'films');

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
  picture: { ru: 'Твой год. Можно переслать друзьям или поставить в историю', uz: 'Yilingiz. Doʻstlarga yuborish yoki hikoyaga qoʻyish mumkin', en: 'Your year. Forward it to friends or post it to your story' },
  exportFilms: { ru: 'Твой дневник. Формат похож на экспорт Letterboxd', uz: 'Kundaligingiz. Formati Letterboxd eksportiga oʻxshash', en: 'Your diary. The format is similar to a Letterboxd export' },
  exportWant: { ru: 'Твой список «Хочу посмотреть»', uz: '“Koʻrmoqchiman” roʻyxatingiz', en: 'Your watchlist' },
  exportBooks: { ru: 'Твои книги', uz: 'Kitoblaringiz', en: 'Your books' },
} satisfies Record<string, Record<Lang, unknown>>;
