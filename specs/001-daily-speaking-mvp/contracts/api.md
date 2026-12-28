# Contract: HTTP API

Один Worker отдаёт SPA (статические файлы) и API под `/api/*`. Всё — JSON (`application/json; charset=utf-8`),
времена — ISO 8601 UTC. Все пути, кроме `/api/auth/*` и `/api/health`, требуют сессии; без неё — `401
{ "error": "unauthorized" }`. Пути `/api/admin/*` требуют `role = admin`, иначе `403 { "error": "forbidden" }`.

Ошибки: `{ "error": "<code>", "message"?: "<текст по-русски для показа>" }`.

## Вход — Better Auth (`/api/auth/*`)

| Метод и путь | Назначение |
|--------------|------------|
| `POST /api/auth/sign-in/social` `{ provider: "google", callbackURL: "/" }` | Начать вход через Google |
| `GET /api/auth/callback/google` | Возврат от Google; создаёт аккаунт при первом входе |
| `GET /api/auth/get-session` | Текущая сессия |
| `POST /api/auth/sign-out` | Выход |

Если регистрация закрыта, новый пользователь получает редирект на `/login?error=registration_closed`, аккаунт не
создаётся (FR-001, история 7, сценарий 4). Email из `ADMIN_EMAILS` регистрируется всегда.

## `GET /api/health`

`200 { "ok": true, "version": "<semver>" }` — без сессии.

## `GET /api/state`

Всё, что нужно клиенту, чтобы собрать занятие и главный экран. Единственный запрос при открытии программы; `401` —
показать вход.

```json
{
  "user": { "id": "…", "name": "…", "email": "…", "image": null, "isAdmin": false },
  "learner": { "firstDay": "2026-12-20", "currentStage": 1, "voiceUri": null, "autoplay": true },
  "states": [
    { "subjectId": "s1.opinions.i-think", "mode": "review", "rung": 3, "due": "…",
      "card": { /* карточка ts-fsrs */ }, "reps": 5, "lapses": 0, "scheduledDays": 9,
      "lastReview": "…", "lastAnsweredAt": "…", "variantCursor": 5 }
  ],
  "days": [
    { "dayKey": "2026-12-20", "portions": 3, "activeSeconds": 1080, "reviews": 31, "news": 8, "speaking": 1,
      "recommendedPortions": null, "minimal": false }
  ],
  "contentVersion": "<hash>",
  "serverTime": "…"
}
```

`cards` — свои фразы ученика и `/api/cards`: [plan.md разбора с Claude](../../014-claude-review/plan.md).
`days` — последние 28 учебных дней. `contentVersion` — версия контента, с которой собран Worker; клиент с другой
версией перезагружает манифест.

## `POST /api/events`

Пачка ответов из очереди устройства (FR-014, FR-037). Идемпотентно по `id`.

Запрос:

```json
{
  "events": [
    { "id": "5b0c…", "subjectId": "s1.opinions.i-think", "kind": "review", "exercise": "situation",
      "rating": 3, "errorKind": null, "answeredAt": "…", "dayKey": "2026-12-20", "activeMs": 21000,
      "sessionId": "…", "portionNo": 2, "device": "ios" }
  ]
}
```

Заголовок `x-owner` — id ученика, который отвечал. Если он есть и не совпадает с сессией — `409 { "error":
"other_user" }`, ничего не сохраняется.

Правила проверки:

- 1–50 событий (лимит параметров D1, research R4); `id` — UUID; `kind` и `exercise` — из
  [data-model.md](../data-model.md).
- `rating` обязателен для `review`, `entry_check`, `known_check`, `speaking`, `stage_control`; `errorKind` — для
  `other_error`.
- `subjectId` есть в индексе контента Worker'а, кроме `kind = day_minimal` (`subjectId = "day"`).
- `answeredAt` не позже серверного времени + 5 минут и не раньше −60 дней.

Ответ `200`:

```json
{
  "accepted": ["5b0c…"],
  "duplicates": [],
  "rejected": [{ "id": "…", "reason": "unknown_subject" }],
  "states": [ /* memory_state всех выражений пачки, в том числе из duplicates */ ],
  "learner": { /* как в /api/state */ },
  "days": [ /* study_day затронутых дней */ ]
}
```

Клиент удаляет из очереди `accepted`, `duplicates` и `rejected`; `rejected` записываются в журнал ошибок клиента.
Событие с `answeredAt` раньше `lastAnsweredAt` пересобирает состояние предмета из журнала (R6).

## `PUT /api/me/settings`

`{ "voiceUri": "…" | null, "autoplay": true }` → `200 { "learner": { … } }` (FR-039).

## `GET /api/me/export`

`200`, `Content-Disposition: attachment; filename="english-coach-export-<date>.json"` — профиль, настройки, все
события, итоги дней и сообщения о проблемах пользователя (FR-004).

## `DELETE /api/me`

Запрос `{ "confirm": "DELETE" }` → `204`, сессия и все данные удалены, cookie сброшены (FR-004).

## `POST /api/reports`

`{ "id": "<uuid>", "subjectId": "…", "kind": "unnatural|translation|unclear|audio|other", "comment"?: "≤500" }` →
`201`. Повтор с тем же `id` → `200` (FR-012).

## Администратор

| Метод и путь | Тело / ответ |
|--------------|--------------|
| `GET /api/admin/reports?status=open` | `[{ id, subjectId, kind, comment, status, createdAt }]` — без данных автора |
| `PATCH /api/admin/reports/:id` | `{ status: "done" \| "open" }` |
| `GET /api/admin/settings` | `{ registrationOpen: true }` |
| `PUT /api/admin/settings` | `{ registrationOpen: false }` |
| `GET /api/admin/runway` | `{ minRunwayDays: 41, learners: 3 }` — наименьший запас новых выражений среди учеников (FR-043) |

## Только для разработки: `POST /api/dev/login`

`{ "email": "dev@example.test" }` → сессия тестового пользователя. Маршрут существует, только если в `.dev.vars`
задано `DEV_LOGIN=1` и запрос пришёл на `localhost`; в выкатке переменной нет, маршрут отвечает `404`. Нужен для
автотестов без Google.
