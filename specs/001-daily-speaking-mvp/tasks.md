---

description: "Задачи первой версии: ежедневное устное занятие"
---

# Tasks: Первая версия — ежедневное устное занятие

**Input**: Design documents from `/specs/001-daily-speaking-mvp/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/api.md, contracts/content-schema.md,
quickstart.md

**Tests**: включены — конституция требует `npm test` перед каждым коммитом («Процесс разработки»). Тесты пишутся
вместе с кодом своей задачи или раньше него.

**Organization**: задачи сгруппированы по историям спецификации, каждую историю можно проверить отдельно.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: можно делать параллельно (другие файлы, нет зависимостей от незавершённых задач)
- **[Story]**: история спецификации (US1…US8)
- Пути — от корня репозитория (структура из plan.md)

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: каркас проекта, сборка, тестовый стенд и пустой выкатываемый Worker

- [X] T001 Создать `package.json`: имя `english-coach`, версия `0.1.0`, `"type": "module"`, `engines.node >=24`; зависимости и версии из plan.md (Technical Context) и research.md R1, R12 — в том числе `@cloudflare/vite-plugin@^1.72.3` (не 2.x) и `vitest@^4.1`; скрипты `dev`, `build` (content:build → vite build), `deploy`, `typecheck`, `content:check`, `content:build`, `test` (typecheck + content:check + vitest run), `test:e2e`; затем `npm install`
- [X] T002 [P] Создать `tsconfig.json` (strict, `jsx: react-jsx`, `jsxImportSource: preact`, `moduleResolution: bundler`, `allowImportingTsExtensions` для скриптов) и сгенерировать типы Worker'а командой `npx wrangler types` в `worker-configuration.d.ts`
- [X] T003 [P] Создать `wrangler.jsonc` по research.md R4: `name: english-coach`, `main: src/worker/index.ts`, `compatibility_date: 2026-12-01`, `assets.not_found_handling: single-page-application`, `assets.run_worker_first: ["/api/*"]`, D1 `DB` → `english-coach` с `migrations_dir: migrations` (id-заглушка до T107), `vars.BETTER_AUTH_URL`; без email и секретов
- [X] T004 [P] Создать `vite.config.ts` (`@preact/preset-vite` + `cloudflare()`) и `index.html`: `viewport-fit=cover`, `theme-color` для светлой и тёмной темы, ссылки на `manifest.webmanifest` и `apple-touch-icon`, подключение `design-system/tokens.css` и `design-system/components.css`, точка входа `src/client/main.tsx`
- [X] T005 [P] Создать `vitest.config.ts` с двумя проектами: `unit` (среда node, `tests/unit/**`) и `worker` (`@cloudflare/vitest-plugin`, `cloudflareTest({ wrangler: { configPath: './wrangler.jsonc' } })`, миграции через `readD1Migrations('migrations')`), и `tests/worker/setup.ts` с `applyD1Migrations` (research.md R12)
- [X] T006 [P] Создать `playwright.config.ts`: проекты `chromium` (десктоп Windows) и `webkit-iphone` (устройство iPhone 15), `webServer` — `npm run dev`, базовый адрес `http://localhost:5173`; папка `tests/e2e/`
- [X] T007 [P] Дополнить `.gitignore` (`public/content/`, `src/worker/generated/`, `playwright-report/`, `.cloudflare/`), создать `.dev.vars.example` с именами переменных из quickstart.md без значений и `CHANGELOG.md` с разделом `0.1.0 — Unreleased`
- [X] T008 Создать Worker на Hono в `src/worker/index.ts` с `GET /api/health` → `{ ok, version }` (версия из `package.json`) и общим форматом ошибок из contracts/api.md; заглушку SPA `src/client/main.tsx` + `src/client/app.tsx` на `ds-app`; проверить `npm run dev` и `npm run build`
- [X] T009 [P] Написать тест дизайн-системы `tests/unit/design-system.test.ts`: в `src/client/**` нет «сырых» цветов (`#…`, `rgb(`, `hsl(`), размеров в `px` и инлайн-стилей, кроме разрешённых CSS-переменных `--ds-*` (принцип VI)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: контент и его проверка, общая логика повторов, база, вход — без этого не работает ни одна история

**⚠️ CRITICAL**: работа над историями начинается только после этой фазы

### Контент: формат, проверка, сборка, пилот

- [X] T010 Описать схему контента на zod в `src/shared/content/schema.ts` и типы в `src/shared/content/types.ts` строго по data-model.md: Stage.id, Stage.title, Stage.summary, Stage.gate.coreShare, Stage.gate.minIntervalDays, Stage.gate.controlTaskId; Topic.id, Topic.stage, Topic.order, Topic.title, Topic.benefit, Topic.items; Item.id, Item.kind, Item.form, Item.variants, Item.cefr, Item.group, Item.why, Item.rule, Item.cues, Item.clozes, Item.situations, Item.transforms, Item.own, Item.examples, Item.mistake, Item.errorKind; SpeakingTask.id, SpeakingTask.stage, SpeakingTask.format, SpeakingTask.topic, SpeakingTask.prompt, SpeakingTask.seconds, SpeakingTask.model, SpeakingTask.keyPhrases, SpeakingTask.checklist
- [X] T011 Написать `scripts/content-check.ts`: загрузка `content/**`, проверка схемой из T010 и проверки 1–10 из contracts/content-schema.md (уникальность и стабильность `Item.id`, двуязычность, количества, `___`, вхождение `Item.form`/`Item.variants` в `answer`/`model`, пределы длины, `Item.kind = mistake` ⇔ `Item.mistake` + `Item.errorKind`, правило для `Item.group = recognition`, ссылки `SpeakingTask.keyPhrases` и `Stage.gate.controlTaskId`), ошибки с файлом, `id` и путём к полю; итоговый отчёт по объёму
- [X] T012 [P] Написать фикстуры и тесты проверки контента `tests/unit/content-check.test.ts` + `tests/fixtures/content/**`: корректный набор проходит; пропущенный `ru`, дубль `id`, `clozes[].text` без `___`, `answer` без формы, `mistake` без `errorKind`, битая ссылка `keyPhrases` — падают с понятной ошибкой
- [X] T013 Написать `scripts/content-build.ts` (research.md R7): после проверки собирает `public/content/manifest.<hash>.json` (этапы, темы, краткий индекс выражений: `Item.id`, тема, `Topic.stage`, `Item.group`, `Item.why`, `Item.kind`) и `public/content/topics/<id>.<hash>.json`, задания на говорение, индекс для Worker'а `src/worker/generated/content-index.json` (`id → stage, group, kind, topic`) и `contentVersion`
- [X] T014 [P] Создать `content/README.md` (как писать и проверять контент, ссылка на contracts/content-schema.md), `content/CREDITS.md` (NGSL-Spoken CC BY-SA 4.0, PHaVE, PHRASE List как ориентир) и `content/stages.json` с этапами 1 и 2, порогом 0.8 / 21 день и `controlTaskId` контрольного задания этапа 1
- [X] T015 Написать пилот этапа 1 — 5 тем в `content/topics/1/`: `010-small-talk-basics.json`, `020-reactions-and-agreement.json`, `030-asking-to-repeat-and-clarify.json` (язык выживания на собеседовании), `040-opinions-basics.json`, `050-spoken-linkers.json`; по 12–20 выражений, у каждого 2–3 `Item.cues`, 2–3 `Item.clozes`, 2–3 `Item.examples`, ситуации и `Item.own`; американский английский, тексты собственные
- [X] T016 [P] Написать пилот говорения `content/speaking/1.json`: 3 монолога `monologue_321`, 5 вопросов `timed_question`, контрольное задание `stage_control` (монолог по 2 минуты на 5 бытовых тем) с `SpeakingTask.model`, `SpeakingTask.keyPhrases`, `SpeakingTask.checklist`; `npm run content:check` проходит

**Checkpoint (ворота «пилот контента проверен»)**: владелец читает пилот и подтверждает естественность английского до
массового контента (T088–T096).

### Общая логика повторов (`src/shared`)

- [X] T017 [P] Реализовать `src/shared/plan/day.ts`: `dayKey(now, tzOffset)` с границей 04:00 по времени устройства (research.md R9; data-model.md: answer_event.day_key) и тесты `tests/unit/day.test.ts` (полночь, 03:59/04:00, смена часового пояса)
- [X] T018 [P] Реализовать `src/shared/srs/scheduler.ts` по research.md R3: три `DefaultScheduler` ts-fsrs 6 (`desiredRetention` 0.93 / 0.90 / 0.85 для `Item.group` core / active / familiar, `enableFuzz: true`), ленивая инициализация один раз на модуль, `cardId = subjectId`, функция вероятности вспомнить; `recognition` не планируется (FR-013)
- [X] T019 [P] Описать события журнала в `src/shared/events.ts`: типы и zod-проверка полей data-model.md answer_event.id, answer_event.subject_id, answer_event.kind, answer_event.exercise, answer_event.rating, answer_event.error_kind, answer_event.answered_at, answer_event.day_key, answer_event.active_ms, answer_event.session_id, answer_event.portion_no, answer_event.device; правила пачки из contracts/api.md (`POST /api/events`): 1–50 событий, обязательность `rating` и `errorKind` по `kind`, окно `answeredAt` −60 дней … +5 минут
- [X] T020 Реализовать `src/shared/srs/rungs.ts`: правило ступени data-model.md memory_state.rung (оценка 1 — `max(1, rung − 1)`; успех — ступень по интервалу < 7 / 7–20 / ≥ 21 дней, не выше `rung + 1`)
- [X] T021 Реализовать чистую функцию `src/shared/srs/apply-event.ts` `(state | null, event, item) → state` для всех `answer_event.kind` из таблицы data-model.md и переходов data-model.md memory_state.mode; поля memory_state.due, memory_state.card, memory_state.scheduled_days, memory_state.reps, memory_state.lapses, memory_state.last_review, memory_state.last_answered_at, memory_state.variant_cursor; `known_pending` = +28 дней без карточки; `postpone` = `suspended` на 30 дней; `relearn` = новая карточка, `rung = 1`, `variant_cursor + 1`; `other_error` и `entry_check` состояние предмета не меняют
- [X] T022 Реализовать `src/shared/srs/replay.ts`: пересборка состояния предмета из его событий по `answer_event.answered_at` (тот же результат, что последовательное применение T021)
- [X] T023 Написать `tests/unit/srs.test.ts`: все переходы `mode`, ступени, «Не вспомнил» опускает ступень, `known_pending` → `known_check` ≥ 3 / 1–2, `relearn`, `postpone`, детерминизм (одинаковый результат при двух вызовах), пересборка не по порядку = по порядку

### База и вход

- [X] T024 Получить схему Better Auth командой `npx auth@latest generate` для временной SQLite-конфигурации (`scripts/auth-schema.config.ts`, не используется в рантайме) и сохранить как `migrations/0001_auth.sql` (таблицы `user`, `session`, `account`, `verification`; research.md R2)
- [X] T025 Написать `migrations/0002_app.sql` по data-model.md: app_setting.key, app_setting.value (по умолчанию `registration_open = '1'`); learner.user_id (каскадное удаление), learner.first_day, learner.current_stage, learner.voice_uri, learner.autoplay, learner.updated_at; answer_event.* с индексами `(user_id, subject_id, answered_at)` и `(user_id, day_key)` и answer_event.received_at; memory_state.user_id + memory_state.subject_id (составной PK), memory_state.mode, memory_state.rung, memory_state.due, memory_state.card, memory_state.scheduled_days, memory_state.reps, memory_state.lapses, memory_state.last_review, memory_state.last_answered_at, memory_state.variant_cursor, индекс `(user_id, due)`; study_day.user_id + study_day.day_key, study_day.portions, study_day.active_seconds, study_day.reviews, study_day.news, study_day.speaking, study_day.recommended_portions, study_day.minimal; problem_report.id, problem_report.user_id, problem_report.subject_id, problem_report.kind, problem_report.comment, problem_report.status, problem_report.created_at; CHECK-ограничения для перечислений
- [X] T026 Описать окружение `src/worker/env.ts` (DB, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAILS`, `DEV_LOGIN`) и Better Auth в `src/worker/auth.ts` по research.md R2: фабрика на запрос, `database: env.DB`, Google, `session.cookieCache` 300 с, `advanced.ipAddress.ipAddressHeaders: ['cf-connecting-ip']`, `databaseHooks.user.create.before` — отказ `APIError`, если app_setting.value для `registration_open` = `'0'` и email не в `ADMIN_EMAILS`; `databaseHooks.user.create.after` — строка learner.user_id
- [X] T027 Подключить `/api/auth/*` в `src/worker/index.ts`, написать `src/worker/middleware/session.ts` (сессия в контекст, иначе `401`) и `src/worker/middleware/admin.ts` (роль администратора — email в `ADMIN_EMAILS`, иначе `403`); редирект закрытой регистрации на `/login?error=registration_closed`
- [X] T028 [P] Реализовать `src/worker/routes/dev.ts` `POST /api/dev/login` по contracts/api.md: работает только при `DEV_LOGIN=1` и хосте `localhost`, иначе `404`
- [X] T029 Написать `tests/worker/auth.test.ts`: `401` без сессии, `403` для ученика на `/api/admin/*`, dev-вход только при включённом флаге и `localhost`, хук закрытой регистрации отказывает новому email и пропускает email из `ADMIN_EMAILS`

### Клиентская основа

- [X] T030 Добавить в дизайн-систему кнопку входа через Google `ds-btn--google` (токены → `design-system/components.css` → витрина `design-system/preview.html` → `design-system/README.md`, версия дизайн-системы 1.1.0)
- [X] T031 Реализовать `src/client/api/client.ts` (fetch с обработкой `{ error, message }`), `src/client/api/auth.ts` (`createAuthClient` из `better-auth/client`), роутер `preact-iso` в `src/client/app.tsx` с защитой маршрутов и экран `src/client/screens/Login.tsx` (вход Google, сообщение `registration_closed`)

**Checkpoint**: каркас выкатывается, вход работает, контент пилота собирается, логика повторов покрыта тестами

---

## Phase 3: User Story 1 — Ежедневное устное занятие (Priority: P1) 🎯 MVP

**Goal**: вход → занятие порциями (разминка → повторения → новые выражения темы) → оценка → итог со следующим
занятием

**Independent Test**: новый пользователь проходит порцию с новыми выражениями, на следующий день (подмена времени)
получает их в повторениях, в итоге видит дату и объём следующего занятия

### Tests for User Story 1

- [X] T032 [P] [US1] Написать `tests/worker/events.test.ts`: идемпотентность по answer_event.id, событие не по порядку пересобирает состояние, `rejected` для неизвестного `subjectId` и неверного `rating`, пачка > 50 — `400`, обновление study_day и learner.first_day
- [X] T033 [P] [US1] Написать `tests/worker/state.test.ts`: `GET /api/state` возвращает только свои данные, `days` за 28 дней, `contentVersion`
- [X] T034 [P] [US1] Написать `tests/unit/queue.test.ts`: порядок разминка → просроченное ядро → остальные повторы → новые одной темы; «Не вспомнил» возвращает выражение в этой же порции ступенью ниже; разные варианты подсказок по memory_state.variant_cursor (FR-017); `recognition` не попадает в задания

### Implementation for User Story 1

- [X] T035 [P] [US1] Написать запросы D1 в `src/worker/db/state.ts` и `src/worker/db/events.ts`: чтение состояний и событий по списку `subjectId` (не больше 100 параметров на запрос), вставка `INSERT OR IGNORE`, upsert memory_state, upsert study_day — запись одним `batch()` (research.md R4)
- [X] T036 [US1] Реализовать `GET /api/state` в `src/worker/routes/state.ts` по contracts/api.md: learner.first_day, learner.current_stage, learner.voice_uri, learner.autoplay, все memory_state, study_day за 28 дней, `contentVersion`, `serverTime`
- [X] T037 [US1] Реализовать `POST /api/events` в `src/worker/routes/events.ts` по contracts/api.md: проверка T019, отказ для неизвестного answer_event.subject_id по индексу контента, применение T021 или пересборка T022 (если answer_event.answered_at < memory_state.last_answered_at), study_day.portions как число пар (`session_id`, `portion_no`), study_day.active_seconds, study_day.reviews / study_day.news, learner.first_day при первом событии; не больше 5 обращений к D1
- [X] T038 [P] [US1] Реализовать выбор упражнения `src/shared/content/exercise.ts`: по memory_state.rung — знакомство (`shadow`, `cue`), закрепление (`cue`, `cloze`), перенос (`situation`, `transform`), свободное (`own`); `Item.kind = mistake` → `fix`; вариант по memory_state.variant_cursor (FR-015, FR-017)
- [X] T039 [US1] Реализовать сборщик занятия `src/shared/plan/queue.ts`: разминка (3–5 знакомых фраз повтором за диктором), повторы по сроку (просроченное ядро первым по вероятности вспомнить), новые выражения одной темы по `Topic.order` (8 в день до калибровки), нарезка на порции ~6 минут по оценке длительности (research.md R9), повторный показ после оценки 1 в той же порции
- [X] T040 [P] [US1] Реализовать загрузку контента `src/client/content/loader.ts`: манифест и файлы тем по `contentVersion`, кеш в памяти и IndexedDB, предзагрузка текстов всей порции перед её началом
- [X] T041 [P] [US1] Реализовать озвучку `src/client/speech/voices.ts` и `src/client/speech/speak.ts` по research.md R10: только en-US с нормализацией, отбрасывание некорректных имён, ранжирование предпочтительных голосов, первый `speak()` по нажатию, сторож `cancel()` + один повтор, состояние «голоса нет»
- [X] T042 [US1] Реализовать очередь ответов `src/client/offline/outbox.ts` (idb-keyval: добавить, взять пачку ≤ 50, удалить по `accepted`/`duplicates`/`rejected`) и `src/client/offline/sync.ts` (отправка после каждого ответа и при старте; ответ сервера обновляет локальные состояния)
- [X] T043 [US1] Реализовать движок занятия `src/client/session/engine.ts` на сигналах: текущее задание, «Показать ответ», оценка → событие answer_event с answer_event.active_ms (паузы дольше 2 минут не считаются, FR-027), локальное применение T021 для решений внутри порции, конец порции, «Ещё порцию?»
- [X] T044 [P] [US1] Реализовать клавиатуру `src/client/session/keyboard.ts` по research.md R11: `Digit1–4`/`Numpad1–4` без модификаторов — оценка, пробел/Enter — «Показать ответ»
- [X] T045 [US1] Сделать экран занятия `src/client/screens/Session.tsx` из `ds-exercise`, `ds-rating`, `ds-audio-btn`, `ds-toggle`, `ds-rule`, `ds-progress`, `ds-portions`: подсказка на английском, «По-русски», эталон текстом и голосом с повтором, 4 кнопки оценки с памяткой, метка `Item.why`
- [X] T046 [US1] Сделать экран итога `src/client/screens/Summary.tsx` (`ds-next`, `ds-list`): трудные выражения, дата и примерный объём следующего занятия (FR-030)
- [X] T047 [US1] Сделать начальный главный экран `src/client/screens/Home.tsx`: кнопка «Начать занятие» и строка «Следующее занятие» (расширяется в US2)
- [X] T048 [US1] Написать сквозной тест `tests/e2e/session.spec.ts`: dev-вход, порция с новыми выражениями, «По-русски», «Показать ответ», оценки клавишами (Chromium) и нажатиями (WebKit iPhone), итог с датой следующего занятия

**Checkpoint**: История 1 работает самостоятельно — это MVP

---

## Phase 4: User Story 2 — Когда заниматься и сколько (Priority: P1)

**Goal**: главный экран всегда отвечает «когда прийти снова» и показывает нагрузку недели, объём на сегодня и долю
ядра этапа

**Independent Test**: после занятия — дата, повторы и минуты следующего занятия; график недели совпадает со сроками;
ответ «когда прийти» есть в любом состоянии

- [X] T049 [P] [US2] Написать `tests/unit/home.test.ts`: новый аккаунт, всё сделано на сегодня, долг, пройденный контент — в каждом есть «следующее занятие» (SC-005); нагрузка на 7 дней = число сроков по дням; доля ядра этапа по правилу «держится в памяти» из data-model.md (memory_state.mode, memory_state.scheduled_days)
- [X] T050 [US2] Реализовать `src/shared/plan/home.ts`: следующее занятие (сегодня / завтра / дата, повторы, минуты), нагрузка на 7 дней по memory_state.due и study_day, объём на сегодня (рекомендация, минимум, сделано), текущий этап по learner.current_stage и доля его ядра (FR-028, FR-029, FR-034)
- [X] T051 [P] [US2] Добавить в дизайн-систему нагрузку недели `ds-week` (столбики по 7 дням с подписями; токены → `design-system/components.css` → `design-system/preview.html` → `design-system/README.md`)
- [X] T052 [US2] Расширить `src/client/screens/Home.tsx`: блоки «Следующее занятие», «Сегодня», `ds-week`, этап и доля ядра (`ds-progress`), состояние «на сегодня всё»

**Checkpoint**: истории 1 и 2 работают вместе и по отдельности

---

## Phase 5: User Story 3 — Не тратить время на известное (Priority: P2)

**Goal**: проверка темы, «Я это знаю», «Другая ошибка», метки «зачем» и польза темы, выход из «трудных» выражений

**Independent Test**: проверка на «Легко» убирает тему; «Я это знаю» убирает выражение на 4 недели; «Другая ошибка»
не меняет срок текущего выражения

- [X] T053 [P] [US3] Написать `tests/unit/entry-check.test.ts` и `tests/unit/other-error.test.ts`: 5 заданий перед темой; все «Легко» → `topic_known`; иначе выражения с «Легко» → `known`; выбор упражнения на answer_event.error_kind (research.md R8); `other` не добавляет упражнений
- [X] T054 [P] [US3] Дописать `tests/worker/events.test.ts` сценариями `topic_known`, `known`, `known_check`, `other_error` (memory_state текущего выражения не меняется — SC-007), `relearn`, `postpone`
- [X] T055 [US3] Реализовать проверку темы `src/shared/plan/entry-check.ts` и встроить её в `src/shared/plan/queue.ts` перед первой новой порцией темы (FR-019)
- [X] T056 [US3] Реализовать `src/shared/plan/other-error.ts` (выбор невведённого или самого давнего выражения `Item.kind = mistake` с нужным `Item.errorKind`) и постановку его в очередь текущего занятия
- [X] T057 [US3] Добавить в `src/shared/plan/queue.ts` контрольные проверки `known_pending` по сроку (`known_check`) и предложение после 6 оценок 1 по memory_state.lapses (FR-021)
- [X] T058 [US3] Добавить в `src/client/screens/Session.tsx` кнопки «Я это знаю» и «Другая ошибка» (лист `ds-sheet` + `ds-list` с видами ошибок), экран проверки темы со строкой `Topic.benefit` и диалог «выучить заново / отложить» для трудных выражений

**Checkpoint**: история 3 проверяется отдельно

---

## Phase 6: User Story 4 — Объём по реальным силам (Priority: P2)

**Goal**: калибровка 14 дней, рекомендация объёма, минимальный день, распределение долга

**Independent Test**: в первые 14 дней рекомендации нет; с 15-го дня она в пределах одной порции от факта; после
7 дней перерыва объём дня ≤ рекомендации

- [X] T059 [P] [US4] Написать `tests/unit/volume.test.ts` с подменой времени: калибровка по learner.first_day, начальная рекомендация — медиана порций, ±1 порция по доле выполненных дней (≥ 70% / < 50%), границы 2–12, новые в день, долг распределяется и новые ждут (SC-008, SC-009)
- [X] T060 [US4] Реализовать `src/shared/plan/volume.ts` по research.md R9: калибровка, рекомендация из study_day.portions и study_day.recommended_portions, минимальный день, число новых, ёмкость дня и распределение долга; подключить к `src/shared/plan/queue.ts` и `src/shared/plan/home.ts`
- [X] T061 [US4] В `src/worker/routes/events.ts` записывать study_day.recommended_portions с первым событием дня и обрабатывать `day_minimal` (study_day.minimal = 1)
- [X] T062 [US4] В клиенте: метка «Калибровка: день N из 14» (`ds-card--accent`) и «Ещё порцию?» в `src/client/screens/Session.tsx`, кнопка «Минимальный день» и рекомендация на `src/client/screens/Home.tsx`

**Checkpoint**: история 4 проверяется отдельно

---

## Phase 7: User Story 5 — iPhone, Android и Windows, в том числе без сети (Priority: P2)

**Goal**: установка на три платформы, общий прогресс, порция доживает без сети, выбор голоса

**Independent Test**: одна и та же порция на трёх платформах; при отключённой сети порция заканчивается, после
возврата сети ответы видны на другом устройстве

- [X] T063 [P] [US5] Написать `tests/e2e/offline.spec.ts`: сеть отключается посреди порции (`context.setOffline`), порция заканчивается, видна метка неотправленных ответов, после возврата сети очередь пуста и на сервере нет дублей (SC-004)
- [X] T064 [P] [US5] Создать иконки приложения: исходник `public/icons/icon.svg` и скрипт `scripts/make-icons.ts` (рендер PNG 180/192/512 и maskable через Playwright) → `public/icons/*.png`
- [X] T065 [P] [US5] Создать `public/manifest.webmanifest`: `id`, `start_url: /`, `display: standalone`, `name`/`short_name` по-русски, `theme_color`/`background_color` из токенов, иконки из T064
- [X] T066 [US5] Написать `public/sw.js` по research.md R5 (навигация — сеть с откатом на кеш `index.html`; `/assets/*` и `/content/*` — кеш; `/api/*` не перехватывается) и регистрацию в `src/client/main.tsx`
- [X] T067 [US5] Расширить `src/client/offline/sync.ts`: отправка на `online`, на `visibilitychange` → видимая, `navigator.storage.persist()` при первом запуске, обработка `QuotaExceededError`; обновление состояния с сервера при возврате на экран (общий прогресс устройств)
- [X] T068 [P] [US5] Добавить в дизайн-систему метку неотправленных ответов `ds-sync`, выбор из списка `ds-select` (токены → `design-system/components.css` → `design-system/preview.html` → `design-system/README.md`)
- [X] T069 [US5] Показать `ds-sync` в шапке занятия и главного экрана; предупреждение при выходе из аккаунта с неотправленными ответами в `src/client/app.tsx`
- [X] T070 [US5] Реализовать `PUT /api/me/settings` в `src/worker/routes/me.ts` (learner.voice_uri, learner.autoplay) и экран `src/client/screens/Settings.tsx`: выбор голоса из доступных en-US с пробным прослушиванием, автопроигрывание эталона, подсказка, как установить голос (FR-039)

**Checkpoint**: история 5 проверяется отдельно (без ручной проверки на устройствах — она в Phase 11)

---

## Phase 8: User Story 6 — Говорение и переход на следующий этап (Priority: P3)

**Goal**: монолог 3/2/1 и вопрос с таймером в конце занятия, интервалы для говорения, контрольное задание и этап 2

**Independent Test**: говорение появляется в занятии и возвращается позже; при пороге ядра доступно контрольное
задание; после него текущий этап — 2

- [X] T071 [P] [US6] Написать `tests/unit/stage.test.ts`: доля ядра и порог Stage.gate.coreShare / Stage.gate.minIntervalDays, контрольное задание недоступно ниже порога, смесь новых 80/20 и откат на текущий этап, если следующего нет в контенте (FR-032, FR-033)
- [X] T072 [P] [US6] Добавить в дизайн-систему чек-лист `ds-checklist` (токены → `design-system/components.css` → `design-system/preview.html` → `design-system/README.md`)
- [X] T073 [US6] Реализовать `src/shared/plan/stage.ts` (прогресс этапа, доступность контрольного задания, текущий этап из learner.current_stage) и смесь 80/20 новых в `src/shared/plan/queue.ts`; говорение в конце занятия по сроку (SpeakingTask с удержанием 0.90)
- [X] T074 [US6] В `src/shared/srs/apply-event.ts` и `src/worker/routes/events.ts` обработать `speaking` и `stage_control` (пройдено → learner.current_stage + 1) с тестами в `tests/worker/events.test.ts`
- [X] T075 [US6] Сделать `src/client/screens/Speaking.tsx`: монолог 3/2/1 (`ds-timer`, три подхода по SpeakingTask.seconds), вопрос с таймером, образец SpeakingTask.model, опорные выражения SpeakingTask.keyPhrases, `ds-checklist` по SpeakingTask.checklist, самооценка
- [X] T076 [US6] Сделать `src/client/screens/Stage.tsx`: доля ядра и сколько осталось до порога, запуск контрольного задания (5 тем по 2 минуты), результат

**Checkpoint**: история 6 проверяется отдельно

---

## Phase 9: User Story 7 — Контент и его обслуживание (Priority: P3)

**Goal**: первая партия с запасом (этапы 1–2, ≥ 1 400 выражений), предупреждение о запасе, «Сообщить о проблеме»,
администратор

**Independent Test**: проверка контента проходит и ловит испорченный элемент; при малом запасе есть предупреждение;
сообщение о проблеме видно администратору; закрытая регистрация не пускает новых

### Обслуживание

- [X] T077 [P] [US7] Написать `tests/worker/admin.test.ts` и `tests/worker/reports.test.ts`: `POST /api/reports` идемпотентен по problem_report.id, problem_report.comment ≤ 500, список администратора без problem_report.user_id, смена problem_report.status, переключение регистрации, `runway`
- [X] T078 [P] [US7] Написать `tests/unit/runway.test.ts`: запас = невведённые выражения открытых этапов ÷ средние новые в день за 14 дней; предупреждение при < 14 днях
- [X] T079 [US7] Реализовать `src/shared/plan/runway.ts` и предупреждение на `src/client/screens/Home.tsx` (`ds-card--accent`); пустой запас — «ждём новую партию»
- [X] T080 [US7] Реализовать `POST /api/reports` в `src/worker/routes/reports.ts` (problem_report.kind, problem_report.comment, problem_report.status = `open`)
- [X] T081 [P] [US7] Добавить в дизайн-систему многострочное поле `ds-textarea` (токены → `design-system/components.css` → `design-system/preview.html` → `design-system/README.md`)
- [X] T082 [US7] Добавить кнопку «Сообщить о проблеме» в `src/client/screens/Session.tsx`: лист с видами проблемы и необязательным комментарием, отправка через очередь (работает без сети)
- [X] T083 [US7] Реализовать `src/worker/routes/admin.ts` по contracts/api.md: список сообщений без данных автора, смена статуса, `GET/PUT /api/admin/settings` (app_setting.value для `registration_open`), `GET /api/admin/runway`
- [X] T084 [US7] Сделать экран `src/client/screens/Admin.tsx`: сообщения о проблемах с переходом к элементу, переключатель регистрации, наименьший запас контента; пункт меню только для администратора

### Первая партия контента (после ворот «пилот контента проверен»)

- [X] T085 [P] [US7] Этап 1, базовые времена и вопросы в устной речи: 5–6 тем в `content/topics/1/060…110-*.json` (Present Simple и Continuous в шаблонах, Past Simple для историй, Present Perfect опыта, планы и будущее, порядок слов в вопросах)
- [X] T086 [P] [US7] Этап 1, просьбы, предложения, планы, благодарность и извинения, время и частота: 5–6 тем в `content/topics/1/120…170-*.json`
- [X] T087 [P] [US7] Этап 1, 50 самых частых фразовых глаголов по PHaVE: 4–5 тем в `content/topics/1/180…220-*.json`
- [X] T088 [P] [US7] Этап 1, типичные ошибки русскоговорящих (`Item.kind = mistake` с `Item.errorKind` по всем пяти видам): 4–5 тем в `content/topics/1/230…270-*.json`
- [X] T089 [P] [US7] Этап 1, рассказ о себе и язык выживания на собеседовании Android-разработчика (уточнить, переспросить, взять паузу, признать «не знаю», фразы видеозвонка): 3–4 темы в `content/topics/1/280…310-*.json`; добить объём этапа 1 до 400–600 выражений
- [X] T090 [P] [US7] Этап 2, мнение и аргументы, вежливое несогласие, рассказ историй: 6–8 тем в `content/topics/2/010…080-*.json`
- [X] T091 [P] [US7] Этап 2, условные 1–2 и модальные глаголы в шаблонах, проблемы и решения, сравнение: 6–8 тем в `content/topics/2/090…160-*.json`
- [X] T092 [P] [US7] Этап 2, рабочие коллокации, встречи и созвоны, обратная связь и конфликты, числа и тренды: 7–9 тем в `content/topics/2/170…250-*.json`
- [X] T093 [P] [US7] Этап 2, IT- и Android-беседа (компромиссы, архитектура, рассуждение вслух, код-ревью), связки STAR, HR-часть: 7–9 тем в `content/topics/2/260…340-*.json`
- [X] T094 [P] [US7] Этап 2, массовые темы (работа, деньги, здоровье, путешествия, технологии, общество) и частотные идиомы: 8–10 тем в `content/topics/2/350…440-*.json`
- [X] T095 [P] [US7] Этап 2, фразовые глаголы 51–150 по PHaVE: 6–8 тем в `content/topics/2/450…520-*.json`; добить объём этапа 2 до 1 000–1 500 выражений
- [X] T096 [P] [US7] Говорение: добить `content/speaking/1.json` до ~20 монологов и ~30 вопросов, создать `content/speaking/2.json` (~30 монологов, ~50 вопросов, в том числе вопросы собеседования Android-разработчика)
- [X] T097 [US7] Прогнать `npm run content:check`: ошибок нет, ≥ 1 400 выражений, у каждого ≥ 2 подсказок и ≥ 2 примеров (SC-010), запас ≥ 20 недель при 10 новых в день (SC-011); отчёт объёма записать в `content/README.md`

**Checkpoint**: история 7 проверяется отдельно

---

## Phase 10: User Story 8 — Мои данные (Priority: P3)

**Goal**: выгрузка и удаление своих данных

**Independent Test**: выгрузка содержит все ответы; после удаления вход начинается с пустого прогресса

- [X] T098 [P] [US8] Написать `tests/worker/me.test.ts`: выгрузка содержит learner, answer_event, study_day, problem_report только своего пользователя; удаление без `{ confirm: "DELETE" }` — `400`; после удаления строк пользователя нет ни в одной таблице
- [X] T099 [US8] Реализовать `GET /api/me/export` и `DELETE /api/me` в `src/worker/routes/me.ts` по contracts/api.md (удаление одной пачкой `batch()` по всем таблицам data-model.md, затем `user`, сброс cookie)
- [X] T100 [US8] Сделать экран `src/client/screens/Me.tsx`: выгрузка файлом, удаление с подтверждением (`ds-sheet`), выход из аккаунта

**Checkpoint**: все истории работают

---

## Phase 11: Polish & Cross-Cutting Concerns

**Purpose**: безопасность, производительность, документация, выкат и ручная проверка

- [X] T101 [P] Добавить заголовки безопасности в `src/worker/index.ts` (CSP только `self` + Google для входа, `X-Content-Type-Options`, `Referrer-Policy`) и тест `tests/worker/headers.test.ts`
- [X] T102 [P] Проверить размер клиента (`npm run build`): начальная загрузка без контента тем ≤ 150 КБ gzip; записать в `CHANGELOG.md`
- [X] T103 [P] Проверить контраст и зоны нажатия всех новых элементов дизайн-системы в обеих темах (SC-014) скриншотами витрины `design-system/preview.html` на ширине 390 и 1280
- [X] T104 Обновить `README.md` (что это, локальный запуск, тесты, выкат, как пользоваться) и `CLAUDE.md` (команды проекта, структура `src/`)
- [X] T105 Прогнать `npm test` и `npm run test:e2e`, всё зелёное; закрыть `CHANGELOG.md` версией `0.1.0`
- [X] T106 Подготовить владельцу инструкцию по OAuth-клиенту Google и секретам (по quickstart.md); секреты вводит владелец командой `npx wrangler secret put`
- [X] T107 Создать базу `npx wrangler d1 create english-coach` в аккаунте владельца (выбрать нужный `account_id` по `npx wrangler whoami`), вписать id в `wrangler.jsonc`, применить миграции `--remote`, выкатить `npm run deploy`, проверить `GET /api/health` на workers.dev
- [X] T108 Проверить CPU колбэка Google и `POST /api/events` через `npx wrangler tail` (< 10 мс; research.md R2, R4). Замер 2026-12-28 по журналу Workers Observability за 25–27 декабря (98 запросов): **в 10 мс не укладывается**. `POST /api/events` — 12–23 мс, медиана 15,5 (16 из 16 выше лимита); успешный колбэк Google — 38 и 40 мс; `GET /api/me` с сессией — 13 мс, первый после долгой паузы — 64–81 мс. Cloudflare ни одного запроса не оборвал. Что делать — T111
- [ ] T109 Ручная проверка владельцем по quickstart.md, сценарии 9–11 и 16: iPhone (Safari и экран «Домой» — вход Google, озвучка, безопасные зоны, без сети), Android Chrome, Windows Edge; найденные проблемы — новыми задачами в этот файл
- [X] T110 Подключить Workers Builds к репозиторию GitHub (панель Cloudflare: сборка `npm run build:ci`, выкат `npx wrangler deploy`) — по `docs/setup.md`, выполняет владелец. Подготовлено 2026-12-28: `build:ci` (тесты и сборка), `.nvmrc`. Подключено 2026-12-28: пуш в `main` сам собрал и выкатил новую версию за 1,5 минуты, секреты на месте
- [X] T111 *Решение владельца — делать (2026-12-28).* Отключить проверку структуры таблиц Better Auth при каждом запросе: `advanced.database.validateSchema: false` в `src/worker/auth.ts`. Сейчас это 12 лишних запросов к D1 на обращение; `getSession` локально 5,2 мс с проверкой и 1,35 мс без неё; запрос без сессии на сайте — 3–7 мс CPU, первый после паузы — 12–28 мс при лимите 10 мс; запросы с сессией дороже (замер T108). О забытой миграции теперь предупреждает не библиотека, а `tests/worker/auth.test.ts`. Выкачено 2026-12-28; пробный замер без сессии: `GET /api/state` на прогретом сервере — 1–2 мс CPU вместо 3–6, ответ за 3 мс вместо 72 (медианы); первые запросы после выката — по-прежнему 11–29 мс
- [X] T113 Повторить замер T108 после следующего занятия владельца: `POST /api/events` (было 12–23 мс, медиана 15,5), `GET /api/me` с сессией, колбэк Google. Если `POST /api/events` выше 10 мс — найти, что ещё облегчить. Замер 2026-12-28 (одна порция, 8 отправок): `POST /api/events` — 5–12 мс и дважды 30 мс, медиана 10,5; выше лимита 4 из 8 (было 16 из 16); ответ за 137 мс вместо 406 (медианы); `GET /api/me` с сессией — 20 мс (один запрос). Обрывов нет. Колбэк Google не замерен: входа не было. Главный остаток — первый запрос на «остывшем» сервере: локально первая сборка Better Auth занимает около 30 мс, следующие — около 1 мс, на готовом экземпляре — 0,02 мс. Что делать — T116
- [X] T112 *Решение владельца — делать (2026-12-28).* Добирать минимальный день новыми выражениями до 10 минут, когда повторов мало. Меняет принцип IV Конституции («10 минут повторов самого важного») и FR-025: сначала поправить их, затем `planDay` и `start` в `src/client/session/engine.ts`. Сделано: новые добираются, пока занятие укладывается в 10 минут и в дневную норму; у нового ученика — 10 заданий проверки и 4 новых, около 9 минут
- [X] T114 *Замечание владельца (2026-12-28).* У повтора за диктором непонятно, что оценивать: пояснение над кнопками, свои подписи оценок и кнопка «Повторил вслух» в `src/client/ui/Exercise.tsx` и `src/client/ui/labels.ts` (FR-009); расчёт сроков не менялся
- [X] T115 *Замечание владельца (2026-12-28).* Инструкция «Listen and repeat…» читается как часть задания: постоянные инструкции (`shadow`, `cloze`, `fix`) — подписью `ds-eyebrow`; название повтора за диктором — «Repeat after the speaker» (FR-007)
- [X] T116 *Решение владельца — делать, если проверка пройдёт (2026-12-28).* Не собирать Better Auth заново на каждый запрос: один экземпляр на запущенный сервер и, если Workers это позволяет, прогрев при запуске, до первого запроса. Меняет решение R2 («фабрика на запрос»): сначала проверить, что общий экземпляр безопасен при одновременных запросах, затем повторить замер, включая колбэк Google. Проверено на собранном Worker'е: экземпляр собирается один раз, до первого запроса; 4776 параллельных запросов от 20 пользователей — ни одного чужого ответа; без секретов сервер запускается. Выкачено 2026-12-28; пробный замер без сессии сразу после выката: выше 10 мс 1 запрос из 24, максимум 11 мс (после T111 — 12 из 27, максимум 29 мс); начало входа через Google — 13 мс
- [X] T117 Замерить после следующего занятия и нового входа владельца: `POST /api/events` (было 5–30 мс, медиана 10,5), `GET /api/me` с сессией после долгой паузы (было 64–81 мс), колбэк Google (было 38–40 мс). Замер 2026-12-28 (42 запроса владельца, обрывов и ошибок нет): `POST /api/events` вечером — 13 отправок, 5–31 мс, медиана 8, выше 10 мс — две, первая в занятии и первая после паузы 13 минут; ночью, между выкатами, — 11 отправок, 7–39 мс, медиана 23. `GET /api/me` после паузы 18 часов — 33 мс CPU, ответ за 288 мс (было 64–81 мс CPU). Выход — 26 мс, начало входа — 11 мс, колбэк Google — 37 мс CPU, ответ за 688 мс (было 38–40 мс CPU)
- [X] T118 *Решение владельца — исправить (2026-12-28).* Отправка ответов после возврата сети: `tests/e2e/offline.spec.ts` в WebKit изредка падает (1 из 24, и на прежнем коде) — «Не отправлено: 3» не уходит за 10 с. Вероятная причина: сеть пропала во время отправки, `flush()` в `src/client/offline/sync.ts` на событие `online` возвращает прежнюю зависшую отправку, новой попытки нет до следующего ответа или возврата на экран. Ответы не теряются. Сделано: зависший запрос прерывается (`online`, возврат на экран, 20 с), неудачный повторяется через 5 с; два новых теста падали на прежнем коде; исходный тест — 48 из 48
- [X] T119 *Решение владельца — делать (2026-12-28).* Раскладка для компьютера от 1024 точек: занятие и главный экран — до 60rem, порция и тема в один ряд, кнопки оценки видны при высоте 640; «Закончить на сегодня» закреплена внизу (`ds-dock`) на всех устройствах (FR-038, принцип VII, дизайн-система 1.7.0)
- [X] T120 *Решение владельца (2026-12-28).* В говорении убрать четыре кнопки оценки: ученик отмечает пункты чек-листа и нажимает «Далее», оценку 1–4 считает `checklistRating` в `src/shared/plan/speaking.ts` (FR-031, принцип I). Проверка контента требует не меньше трёх пунктов; у контрольного задания этапа остаются «Пройдено» и «Пока не получилось»
- [X] T121 *Решение владельца — делать (2026-12-28).* Открывать программу с копии прогресса на устройстве (`src/client/store/snapshot.ts`), в том числе без сети, и делать при открытии один запрос `GET /api/state` вместо двух (FR-037, принцип VII). Заодно: выход и смена ученика удаляют неотправленные ответы (раньше они ушли бы в следующий аккаунт), выход без связи сообщает об ошибке, а не притворяется выполненным, вместо вечной заставки и загрузки — сообщения; дневная норма новых учитывает неотправленные ответы. Тесты — `tests/e2e/open.spec.ts`; запуск без сети с service worker проверен на собранной версии
- [X] T122 *Решение владельца — исправить (2026-12-29).* Активное время говорения обрезалось до 2 минут: монолог 3/2/1 записывался как 2 минуты вместо 6 и больше, контрольное задание — как 0. Расчёт — `activeTime` в `src/shared/plan/session.ts`: круги засчитываются сверх допустимой паузы (FR-027). На рекомендацию объёма не влияло: она считается по порциям
- [X] T123 *Решение владельца — исправить (2026-12-29).* Контрольное задание последнего этапа (пробное собеседование) нельзя было открыть: экран этапа требовал, чтобы существовал следующий. Теперь оно открывается по порогу, а карточка на главном считает «до контрольного задания» (FR-032; `src/client/screens/Stage.tsx`, `tests/e2e/stage.spec.ts`)
- [X] T124 *Решение владельца — исправить (2026-12-29).* «Своё предложение» не показывало выражение, с которым надо составить фразу: 97% просьб его не называют, и оценивать было нечего. Теперь выражение на экране, а через раз на той же ступени приходит ситуация, где его надо вспомнить (FR-010, FR-015; `src/shared/content/exercise.ts`)
- [X] T125 *Решение владельца — исправить (2026-12-29).* Настройки советовали владельцу iPhone скачать голоса Ava и Zoe, но Safari скачанные голоса сайтам не отдаёт. Подсказка исправлена, в занятии вместо общего совета — ссылка на «Настройки» (FR-039, research.md R10). На iPhone не проверено — вместе с T109
- [X] T126 *Решение владельца — исправить (2026-12-29).* «Следующее занятие» обещало меньше минут, чем есть: без проверки темы, разминки и говорения, зато со всем долгом сразу. Теперь `nextSession` считает через `planDay` — тем же планировщиком, что собирает занятие (FR-028; `src/shared/plan/home.ts`)
- [X] T127 *Решение владельца — исправить (2026-12-29).* Подписи: «31 ответов» на главном экране (`src/client/ui/HomeBlocks.tsx`) и «Эти выражения вернутся раньше» под списком, где бывают и темы говорения (`src/client/screens/Summary.tsx`)
- [X] T128 *Решение владельца — исправить (2026-12-29).* Открытый во время выката сайт мог остаться пустым до следующей версии: на адрес нового скрипта прежняя версия отдавала страницу приложения с пометкой `immutable`, и та оставалась в кеше (замечено при проверке выката T127). `public/_headers` больше не помечает файлы неизменяемыми, `public/sw.js` не сохраняет страницу вместо файла и заменяет уже испорченную копию (Edge Cases, research R5)
- [X] T129 *Решение владельца — делать (2026-12-29).* Экраны под телефон: «Начать занятие» — внутри карточки «Следующее занятие» (была на 300 точек ниже экрана iPhone), шапка занятия — тонкие строки, описание темы — по кнопке «О теме», после «Показать ответ» экран сам подводит оценки, новое задание открывается с начала, в говорении чек-лист стоит выше образца, фраза повтора за диктором не дублируется (FR-009, FR-019, FR-031, FR-038; `src/client/ui/scroll.ts`, дизайн-система 1.8.0). На настоящем iPhone не проверено — вместе с T109
- [X] T130 *Решение владельца — делать (2026-12-29).* Подсказки простыми словами: названия упражнений, номер и смысл проверки темы, «Главные выражения выучены», остаток до рекомендации на день, обращение на «ты» (FR-019, FR-029, FR-038)
- [X] T131 *Решение владельца — делать (2026-12-29).* «Не отправлено» появляется, только когда отправка не удалась, а не мигает после каждого ответа (FR-037; `src/client/offline/sync.ts`)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)** — сразу.
- **Foundational (Phase 2)** — после Setup; блокирует все истории. Внутри: T010 → T011 → T013; T010 → T015/T016;
  T018–T020 → T021 → T022 → T023; T024–T025 → T026 → T027 → T029; T030 → T031.
- **US1 (Phase 3)** — после Foundational.
- **US2 (Phase 4)** — после US1 (расширяет главный экран T047).
- **US3, US4 (Phases 5–6)** — после US1; между собой независимы, но обе правят `src/shared/plan/queue.ts` и
  `src/client/screens/Session.tsx` — делать последовательно.
- **US5 (Phase 7)** — после US1; независима от US2–US4.
- **US6 (Phase 8)** — после US1 и US2 (доля ядра из `home.ts`).
- **US7 (Phase 9)** — обслуживание после US1 и US2; массовый контент T085–T096 — после ворот «пилот контента проверен»,
  параллельно с любыми историями (только файлы `content/`).
- **US8 (Phase 10)** — после Foundational и T070 (тот же файл `src/worker/routes/me.ts`).
- **Polish (Phase 11)** — после всех историй; T107 можно сделать раньше для промежуточных выкатов.

### User Story Dependencies

- US1 — нет зависимостей от других историй (MVP).
- US2 — опирается на US1 (данные занятий).
- US3, US4, US5 — опираются на US1.
- US6 — на US1 и US2.
- US7 — обслуживание на US1 и US2; контент независим.
- US8 — на Foundational.

### Within Each User Story

- Тесты — вместе с кодом или раньше; перед коммитом `npm test` зелёный.
- Новые элементы дизайн-системы — до экранов, которые их используют (принцип VI).
- `src/shared` → `src/worker` → `src/client`.

### Parallel Opportunities

- Setup: T002–T007 и T009 параллельно после T001.
- Foundational: T012, T014, T016, T017–T019, T028 параллельно в своих ветках зависимостей.
- US1: T032–T035, T038, T040, T041, T044 параллельно.
- US7: весь массовый контент T085–T096 — параллельно (разные файлы).

---

## Parallel Example: User Story 1

```text
Task: "Написать tests/worker/events.test.ts"            (T032)
Task: "Написать tests/worker/state.test.ts"             (T033)
Task: "Написать tests/unit/queue.test.ts"               (T034)
Task: "Запросы D1 в src/worker/db/*.ts"                 (T035)
Task: "Выбор упражнения src/shared/content/exercise.ts" (T038)
Task: "Загрузка контента src/client/content/loader.ts"  (T040)
Task: "Озвучка src/client/speech/*.ts"                  (T041)
Task: "Клавиатура src/client/session/keyboard.ts"       (T044)
```

## Parallel Example: User Story 7 (контент)

```text
Task: "Этап 1, базовые времена и вопросы"  (T085)
Task: "Этап 1, фразовые глаголы 1–50"      (T087)
Task: "Этап 2, IT- и Android-беседа"       (T093)
Task: "Говорение этапов 1–2"               (T096)
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Phase 1 Setup → Phase 2 Foundational (включая пилот контента).
2. Phase 3 US1 → проверить по независимому тесту → выкатить на workers.dev (T107 можно сделать здесь).
3. Владелец начинает заниматься на пилоте — первые дни калибровки идут уже на MVP.

### Incremental Delivery

1. MVP (US1) → US2 (главный экран) — минимальный ежедневный цикл «занятие + когда прийти».
2. US3 и US4 — меньше лишних повторов и объём по силам.
3. US5 — установка и работа без сети.
4. US6 — говорение и этапы.
5. US7 — весь контент, предупреждения, администратор; US8 — мои данные.
6. Phase 11 — заголовки, размер, документация, ручная проверка, Workers Builds.

### Notes

- После каждой законченной задачи или логической группы — коммит и пуш ветки (правило владельца).
- Каждая история проверяется отдельно на своём checkpoint.
- Тексты контента — собственные; открытые списки — только как ориентир, с указанием авторства.
- Не коммитить `.dev.vars`, email владельца, идентификаторы Google и секреты (репозиторий публичный).
