# Сервер Кинокубрика

Один процесс на TypeScript: API для Mini App (и потом мобильного приложения), бот и фоновые задачи. База — PostgreSQL, очередь задач — таблица `job_queue` в той же базе, без Redis. Работает одной функцией на Vercel (`src/vercel.ts`) или обычным процессом (`src/main.ts`).

Устройство и решения: док «Своя шкала — бэкенд» (https://claude.ai/artifact/RdLhXATkWQbTmXFtuxTZa6).

## Что внутри

| Папка | Что |
| --- | --- |
| `src/domain` | Своя шкала (перцентили, порог 10 оценок и 4 значения), прогноз оценки, совпадение вкусов, темп и сроки, приватность, «Наравне с…» (`peers.ts`) |
| `src/auth` | Проверка initData из Telegram, токен сессии |
| `src/import` | Разбор экспорта Letterboxd (ZIP) и Goodreads (CSV), сопоставление с каталогом |
| `src/api` | Маршруты `/v1`: вход, профиль и настройки, записи и дневник, карточки и поиск, импорт, афиша, знакомства, жалобы |
| `src/jobs` | Фоновые задачи: импорт, обновление каталога, напоминания о показах, автопауза сериалов, модерация, экспорт и удаление аккаунта |
| `src/bot` | Основной бот (кнопка Mini App, уведомления) и админ-бот (одобрить / отклонить) |
| `src/services` | TMDB, книги (Google Books, Open Library, FantLab), обложки, расписание кинотеатров (goldenpages.uz), сбои, ИИ (Claude) |
| `src/db` | Схема Drizzle, подключение, миграции |
| `test` | Тесты логики (`npm test`) |

Код запускается без сборки: Node 22.18+ сам понимает TypeScript (поэтому импорты с `.ts`, без `enum` и параметров-свойств в классах).

## Запуск у себя

```bash
cd server
npm install
cp .env.example .env        # заполнить токены
docker compose up -d db     # только база
npm run db:generate         # после изменений схемы: новая миграция в drizzle/
npm run db:migrate
npm run dev
npm test
TEST_DATABASE_URL=postgres://… npm test   # вместе с тестами базы, нужна пустая база
npm run typecheck
```

## Запуск на Vercel

Проект подключён к репозиторию, настройки сборки в `vercel.json`. Нужные переменные (Production):

| Переменная | Что |
| --- | --- |
| `DATABASE_URL`, `DATABASE_URL_UNPOOLED` | ставит интеграция Neon |
| `BOT_TOKEN` | токен от BotFather |
| `TMDB_TOKEN` | ключ TMDB, короткий или длинный |
| `GOOGLE_BOOKS_KEY` | ключ Google Books. Без него Google отвечает 429 и книги ищутся только в Open Library и FantLab |
| `ACCESS` | кого пускать: `all` или номера Telegram через запятую; пусто — никого |
| `READER` | читалка книг: `off` (по умолчанию), `admin` (только `ADMIN_TG_ID`), `all` |
| `ADMIN_TG_ID` | номер автора: только ему бот отвечает на `/stats` и `/faults` и пишет о новых сбоях |

Остальное выводится само: адрес из настроек Vercel, секреты сессии и вебхука из `BOT_TOKEN`. Сборка production применяет миграции, ставит вебхук и кнопку бота. Vercel Authentication на production должна быть снята: Telegram её не пройдёт. Ограничения на частоту запросов в `src/limits.ts`.

## Запуск на VPS

```bash
cp .env.example .env        # заполнить, PUBLIC_URL — ваш домен
# в Caddyfile поставить свой домен
docker compose up -d --build
```

Caddy сам получит HTTPS и отдаст Mini App по адресу `https://<домен>/app/` (собирается из `client/` при `--build`). В продакшене сервер сам ставит вебхуки обоим ботам. В `.env` `MINI_APP_URL=https://<домен>/app/`.

## Что ещё не сделано

- Импорт книг из Goodreads разбирается, но сопоставление с Google Books ещё не написано.
- Нет: ленты друзей, списков, клубов, чата, итогов года, советника «Лампа» в API, расширения для Кинопоиска.
- Бэкап базы: настроить ежедневный `pg_dump` на VPS (cron) в отдельное хранилище.
