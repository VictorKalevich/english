# Research: Первая версия — ежедневное устное занятие

Дата: 2026-12-19. Версии пакетов проверены командой `npm view` в этот день; факты о платформах — по официальной
документации (ссылки в каждом разделе). Пункты «проверить на устройстве» закрываются в задачах ручной проверки.

## R1. Веб-фреймворк и сборка

**Decision**: Preact 11 + `@preact/signals` 2 + `preact-iso` 2 (роутер) на клиенте; Hono 5 на сервере; сборка Vite 8 +
`@cloudflare/vite-plugin` **1.x** (`^1.72.3`) + `@preact/preset-vite`. TypeScript 7 для проверки типов.

**Rationale**:
- Экранов немного (вход, главный, занятие, итог, этап, настройки, мои данные, администратор), но у занятия сложное
  состояние: порции, показ эталона, таймеры, очередь офлайн-ответов. Preact с сигналами даёт компоненты и реактивность
  за ~10 КБ, что важно для iPhone в мобильной сети.
- Дизайн-система — CSS-классы `ds-*`; Preact рендерит обычный HTML с этими классами без обёрток.
- Hono — маленький роутер для Workers с готовой интеграцией Better Auth
  (<https://hono.dev/examples/better-auth-on-cloudflare>).
- `@cloudflare/vite-plugin` 2.x читает только `cloudflare.config.ts`, не поддерживает `wrangler.jsonc` и не
  выкатывается через `wrangler deploy` (changelog 2.0.0, гайд миграции v2). Ветка 1.x (`peer vite ^6.1 || ^7 || ^8`,
  `wrangler ^4.175`) сохраняет `wrangler.jsonc`, `wrangler deploy`, локальный D1 и стандартную сборку Workers Builds
  (<https://developers.cloudflare.com/workers/vite-plugin/>).

**Alternatives considered**:
- Без фреймворка, как в `secret-santa-bot` — меньше зависимостей, но занятие с офлайн-очередью и таймерами быстро
  превращается в самописный фреймворк.
- React 19 — в 4–5 раз тяжелее без выигрыша для этой задачи.
- Svelte 5 — хороший вариант, но Preact ближе к основному опыту владельца (Compose-подобная модель компонентов) и проще
  в отладке без отдельного компилятора шаблонов.
- `@cloudflare/vite-plugin` 2.x с CLI `cf deploy` — отклонён: не подтверждены D1-привязки и Workers Builds.

## R2. Вход через Google — Better Auth на Workers и D1

**Decision**: `better-auth` 1.7.x, база — привязка D1 напрямую (`database: env.DB`), экземпляр создаётся фабрикой на
запрос в Hono; провайдер Google; кеш сессии в cookie на 5 минут.

**Rationale** (<https://www.better-auth.com/docs/concepts/database>, <https://better-auth.com/docs/guides/cloudflare.md>):
- С 2026-02 Kysely-адаптер Better Auth сам распознаёт привязку D1 — `kysely-d1` и Drizzle не нужны. Транзакций нет
  (`transaction = false`), для входа это неважно.
- Better Auth нужны `node:crypto` и `AsyncLocalStorage`: при `compatibility_date` ≥ 2026-08-04 совместимость с Node
  включена по умолчанию.
- Колбэк — `/api/auth/callback/google`; `BETTER_AUTH_URL` задаётся, чтобы не было `redirect_uri_mismatch`. Области —
  `openid email profile` (базовые, приложение остаётся в режиме Testing).
- Закрытая регистрация — `databaseHooks.user.create.before`: читает `app_setting.registration_open`; если закрыта и
  email не в `ADMIN_EMAILS`, бросает `APIError` → редирект на `/login?error=registration_closed`.
- Сессия читается в middleware `auth.api.getSession({ headers })`; `session.cookieCache` на 300 с экономит чтения D1 и
  процессорное время. Cookie — `httpOnly`, `secure`, `sameSite=lax`, ставятся сервером (на iOS ограничение 7 дней
  касается только cookie из JavaScript).
- `advanced.ipAddress.ipAddressHeaders = ["cf-connecting-ip"]` для корректного ограничения частоты запросов.
- Телеметрия по умолчанию выключена.
- Миграции: CLI Better Auth не подключается к D1. Схему таблиц `user`, `session`, `account`, `verification` получаем
  командой `npx auth@latest generate` для временной SQLite-конфигурации и сохраняем как
  `migrations/0001_auth.sql`; применяем `wrangler d1 migrations apply`.
- Клиент — `createAuthClient` из `better-auth/client`, вход `signIn.social({ provider: "google", callbackURL: "/" })`.

**Проверить на устройстве**: вход Google из приложения на экране «Домой» iPhone (открывается во встроенном браузере;
колбэк может прийти дважды — обработка должна быть идемпотентной), стоимость колбэка в CPU (`wrangler tail`).

**Alternatives considered**: свой OAuth на `arctic` + свои сессии — меньше кода в бандле, но больше своей
криптографии и проверок; Better Auth уже выбран в плане программы.

## R3. Интервальные повторения — ts-fsrs 6

**Decision**: `ts-fsrs` 6.0.x, модель FSRS-7 по умолчанию, три планировщика с `desiredRetention` 0.93 / 0.90 / 0.85
(ядро / активный запас / знакомое), `enableFuzz: true`, шаги обучения по умолчанию (`1m`, `10m`; переобучение `10m`).
Один и тот же модуль `src/shared/srs/` работает в браузере и в Worker.

**Rationale** (<https://open-spaced-repetition.github.io/ts-fsrs/guide/quick-start>,
<https://open-spaced-repetition.github.io/ts-fsrs/api/ts-fsrs/reschedule.md>):
- API v6: `await DefaultScheduler({...})` (асинхронный — создаётся один раз на модуль), `scheduler.newCard({ cardId })`,
  `scheduler.review({ card, grade, now })` → `{ card, revlog }`; `Rating` 1–4; карточка FSRS-7 содержит
  `stabilityFast`, поэтому храним её JSON целиком.
- Удержание задаётся в конфигурации, не в вызове — отсюда три экземпляра. Удержание влияет только на интервал, поэтому
  смена группы выражения не требует пересчёта истории.
- Пересборка из журнала — `new Reschedule(scheduler).reschedule({ history, initialCard })`; используется, когда
  событие пришло не по порядку (R6).
- «Я это знаю» готового API не имеет — режим `known_pending` и срок +28 дней считаем сами; карточка FSRS создаётся
  при контрольной проверке (data-model).
- Вероятность вспомнить для сортировки долга — `scheduler.model.forgettingCurve(...)`; у новой карточки отдельно.
- Разброс интервалов детерминирован от `cardId` и числа ответов — клиент и сервер получают одинаковый результат, если
  `cardId` = `subjectId`.
- Оптимизатор параметров (`@open-spaced-repetition/binding`) не нужен — подстройка FSRS вне объёма.

**Проверить**: работа `DefaultScheduler` в Worker (зависимостей только для Node нет — ожидаем, что работает).

## R4. Платформа Cloudflare и лимиты

**Decision**: один Worker со статическими файлами и D1 на бесплатном тарифе; `wrangler.jsonc` c
`assets.not_found_handling = "single-page-application"` и `assets.run_worker_first = ["/api/*"]`; адрес
`english-coach.<subdomain>.workers.dev`; выкат — `wrangler deploy`, затем Workers Builds из GitHub.

**Rationale** (<https://developers.cloudflare.com/workers/platform/limits/>,
<https://developers.cloudflare.com/d1/platform/limits/>, <https://developers.cloudflare.com/workers/ci-cd/builds/>):
- Workers Free: 10 мс CPU на запрос, 100 000 запросов в день; размер Worker'а до 64 MiB без сжатия.
- D1 Free: 5 млн прочитанных и 100 000 записанных строк в день, 500 МБ на базу; **100 параметров на запрос**, 50
  запросов на вызов Worker'а; `batch()` — одна транзакция с откатом при ошибке.
- Нагрузка 10 учеников: ~150 ответов в день на человека → ~1 500 событий, ~4 500 записанных строк в день — 4,5% лимита.
- Поэтому пачка `POST /api/events` ограничена **50 событиями** (списки `IN (…)` укладываются в 100 параметров), а
  запись идёт одним `batch()`; на запрос — не больше 5 обращений к D1.
- Workers Builds: GitHub App «Cloudflare Workers & Pages», сборка `npm run build`, выкат `npx wrangler deploy`; ветки,
  кроме `main`, — превью-версии. Имя Worker'а в панели совпадает с `name` в конфиге.

## R5. Устанавливаемое приложение и сеть

**Decision**: свой небольшой service worker `public/sw.js` и статический `public/manifest.webmanifest` вместо
`vite-plugin-pwa`; очередь ответов в IndexedDB (`idb-keyval`); отправка очереди при старте, на `online`, на
`visibilitychange` → видимая и после каждого ответа.

**Rationale**:
- `vite-plugin-pwa` 2.0 не поддерживает Vite Environment API (PR #903 не влит), а плагин Cloudflare собирает несколько
  окружений — риск сломанной сборки. Нашему service worker'у достаточно трёх правил: навигация — сначала сеть, при
  ошибке закешированный `index.html`; файлы с хешем (`/assets/*`, `/content/*`) — из кеша; `/api/*` — никогда не
  перехватывать (в том числе колбэк Google).
- Background Sync в Safari нет (<https://caniuse.com/background-sync>) — отсюда отправка по событиям страницы.
- Хранилище приложения на экране «Домой» iPhone не попадает под 7-дневную очистку Safari, у него свой счётчик дней
  (<https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/>); `navigator.storage.persist()`
  поддерживается, вызываем при первом запуске. Хранилище приложения отдельно от Safari: вход в приложении и в Safari —
  разные сессии.
- iOS: `display: standalone`, `id` и `start_url` учитываются; `apple-touch-icon`; `viewport-fit=cover` +
  `env(safe-area-inset-*)` (уже в токенах дизайн-системы); `theme-color` для строки состояния
  (<https://firt.dev/notes/pwa-ios/>, <https://webkit.org/blog/7929/designing-websites-for-iphone-x/>).
- Без сети работает начатая порция: тексты её заданий загружаются при старте порции, ответы копятся в очереди.

## R6. Журнал ответов, состояние и устройства

**Decision**: журнал `answer_event` только дополняется, `id` события создаёт устройство (`crypto.randomUUID()`);
вставка `INSERT OR IGNORE` даёт идемпотентность. Состояние `memory_state` обновляется инкрементально, если событие
новее `last_answered_at`; иначе состояние предмета пересобирается из всех его событий по `answered_at`. Логика
применения события — одна чистая функция в `src/shared/srs/`, общая для клиента (решения внутри порции без сети) и
сервера (истина).

**Rationale**: два устройства и офлайн-очередь дают события не по порядку; пересборка одного предмета — десятки
событий и микросекунды CPU. Общая функция гарантирует, что клиент и сервер приходят к одному состоянию.

**Alternatives considered**: хранить только состояние, присланное клиентом, — проще, но журнал перестаёт быть
источником истины (нарушение принципа III).

## R7. Контент: формат, проверка, сборка

**Decision**: исходники — JSON в `content/` по контракту [content-schema.md](contracts/content-schema.md); схема на
`zod` 4 в `src/shared/content/schema.ts`; `npm run content:check` (Node 24 запускает `.ts` напрямую) проверяет схему и
правила; `npm run build` собирает `manifest.<hash>.json` и `topics/<id>.<hash>.json` в `public/content/` (не
коммитится) и индекс для Worker'а.

**Rationale**: файлы под git дают историю правок (конституция, «Контент»); разбиение по темам держит первую загрузку
маленькой (манифест ~150 КБ при ~2 000 выражений); хеш в имени позволяет кешировать навсегда.

**Объём первой партии** (по плану программы):

| Этап | Темы | Выражения | Говорение |
|------|------|-----------|-----------|
| 1. Крепкий B1 | ~30: small talk, реакции и согласие, переспросить и уточнить, просьбы и предложения, мнение, планы, связки, базовые времена и вопросы в шаблонах, 50 частых фразовых глаголов (PHaVE), типичные ошибки русскоговорящих, рассказ о себе, язык выживания на собеседовании | 400–600 | ~20 монологов, ~30 вопросов, контрольное задание |
| 2. B2, готов к собеседованию | ~50: мнение и аргументы, вежливое несогласие, рассказ историй, условные 1–2, модальные, проблемы и решения, рабочие коллокации, встречи и созвоны, IT и Android-беседа (компромиссы, архитектура), обратная связь и конфликты, числа и тренды, массовые темы (здоровье, деньги, путешествия, технологии, общество), частотные идиомы, фразовые глаголы 51–150, связки STAR, HR-часть | 1 000–1 500 | ~30 монологов, ~50 вопросов |

Контент готовится партиями по темам: сначала пилот из 5 тем этапа 1 с проверкой владельцем (ворота «пилот контента
проверен» в плане работ), затем остальное.

**Источники отбора**: NGSL-Spoken (CC BY-SA 4.0, с указанием авторства в `content/CREDITS.md`), PHaVE List и PHRASE
List — как ориентир; тексты пишутся заново.

## R8. «Другая ошибка»

**Decision**: виды ошибок `article`, `preposition`, `tense`, `word_order`, `pronunciation`, `other`. Для первых пяти
программа берёт из контента ещё не введённое (или самое давнее) выражение `kind = mistake` с этим `errorKind` и ставит
его в очередь сегодняшнего занятия как новое; `other` только записывается и показывается в итоге занятия.

**Rationale**: нет письменного ввода (принцип I), поэтому вид ошибки выбирается кнопкой; упражнения на типичные ошибки
уже есть в контенте.

## R9. День, объём и порции

**Decision**:
- Учебный день — `day_key` по времени устройства со сдвигом −4 часа (граница 04:00).
- Порция — около 6 минут; число заданий в порции оценивается по средней длительности заданий ученика (стартовые
  значения: повтор 25 с, новое выражение 90 с, говорение 7 мин = отдельная порция).
- Калибровка — 14 дней с `first_day`: рекомендации нет, после каждой порции «Ещё порцию?».
- Рекомендация с 15-го дня: начальная — медиана порций в учебные дни калибровки; дальше ±1 порция в зависимости от
  доли дней, когда рекомендация выполнена (≥ 70% — +1, < 50% — −1); границы — от 2 (минимальный день) до 12 порций.
- Новые в день: до калибровки 8; затем 8 × (рекомендация / 4), не больше 20; ноль, пока долг больше дневного объёма;
  уменьшаются пропорционально, если среднее число повторов на 7 дней вперёд больше дневной ёмкости.
- Долг: повторы дня ограничены ёмкостью; порядок — просроченное ядро по возрастанию вероятности вспомнить, затем
  остальные.
- Запас контента: невведённые выражения открытых этапов ÷ средние новые в день за 14 дней; предупреждение при < 14
  днях.

## R10. Озвучка

**Decision**: `speechSynthesis` с выбором голоса: только `lang` `en-US` (с нормализацией `en_US`), отбрасываем записи
с некорректными именами, ранжируем по списку предпочтительных голосов (Edge: «Online (Natural)» Aria/Jenny/Guy/Ava;
Apple: Ava, Zoe, Allison, Evan, Samantha; Android: Google en-us), затем `localService`. Первый `speak()` — только по
нажатию (iOS требует жест). Сторож: если `onend` не пришёл за длительность + 3 с, `cancel()` и повтор один раз
(<https://bugs.webkit.org/show_bug.cgi?id=321436>). Нет голоса — показываем текст и подсказку, как установить голос.

**Rationale**: голоса и их качество сильно зависят от устройства (Edge Natural — только онлайн; на Android пакеты
голосов скачиваются отдельно) (<https://readium.org/speech/docs/WebSpeech.html>,
<https://blogs.windows.com/msedgedev/2019/08/14/cloud-powered-voices-microsoft-edge-chromium/>).

**Проверить на устройстве**: озвучка в приложении на экране «Домой» iPhone (есть сообщение о тишине в iOS 27),
прерывание при сворачивании — показываем кнопку повтора.

## R11. Клавиатура и указатель

**Decision**: оценка клавишами по `event.code` `Digit1–4` и `Numpad1–4`, без модификаторов; пробел или Enter —
«Показать ответ». Подсказки клавиш и эффекты наведения — только при `(hover: hover) and (pointer: fine)` (как уже
сделано в дизайн-системе).

## R12. Тесты

**Decision**: Vitest 4.1 — модульные тесты общей логики (`tests/unit`) и тесты Worker'а с локальным D1 через
`@cloudflare/vitest-plugin` 1.x (`tests/worker`; миграции — `readD1Migrations` в конфиге и `applyD1Migrations` в
setup-файле); Playwright — сквозные проверки основного сценария в Chromium (Windows) и WebKit с эмуляцией iPhone
(`tests/e2e`), вход — через маршрут разработки `/api/dev/login`.

**Rationale**: `@cloudflare/vitest-pool-workers` помечен как устаревший и переименован в `@cloudflare/vitest-plugin`
(peer `vitest ^4.1 || ^5`); Playwright WebKit на Windows ближе всего к Safari без Mac, но не заменяет проверку на
iPhone.

## R13. Секреты и настройки

**Decision**: секреты владелец задаёт сам: `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
`ADMIN_EMAILS`; переменная `BETTER_AUTH_URL` — адрес workers.dev в `wrangler.jsonc`. Локально — `.dev.vars` (не
коммитится) с `DEV_LOGIN=1`. Репозиторий публичный, поэтому email владельца и идентификаторы Google в коде и конфигах
не появляются.
