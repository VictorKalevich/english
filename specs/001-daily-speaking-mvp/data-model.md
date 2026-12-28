# Data Model: Первая версия — ежедневное устное занятие

Данные делятся на два мира:

- **Учебный контент** — файлы в `content/`, общие для всех; в базу не попадают
  ([contracts/content-schema.md](contracts/content-schema.md)).
- **Данные учеников** — база D1. Источник истины — журнал ответов `answer_event`; таблицы `memory_state`,
  `study_day` и `learner.current_stage` — производные и пересобираются из журнала
  ([research.md](research.md), R6).

Все времена — UTC в ISO 8601 (`TEXT`), кроме `day_key`: это учебный день ученика `YYYY-MM-DD` с границей в 04:00 по
времени устройства (R9).

## Контент (файлы)

### Stage — этап

| Поле | Тип | Правила |
|------|-----|---------|
| `id` | `1 \| 2` | В первой партии два этапа |
| `title`, `summary` | `{ en, ru }` | Обязательны оба языка |
| `gate.coreShare` | number | 0.8 — доля ядра этапа, которая держится в памяти |
| `gate.minIntervalDays` | number | 21 |
| `gate.controlTaskId` | string | Контрольное задание (монолог по 2 минуты на 5 бытовых тем) |

### Topic — тема

| Поле | Тип | Правила |
|------|-----|---------|
| `id` | slug | Уникален во всём контенте, не меняется после выкладки |
| `stage` | `1 \| 2` | |
| `order` | number | Порядок открытия внутри этапа |
| `title`, `benefit` | `{ en, ru }` | `benefit` — одна строка «что сможешь сказать после темы» |
| `items` | Item[] | 5–40 выражений |

### Item — выражение (элемент обучения)

| Поле | Тип | Правила |
|------|-----|---------|
| `id` | slug | `<topic-id>.<form-slug>`; уникален и стабилен |
| `kind` | enum | `formula`, `linker`, `collocation`, `phrasal`, `idiom`, `pattern`, `mistake`, `survival` |
| `form` | string | Каноническая форма (`make a decision`) |
| `variants` | string[] | Допустимые формы (`made a decision`, `decide`) |
| `cefr` | `A2`…`C1` | |
| `group` | enum | `core`, `active`, `familiar`, `recognition` |
| `why` | enum | `talk` («часто в разговоре»), `interview` («нужно на собеседовании»), `rare` («редкое — достаточно узнавать») |
| `rule` | `{ en, ru }`? | Короткое правило, если нужно |
| `cues` | Cue[] | 2–3 подсказки-описания `{ en, ru, answer }` |
| `clozes` | Cloze[] | 2–3 фразы с пропуском `{ text, answer, ru }`; `text` содержит `___` |
| `situations` | Situation[] | 1–3 ситуации `{ en, ru, model }` |
| `transforms` | Transform[] | 0–3 `{ instruction: { en, ru }, source, model }` |
| `own` | `{ en, ru }` | Подсказка «своё предложение» |
| `examples` | Example[] | 2–3 `{ en, ru }` |
| `mistake` | `{ wrong, right, note: { en, ru } }`? | Типичная ошибка русскоговорящих |
| `errorKind` | enum? | Только у `kind = mistake`: `article`, `preposition`, `tense`, `word_order`, `pronunciation`, `other` |

Проверки (R7): все обязательные переводы есть; `answer`/`model` содержат `form` или один из `variants`; подсказка не
длиннее 220 символов, пример — 160; нет дублей `id` и дублей `form` внутри этапа; у `recognition` нет упражнений на
говорение.

### SpeakingTask — задание на говорение

| Поле | Тип | Правила |
|------|-----|---------|
| `id` | slug | Уникален и стабилен |
| `stage` | `1 \| 2` | |
| `format` | enum | `monologue_321`, `timed_question`, `stage_control` |
| `topic`, `prompt` | `{ en, ru }` | |
| `seconds` | number[] | `[180, 120, 60]` для 3/2/1; `[60]`–`[90]` для вопроса; `[120 × 5]` для контроля |
| `model` | string | Образец ответа на английском |
| `keyPhrases` | Item id[] | Опорные выражения темы |
| `checklist` | `{ en, ru }[]` | Пункты самопроверки, не меньше трёх (у `stage_control` — любое число); по числу отметок считается оценка (FR-031) |

## Данные учеников (D1)

### Таблицы входа (Better Auth)

`user`, `session`, `account`, `verification` — схема Better Auth (R2). Храним только идентификатор Google, email,
имя и аватар. Роли в базе нет: администратор — пользователь, чей email есть в секрете `ADMIN_EMAILS` (задаёт владелец
командой `npx wrangler secret put`, в репозиторий почта не попадает); роль вычисляется при каждом запросе.

### app_setting

| Поле | Тип | Правила |
|------|-----|---------|
| `key` | TEXT PK | `registration_open` |
| `value` | TEXT | `'1'` или `'0'`; по умолчанию открыта |

### learner — профиль ученика

| Поле | Тип | Правила |
|------|-----|---------|
| `user_id` | TEXT PK → `user.id` | Каскадное удаление |
| `first_day` | TEXT? | `day_key` первого занятия; от него считаются 14 дней калибровки |
| `current_stage` | INTEGER | 1 или 2; производное — 1 + число пройденных контрольных заданий, но не больше последнего этапа |
| `voice_uri` | TEXT? | Выбранный голос; `null` — лучший доступный en-US |
| `autoplay` | INTEGER | 1 — проигрывать эталон сразу |
| `updated_at` | TEXT | |

### answer_event — журнал ответов (только дополняется)

| Поле | Тип | Правила |
|------|-----|---------|
| `id` | TEXT PK | UUID, создаётся на устройстве; повторная отправка игнорируется |
| `user_id` | TEXT → `user.id` | |
| `subject_id` | TEXT | `Item.id` или `SpeakingTask.id` |
| `kind` | enum | См. ниже |
| `exercise` | enum? | `shadow`, `cue`, `cloze`, `situation`, `transform`, `own`, `fix`, `monologue_321`, `timed_question`, `stage_control` |
| `rating` | INTEGER? | 1 «Не вспомнил», 2 «Трудно», 3 «Хорошо», 4 «Легко»; у `stage_control` 1 — не пройдено, 3 — пройдено |
| `error_kind` | TEXT? | Для `other_error` |
| `answered_at` | TEXT | Время ответа по часам устройства, UTC |
| `day_key` | TEXT | Учебный день |
| `active_ms` | INTEGER | Активное время задания без пауз дольше 2 минут; круги говорения засчитываются сверх них |
| `session_id`, `portion_no` | TEXT, INTEGER | Занятие и номер порции |
| `device` | TEXT | Короткая метка платформы (`ios`, `android`, `windows`, `other`) |
| `received_at` | TEXT | Время приёма сервером |

Индексы: `(user_id, subject_id, answered_at)`, `(user_id, day_key)`.

Значения `kind`:

| `kind` | Когда | Действие над памятью |
|--------|-------|----------------------|
| `review` | Обычный ответ с оценкой | Шаг FSRS + ступень |
| `entry_check` | Ответ в проверке перед темой | Ничего; итог проверки — отдельным событием |
| `topic_known` | Проверка темы пройдена на «Легко» | Все выражения темы → `known_pending` |
| `known` | «Я это знаю» | Выражение → `known_pending` |
| `known_check` | Контрольная проверка известного | ≥ 3 — карточка создаётся как после «Легко»; 1–2 — обычное изучение |
| `other_error` | «Другая ошибка» | Выражение не меняется; упражнение на `error_kind` ставится в очередь (R8) |
| `relearn` | Выучить заново после 6 провалов | Карточка сброшена, следующий вариант примера |
| `postpone` | Отложить после 6 провалов | `suspended` на 30 дней |
| `speaking` | Говорение (монолог, вопрос) | Шаг FSRS по заданию |
| `stage_control` | Контрольное задание этапа | Пройдено — `current_stage + 1`, у последнего этапа — без изменений |
| `day_minimal` | Выбран минимальный день (`subject_id = 'day'`) | `study_day.minimal = 1` |

### memory_state — состояние памяти (производное)

| Поле | Тип | Правила |
|------|-----|---------|
| `user_id`, `subject_id` | TEXT, TEXT | Составной PK |
| `mode` | enum | `learning`, `review`, `known_pending`, `suspended` |
| `rung` | INTEGER | 1 знакомство, 2 закрепление, 3 перенос, 4 свободное использование |
| `due` | TEXT | Следующий срок |
| `card` | TEXT (JSON) | Карточка ts-fsrs целиком (поля зависят от версии модели, для FSRS-7 есть `stabilityFast`); `null` у `known_pending` |
| `scheduled_days` | INTEGER | Текущий интервал (копия из карточки для запросов) |
| `reps`, `lapses` | INTEGER | `reps` — все ответы; `lapses` — провалы с последнего `relearn` (для FR-021) |
| `last_review` | TEXT? | |
| `last_answered_at` | TEXT | Время последнего применённого события; для обнаружения событий не по порядку |
| `variant_cursor` | INTEGER | Счётчик для смены вариантов подсказок и примеров |

Индекс: `(user_id, due)`.

Переходы `mode`:

```text
(нет строки) ──review──▶ learning ──успех, интервал ≥ 1 дня──▶ review
learning/review ──rating 1──▶ learning (relearning), rung − 1, lapses + 1
(нет строки)/learning/review ──known | topic_known──▶ known_pending (due = +28 дней)
known_pending ──known_check ≥ 3──▶ review (карточка как после «Легко»)
known_pending ──known_check 1–2──▶ learning
любое ──postpone──▶ suspended (due = +30 дней) ──срок──▶ прежний режим
любое ──relearn──▶ learning (новая карточка, rung = 1, variant_cursor + 1)
```

Ступень: при оценке 1 — `max(1, rung − 1)`; при успехе — ступень по новому интервалу (< 7 дней → 2, 7–20 → 3,
≥ 21 → 4), но не выше `rung + 1` и не ниже текущей.

«Держится в памяти» (доля ядра этапа, FR-029, FR-034): `mode = review` и `scheduled_days ≥ 21`, либо
`mode = known_pending`.

### study_day — итоги дня (производное)

| Поле | Тип | Правила |
|------|-----|---------|
| `user_id`, `day_key` | TEXT, TEXT | Составной PK |
| `portions` | INTEGER | Число разных пар (`session_id`, `portion_no`) с ответами за день |
| `active_seconds` | INTEGER | |
| `reviews`, `news`, `speaking` | INTEGER | Счётчики заданий |
| `recommended_portions` | INTEGER? | Рекомендация, действовавшая в этот день; записывается с первым событием дня; `null` в калибровке |
| `minimal` | INTEGER | 1 — выбран минимальный день |

### problem_report — сообщение о проблеме

| Поле | Тип | Правила |
|------|-----|---------|
| `id` | TEXT PK | UUID |
| `user_id` | TEXT → `user.id` | Нужен для выгрузки и удаления; администратору не показывается |
| `subject_id` | TEXT | Элемент или задание |
| `kind` | enum | `unnatural`, `translation`, `unclear`, `audio`, `other` |
| `comment` | TEXT? | До 500 символов |
| `status` | enum | `open`, `done` |
| `created_at` | TEXT | |

### personal_card — своя фраза из разбора с Claude

Поля и правила — в [plan.md разбора с Claude](../014-claude-review/plan.md). `subject_id` такой карточки в журнале и в
памяти — `my.<uuid>`.

## Удаление и выгрузка

- Удаление аккаунта удаляет строки всех таблиц с этим `user_id` одной пачкой, затем `user` (FR-004).
- Выгрузка — JSON: профиль, настройки, все `answer_event`, `study_day`, `problem_report`, `personal_card` пользователя.
