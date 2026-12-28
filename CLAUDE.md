# English Coach — инструкции для Claude

Личный тренажёр разговорного английского от B1 к C1: веб-приложение (PWA) на Cloudflare Workers и D1, вход через
Google. Цель владельца — собеседования на английском (Android-разработка) и свободный разговор на общие темы.

## Главное

- Конституция `.specify/memory/constitution.md` главнее остальных договорённостей.
- План программы (методика, сроки, архитектура, решения владельца) — документ Claude Docs
  <https://claude.ai/artifact/At2bY3GcE9ZgCGstEwnLCC>.
- Процесс — Spec Kit: `/speckit-specify` → (`/speckit-clarify`) → `/speckit-plan` → `/speckit-tasks` →
  `/speckit-implement`. Фича — ветка `NNN-короткое-имя` и папка `specs/NNN-короткое-имя/`.
- Интерфейс — только из `design-system/`; витрина — `design-system/preview.html`.
- Выкат и секреты — `docs/setup.md`; адрес — <https://english-coach.cycle-push.workers.dev>.

## Код

- `src/shared/` — чистая логика без DOM и Workers API (повторы, очередь, объём, главный экран); работает в браузере
  и в Worker'е, покрыта `tests/unit`. Импорты — с расширением `.ts` (Node запускает скрипты контента напрямую).
- `src/worker/` — Hono + Better Auth + D1; `src/client/` — Preact + signals; `content/` — учебный контент.
- Проверки: `npm test` (типы, контент, модульные и Worker-тесты), `npm run test:e2e` (Playwright, Chromium и WebKit).
- Контент пишется по `content/README.md`; проверка — `npm run content:check`.
- Выкат — сам после пуша в `main` (Workers Builds, сборка `npm run build:ci`); новые миграции D1 применяются вручную до
  пуша. Запасной путь — вручную: `$env:CLOUDFLARE_ACCOUNT_ID` (id аккаунта из `npx wrangler whoami`, в репозиторий не пишется) →
  `npm run deploy`; новые миграции — `npx wrangler d1 migrations apply english-coach --remote`.

## Решения владельца

- Всё устно, письменных ответов нет; после ответа ученик видит и слышит эталон.
- Подсказки и правила — на американском английском с кнопкой «По-русски»; интерфейс — по-русски.
- Объём занятий не фиксирован: программа рекомендует его по реальной истории, порции по 5–7 минут; на сайте всегда
  видно, когда следующее занятие.
- Во время работы нет AI и push-уведомлений; озвучка — голоса браузера. Разбор речи — в своём Claude ученика, текст
  переносится копированием (`specs/014-claude-review`).
- Четверть новых выражений — дорожка собеседований (`content/interview.json`, `specs/015-interview-track`); из остальных
  80% — текущий этап, 20% — следующий.
- Контент готовится заранее с запасом; новые порции владелец заказывает, запуская Claude.
- Регистрация открытая через Google, до 10 человек.
- Основной телефон — iPhone; обязательно работать на Android и в браузере на Windows.

## Окружение

- Windows, PowerShell; Node 24; Spec Kit 1.4.3, скрипты PowerShell.
- Cloudflare: аккаунт владельца на личной почте. Тот же вход Wrangler видит и аккаунты проекта
  `C:\ClaudeProjects\secret-santa-bot` — нужный `account_id` показывает `npx wrangler whoami`. Секреты задаёт только
  владелец: `npx wrangler secret put`.
- GitHub: `origin` — публичный репозиторий, ветка `main`; `gh` не установлен. После каждой законченной задачи —
  коммит и пуш текущей ветки (правило владельца).

## Язык

- Общение, документы и спецификации — по-русски.
- Код, идентификаторы и имена файлов — по-английски.
