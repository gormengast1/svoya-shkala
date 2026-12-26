# Mini App Кинокубрика

Клиент для Telegram Mini App. Первая версия — только фильмы: импорт Letterboxd, запись фильма, дневник, карточка, «Моя шкала», «Хочу», «Итоги года».

Vite + React 19 + TypeScript, без UI-библиотек. Стиль вкладок — токены v4 «Ретро-комикс» с холста макетов (`src/styles.css`), карточка фильма и лист записи — новый вид с цветом от постера (`src/film.css`), иконки — набор v1 (`src/icons-data.ts`, из `icons/kinokubrik-v1`).

## Запуск

```bash
cd client
npm install
npm run dev        # http://localhost:5173 — вне Telegram сразу демо на выдуманных данных
npm run build      # dist/ — статика, отдаёт Caddy по адресу /app/
npm run typecheck
npm test           # очередь без сети и цвета постера
```

С сервером: `npm run dev` в `server/` (порт 3000), Vite проксирует `/v1`. Настоящий вход работает только внутри Telegram (нужны подписанные initData).

## Как устроено

| Файл | Что |
| --- | --- |
| `src/tg.ts` | Telegram WebApp: ready/expand, запрет свайпа-закрытия, цвета шапки и низа, хаптика, startapp |
| `src/chrome.tsx` | BackButton, MainButton и SecondaryButton Telegram; вне Telegram те же кнопки рисуются в странице |
| `src/api/` | `http.ts` — сервер (`/v1`); `outbox.ts` — очередь записей: ждёт при обрыве связи и ошибке сервера, отказ сервера показывает в дневнике; `demo.ts` — демо в localStorage |
| `src/screens/` | Главная, Поиск, Дневник, Профиль, Фильм, лист «Записать», «Хочу», Импорт, Итоги |
| `src/ui/posterColor.ts` | Цвета экрана из постера с проверкой контраста, для светлой и тёмной темы |
| `src/ui/ScaleInput.tsx`, `Peers.tsx` | Оценка на графике своих оценок и «Наравне с…» |
| `@domain` | Логика шкалы и итогов берётся из `server/src/domain`: клиент и сервер считают одинаково |

Правила из проверки дизайна:

- высота окна — `--tg-viewport-stable-height` от Telegram, не `100vh`;
- всё помещается в 320 px (проверено на 393/360/320, светлая и тёмная тема);
- цели нажатия не меньше 44 px;
- на вкладках MainButton скрыт, на карточке фильма MainButton «Записать», SecondaryButton «Хочу»;
- превью ссылок: `og:` теги в `index.html`; картинку для превью `t.me/…` задаёт BotFather (фото Mini App).

## Ссылки startapp

Бот и ссылки `t.me/<бот>/<app>?startapp=…` открывают нужный экран: `import`, `want`, `diary`, `recap_2026`, `film_<uuid>`.

## Демо

Вне Telegram или с `?demo` в адресе — выдуманные данные в этом браузере (36 фильмов, ~70 записей). Сброс — в профиле.
