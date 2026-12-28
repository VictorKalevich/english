# Contract: формат учебного контента

Контент пишется вручную или с помощью Claude по этому формату, хранится в `content/` и проверяется командой
`npm run content:check` (FR-040, FR-041). Схема в коде — `src/shared/content/schema.ts`; этот файл — её описание для
людей. Поля и правила — в [data-model.md](../data-model.md), раздел «Контент».

## Раскладка файлов

```text
content/
├── stages.json                     # этапы 1 и 2, пороги, контрольные задания
├── topics/
│   ├── 1/                          # этап 1
│   │   ├── 010-small-talk-basics.json
│   │   └── …
│   └── 2/
├── speaking/
│   ├── 1.json                      # монологи 3/2/1, вопросы с таймером, контрольное задание этапа 1
│   └── 2.json
├── interview.json                  # дорожка собеседований: порядок тем и заданий на говорение
├── CREDITS.md                      # авторство открытых списков (NGSL-Spoken и др.)
└── README.md                       # как писать и проверять контент
```

Префикс файла темы (`010-`) задаёт порядок внутри этапа и совпадает с `order`.

## Тема (`content/topics/<stage>/<order>-<id>.json`)

```json
{
  "id": "small-talk-basics",
  "stage": 1,
  "order": 10,
  "title": { "en": "Small talk basics", "ru": "Основы small talk" },
  "benefit": {
    "en": "Start and keep a light conversation before a meeting or an interview.",
    "ru": "Начать и поддержать лёгкий разговор перед встречей или собеседованием."
  },
  "items": [
    {
      "id": "small-talk-basics.how-is-it-going",
      "kind": "formula",
      "form": "How's it going?",
      "variants": ["How is it going?"],
      "cefr": "A2",
      "group": "core",
      "why": "talk",
      "cues": [
        { "en": "Greet a colleague casually and ask about their day.",
          "ru": "Непринуждённо поздоровайся с коллегой и спроси, как дела.",
          "answer": "Hey, how's it going?" }
      ],
      "clozes": [
        { "text": "Hi Tom! How's it ___?", "answer": "Hi Tom! How's it going?", "ru": "Привет, Том! Как дела?" }
      ],
      "situations": [
        { "en": "You join a video call a minute early. The interviewer is already there. Say hello.",
          "ru": "Ты подключился к звонку на минуту раньше, интервьюер уже там. Поздоровайся.",
          "model": "Hi! How's it going? Nice to meet you." }
      ],
      "transforms": [],
      "own": { "en": "Say how your day is going, using the phrase in a reply.",
               "ru": "Скажи, как проходит твой день, отвечая этой фразой." },
      "examples": [
        { "en": "— How's it going? — Pretty good, thanks. Busy week.",
          "ru": "— Как дела? — Неплохо, спасибо. Неделя загруженная." }
      ]
    }
  ]
}
```

## Задания на говорение (`content/speaking/<stage>.json`)

```json
{
  "stage": 1,
  "tasks": [
    {
      "id": "s1.monologue.my-workday",
      "format": "monologue_321",
      "topic": { "en": "My typical workday", "ru": "Мой обычный рабочий день" },
      "prompt": { "en": "Describe a typical workday: morning, tasks, people, evening.",
                  "ru": "Опиши обычный рабочий день: утро, задачи, люди, вечер." },
      "seconds": [180, 120, 60],
      "model": "Usually I start at around nine…",
      "keyPhrases": ["daily-routine.usually", "work-tasks.work-on"],
      "checklist": [
        { "en": "Morning, work and evening", "ru": "Утро, работа и вечер" },
        { "en": "Each retelling is faster", "ru": "Каждый пересказ быстрее" },
        { "en": "No long pauses", "ru": "Без долгих пауз" }
      ]
    }
  ]
}
```

## Дорожка собеседований (`content/interview.json`)

```json
{
  "steps": [
    { "topic": "about-me", "speaking": ["s1.question.tell-me-about-yourself"] },
    { "topic": "star-situation-and-task", "speaking": [] }
  ]
}
```

Порядок шагов — порядок изучения; этап темы на него не влияет. Задания шага открываются, когда до его темы дошла очередь
(`specs/015-interview-track`). Файла может не быть: тогда все новые берутся из этапов.

## Обязательные проверки `content:check`

1. Каждый файл соответствует схеме; ошибка называет файл, `id` и путь к полю.
2. `id` тем, выражений и заданий уникальны во всём контенте; `id` выражения начинается с `id` темы.
3. У каждого текста для ученика есть `en` и `ru`; пустые строки запрещены.
4. `cues` — 2–3, `examples` — 2–3, `clozes` — 2–3; в `clozes[].text` ровно один `___`.
5. `answer` и `model` содержат `form` или один из `variants` (без учёта регистра и пунктуации).
6. Подсказка ≤ 220 символов, пример ≤ 160, правило ≤ 400 на язык.
7. `kind = mistake` ⇔ есть `mistake` и `errorKind`.
8. `group = recognition` — без `cues`, `clozes`, `situations`, `transforms`, `own` (только примеры).
9. `keyPhrases` ссылаются на существующие выражения; у этапа есть `controlTaskId` на задание с `format =
   stage_control`.
10. Темы и задания дорожки собеседований существуют и не повторяются; контрольных заданий в ней нет.
11. Итоговый отчёт: число тем, выражений по этапам, группам и видам, заданий на говорение, тем в дорожке.

## Что получает программа после сборки

`npm run build` запускает проверку, затем собирает:

- `manifest.<hash>.json` — этапы, темы, дорожка собеседований и краткий индекс выражений (`id`, `topic`, `stage`, `group`, `why`, `kind`)
  для очереди и главного экрана;
- `topics/<id>.<hash>.json` — полные тексты темы; загружаются при открытии занятия и кешируются;
- индекс для Worker'а (`id → stage, group, kind`) — для проверки событий и целевого удержания.

Имена с хешем неизменяемы и кешируются навсегда; новая версия контента меняет хеш (R7).
