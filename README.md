# English Coach

Личный тренажёр разговорного английского от B1 к C1: ежедневные упражнения вслух, устойчивые выражения,
интервальные повторения FSRS и подготовка к собеседованиям. Работает в браузере и как установленное приложение на
iPhone, Android и Windows.

Статус: версия 0.1.0 — первая версия ([specs/001-daily-speaking-mvp](specs/001-daily-speaking-mvp/spec.md)).

## Как пользоваться

1. Войти через Google.
2. «Начать занятие»: подсказка на английском → ответ вслух → «Показать ответ» → эталон текстом и голосом → оценка
   «Не вспомнил / Трудно / Хорошо / Легко» (на компьютере — клавиши 1–4, «Показать ответ» — пробел).
3. Занятие идёт порциями по 5–7 минут. После каждой — «Ещё порцию?»; остановиться можно в любой момент.
4. Главный экран всегда показывает, когда следующее занятие, нагрузку на неделю и рекомендацию на день. Первые
   14 дней — калибровка: программа узнаёт ваш реальный темп.
5. «Я это знаю» — выражение уходит на 4 недели; «Другая ошибка» — ошибка не в цели задания, на неё придёт отдельное
   упражнение; «Сообщить о проблеме» — неестественный английский, ошибка перевода и т. п.
6. Установка: iPhone — Safari → «Поделиться» → «На экран Домой»; Android и Windows — «Установить приложение» в
   браузере.

## Разработка

Нужны Node 24 и npm 11. Команды — в PowerShell из корня репозитория.

```powershell
npm install
Copy-Item .dev.vars.example .dev.vars        # вписать значения (см. docs/setup.md)
npx wrangler d1 migrations apply english-coach --local
npm run dev                                  # http://localhost:5173
```

| Команда | Что делает |
|---|---|
| `npm test` | типы, проверка контента, модульные тесты и тесты Worker'а с локальным D1 |
| `npm run test:e2e` | Playwright: Chromium и WebKit с эмуляцией iPhone (`npx playwright install chromium webkit` один раз) |
| `npm run content:check` | проверка контента и отчёт по объёму |
| `npm run build` / `npm run deploy` | сборка / сборка и выкат на Cloudflare |
| `npm run icons` | PNG-иконки из `public/icons/icon.svg` |

Выкат, Google OAuth и секреты — [docs/setup.md](docs/setup.md).

## Где что

| Где | Что |
|---|---|
| `.specify/memory/constitution.md` | принципы проекта |
| `specs/` | спецификации, планы и задачи фич (Spec Kit) |
| `src/shared/` | общая логика: повторы FSRS, очередь занятия, объём, главный экран (браузер и Worker) |
| `src/worker/` | API на Hono и вход Better Auth (Cloudflare Workers + D1) |
| `src/client/` | приложение на Preact |
| `content/` | учебный контент: темы, выражения, задания на говорение ([content/README.md](content/README.md)) |
| `design-system/` | токены, компоненты и витрина `preview.html` |
| `migrations/` | схема D1 |
| [План программы](https://claude.ai/artifact/At2bY3GcE9ZgCGstEwnLCC) | методика, сроки, архитектура, решения |
