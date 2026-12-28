# Implementation Plan: Меньше нагрузки на Cloudflare

**Branch**: `016-cloudflare-load` | **Date**: 2026-12-29 | **Spec**: [spec.md](spec.md)

## Summary

Меняются отправка очереди на устройстве (`src/client/offline`), чтение базы в двух маршрутах и уборка файлов. Формат
пачки, база и API прежние; в ответе `POST /api/events` состояний становится больше (FR-126).

## Technical Context

Стек и ограничения — [plan.md первой версии](../001-daily-speaking-mvp/plan.md). Новых зависимостей и миграций нет.

### Отправка (`src/client/offline/sync.ts`)

- `flushSoon()` — после каждого ответа: 5 ответов или нет сети — сразу, иначе таймер на 20 с от первого неотправленного.
  Если уже назначен повтор, новый ответ ждёт его.
- `flush()` — сразу: конец порции и занятия, контрольное задание, скрытие экрана.
- `flushWithin(ms)` — отправить и подождать не дольше `ms`: выход, выгрузка, удаление фразы.
- При закрытии вкладки читать IndexedDB поздно: очередь продублирована в памяти, запрос уходит с `keepalive`.
- Заголовок `x-owner` — id ученика; не совпал с сессией — `409 other_user`. Заголовок, а не поле: во время выката его
  спокойно пропустит и прежняя версия сервера.
- `retryDelay(status, failures)` в `src/shared/retry.ts`: 0 — 5 с; 5xx, 408, 429 — 5 с с удвоением до 60 с; остальное
  не повторяется.

### Сервер

- `POST /api/events`: `batch` чтения (известные id, состояния, `first_day`, 42 дня) → при нарушении порядка журнал этих
  выражений → `batch` записи. Если все ответы уже приняты, записи нет.
- `GET /api/state`: один `batch` из четырёх запросов.

### Уборка (`src/client/content/cleanup.ts`)

После успешного `GET /api/state` и сохранения копии прогресса. Нужные файлы: скрипты и стили, загруженные этой
страницей, и файлы текущего манифеста. Остальное в `/assets/` и `/content/` удаляется из Cache Storage и IndexedDB.
Версия и время её первого запуска лежат в `localStorage`; уборка — не раньше чем через час.

## Constitution Check

| Принцип | Как выполняется | Статус |
|---------|-----------------|--------|
| III. Повторение по памяти | Журнал только дополняется; повторная пачка узнаётся по id | ✅ |
| VI. Только дизайн-система | Интерфейс не меняется | ✅ |
| VII. iPhone, Android, Windows | `visibilitychange` и `fetch` с `keepalive` есть в Safari, Chrome и Edge; порция без сети работает | ✅ |
| VIII. Бесплатно | Меньше запросов и обращений к D1 | ✅ |
| IX. Спецификация до кода | Эта папка и ветка | ✅ |
| Остальные | Не затронуты | ✅ |

## Project Structure

```text
src/shared/retry.ts
src/client/offline/{sync,outbox,background}.ts, src/client/api/client.ts
src/client/content/{cleanup,loader}.ts, src/client/store/data.ts
src/client/session/engine.ts, src/client/ui/SignOut.tsx, src/client/screens/{Me,ClaudeReview}.tsx
src/worker/routes/{events,state}.ts, src/worker/db/state.ts
tests/unit/retry.test.ts, tests/worker/events.test.ts, tests/e2e/{offline,cleanup}.spec.ts
```

## Complexity Tracking

Нарушений нет.
