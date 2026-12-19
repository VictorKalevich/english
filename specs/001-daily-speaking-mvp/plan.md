# Implementation Plan: Первая версия — ежедневное устное занятие

**Branch**: `001-daily-speaking-mvp` | **Date**: 2026-12-19 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-daily-speaking-mvp/spec.md`

## Summary

Устанавливаемое веб-приложение для ежедневных устных занятий: вход через Google, занятие порциями по 5–7 минут
(разминка → повторения → новые выражения темы → говорение → итог), самооценка четырьмя кнопками, сроки повторов по
FSRS с целевым удержанием по группам, защита от лишних повторов («Я это знаю», проверка темы, «Другая ошибка»), объём
по реальной истории и главный экран «когда и сколько». Плюс формат контента с проверкой и первая партия этапов 1–2
(не меньше 1 400 выражений).

Подход: один Cloudflare Worker отдаёт SPA на Preact и API на Hono; данные учеников — в D1, источник истины — журнал
ответов, который только дополняется. Логика повторений, очереди и объёма — общий чистый модуль, который работает и в
браузере (порция без сети), и в Worker'е (истина). Контент — JSON-файлы в репозитории, собираются в статические файлы
с хешем.

## Technical Context

**Language/Version**: TypeScript 7 (проверка типов), Node 24 (сборка, скрипты контента запускаются как `.ts` напрямую)

**Primary Dependencies**: Preact 11, `@preact/signals` 2, `preact-iso` 2; Hono 5; `better-auth` 1.7; `ts-fsrs` 6
(FSRS-7); `zod` 4; `idb-keyval` 6; Vite 8 + `@cloudflare/vite-plugin` ^1.72 + `@preact/preset-vite`; Wrangler 4

**Storage**: Cloudflare D1 (данные учеников и вход), статические файлы Worker'а (SPA и контент), IndexedDB на
устройстве (очередь неотправленных ответов, тексты текущей порции)

**Testing**: Vitest 4.1 (модульные тесты общей логики), `@cloudflare/vitest-plugin` 1.x (API с локальным D1),
Playwright 1.66 (Chromium и WebKit с эмуляцией iPhone), `npm run content:check`; ручная проверка на iPhone, Android,
Windows

**Target Platform**: iOS Safari и экран «Домой» (iOS 17+), Android Chrome, Windows Edge и Chrome; Cloudflare Workers
(бесплатный тариф), адрес workers.dev

**Project Type**: веб-приложение (SPA + API в одном Worker'е)

**Performance Goals**: следующее задание после оценки < 1 с без сети (всё нужное для порции уже на устройстве);
первая загрузка главного экрана < 3 с в 4G; запрос API < 10 мс CPU

**Constraints**: бесплатный тариф (10 мс CPU на запрос, D1 — 100 000 записанных строк в день, 100 параметров и 50
запросов на вызов); без AI и платных сервисов во время работы; только устные задания; интерфейс только из
`design-system/`; репозиторий публичный — никаких личных данных и секретов в коде

**Scale/Scope**: до 10 пользователей; ~1 400–2 100 выражений и ~130 заданий на говорение; 8 экранов; ~150 ответов в
день на ученика

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Принцип | Как выполняется | Статус |
|---------|-----------------|--------|
| I. Только устная речь | В заданиях нет полей ввода; эталон текстом и голосом; 4 кнопки оценки; текст вводится только в комментарии «Сообщить о проблеме» — это не ответ | ✅ |
| II. Частотность и польза | Порядок тем по `order` внутри этапа, группы `core/active/familiar/recognition`, метка `why` у каждого выражения, `benefit` у темы; `recognition` не тренируется вслух | ✅ |
| III. Повторение по памяти | ts-fsrs, удержание 93/90/85%; журнал `answer_event` только дополняется, состояние пересобирается (R6); «Я это знаю», проверка темы, «Другая ошибка»; ворота этапа 80% ядра ≥ 21 дня + контрольное задание; доля 80/20 | ✅ |
| IV. Реальный объём, честный прогноз | Калибровка 14 дней, рекомендация по 14 дням, минимальный день, долг на несколько дней, «следующее занятие» всегда на экране. Прогноз дат B2/C1 и срезы — вне объёма этой фичи (следующая фича), принцип не нарушается: эта фича их не обещает | ✅ |
| V. Английский по умолчанию | Подсказки, правила, эталоны — en-US; «По-русски» у каждой подсказки и правила; интерфейс по-русски; перевод не влияет на оценку | ✅ |
| VI. Только дизайн-система | Новые элементы сначала в `design-system/` (список ниже), затем в экранах; проверка «сырых» значений автотестом | ✅ |
| VII. iPhone, Android, Windows | SPA, манифест, свой service worker, безопасные зоны, клавиши 1–4; начатая порция живёт без сети; голоса браузера | ✅ |
| VIII. Бесплатно, без AI | Workers Free + D1; расчёт нагрузки в R4; AI и push нет; контент готовится заранее | ✅ |
| IX. Спецификация до кода | Ветка и папка `001-daily-speaking-mvp`, процесс Spec Kit | ✅ |
| Данные и приватность | Храним Google id, email, имя; роль администратора — из секрета `ADMIN_EMAILS`; администратору не видны чужие ответы и авторы сообщений; выгрузка и удаление; секреты — `wrangler secret put` | ✅ |
| Контент | `content/` + схема + `content:check`; двуязычные поля; первая партия этапов 1–2 с 2–3 вариантами; предупреждение при запасе < 14 дней | ✅ |
| Процесс разработки | `package.json` 0.1.0 по SemVer, `CHANGELOG.md`, README; `npm test` перед коммитом; ручная проверка на трёх платформах | ✅ |

**Новые элементы дизайн-системы** (добавляются до экранов — токены → компонент → витрина → README):
кнопка входа через Google (`ds-btn--google`), нагрузка недели (`ds-week`), доля ядра этапа (на основе `ds-progress`),
метка неотправленных ответов (`ds-sync`), чек-лист говорения (`ds-checklist`), выбор из списка (`ds-select`),
многострочное поле комментария (`ds-textarea`), выбор вида ошибки и проблемы (на основе `ds-sheet` + `ds-list`),
метка калибровки и предупреждения о контенте (на основе `ds-card--accent`).

**Повторная проверка после Phase 1**: модель данных, контракты и quickstart не вводят нарушений. Отдельно учтено:
маршрут `/api/dev/login` существует только при `DEV_LOGIN=1` в `.dev.vars` и запросе на `localhost`, в выкатке
отвечает 404; email администратора не попадает в публичный репозиторий.

## Project Structure

### Documentation (this feature)

```text
specs/001-daily-speaking-mvp/
├── plan.md              # этот файл
├── research.md          # Phase 0: решения R1–R13
├── data-model.md        # Phase 1: контент, таблицы D1, переходы состояний
├── quickstart.md        # Phase 1: запуск, выкат, сценарии проверки
├── contracts/
│   ├── api.md           # HTTP API Worker'а
│   └── content-schema.md # формат учебного контента
├── checklists/
│   └── requirements.md  # проверка качества спецификации
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
index.html                    # точка входа SPA
public/
├── manifest.webmanifest
├── sw.js                     # service worker (R5)
├── icons/                    # иконки приложения, apple-touch-icon
└── content/                  # собранный контент с хешами (генерируется, не коммитится)
src/
├── shared/                   # чистый TypeScript: браузер и Worker
│   ├── content/              # schema.ts (zod), types.ts, index.ts
│   ├── srs/                  # scheduler.ts (ts-fsrs, удержание по группам), rungs.ts, apply-event.ts, replay.ts
│   ├── plan/                 # day.ts (граница 04:00), queue.ts, volume.ts, home.ts, runway.ts
│   └── events.ts             # типы и проверка событий журнала
├── worker/
│   ├── index.ts              # Hono: /api/*, статические файлы
│   ├── auth.ts               # Better Auth: Google, хук регистрации, роль из ADMIN_EMAILS
│   ├── middleware/           # session.ts, admin.ts
│   ├── routes/               # state.ts, events.ts, me.ts, reports.ts, admin.ts, dev.ts
│   ├── db/                   # запросы к D1
│   └── generated/            # индекс контента для Worker'а (генерируется)
└── client/
    ├── main.tsx, app.tsx     # роутер preact-iso
    ├── api/                  # fetch-клиент, клиент Better Auth
    ├── offline/              # outbox.ts (IndexedDB), sync.ts
    ├── speech/               # voices.ts, speak.ts (жест, сторож)
    ├── session/              # движок порции, клавиатура
    └── screens/              # Login, Home, Session, Summary, Stage, Settings, Me, Admin
content/                      # исходники контента (contracts/content-schema.md)
scripts/                      # content-check.ts, content-build.ts
migrations/                   # 0001_auth.sql, 0002_app.sql
design-system/                # существующая дизайн-система + новые элементы
tests/
├── unit/                     # srs, plan, content, events
├── worker/                   # API с локальным D1
└── e2e/                      # Playwright
wrangler.jsonc, vite.config.ts, vitest.config.ts, playwright.config.ts, tsconfig.json,
package.json, CHANGELOG.md, .dev.vars.example
```

**Structure Decision**: один пакет и один Worker. `src/shared` не зависит ни от браузера, ни от Workers и покрыт
модульными тестами — в нём вся предметная логика (повторы, очередь, объём, главный экран). `src/worker` и
`src/client` — тонкие слои ввода-вывода над ней. Контент лежит отдельно в `content/` и в сборке превращается в
статические файлы.

## Порядок работ (для `/speckit-tasks`)

1. Каркас: пакеты, конфиги, Worker с `/api/health`, SPA-заглушка, выкат на workers.dev.
2. Контент: схема, `content:check`, сборка; пилот из 5 тем этапа 1 → проверка владельцем.
3. Общая логика `src/shared` с тестами: день, FSRS, ступени, применение и пересборка событий, очередь, объём, главный
   экран.
4. Вход: миграции, Better Auth, Google, закрытая регистрация, роль администратора, `/api/dev/login`.
5. API: `/api/state`, `/api/events`, настройки, выгрузка и удаление, сообщения, администратор.
6. Дизайн-система: новые элементы.
7. Клиент: экраны, занятие, озвучка, клавиатура, очередь без сети, service worker, манифест.
8. Остальной контент этапов 1–2 партиями по темам до объёма SC-010.
9. Сквозные тесты, ручная проверка на iPhone, Android, Windows; README, CHANGELOG, версия 0.1.0.

## Complexity Tracking

Нарушений конституции нет.
