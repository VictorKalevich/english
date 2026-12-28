# Tasks: Дорожка собеседований

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Основа

- [X] T001 Конституция 1.1.0: четверть новых выражений — дорожка собеседований (принцип III)
- [X] T002 `content/interview.json`, схема, проверка и поле `interview` в манифесте + `tests/unit/content-check.test.ts`

## Phase 2: US1 — слова для собеседования

- [X] T003 [US1] `pickNew`: 25% из дорожки, остальное 80/20 + `tests/unit/interview.test.ts`

## Phase 3: US2 — вопросы вслух

- [X] T004 [US2] `pickSpeaking`: чередование и открытие заданий вместе с темой + модульные тесты
- [X] T005 [US2] `planDay`: говорение после первой порции, не внутри проверки темы + модульные тесты

## Phase 4: US3 — где я на дорожке

- [X] T006 [US3] Карточка дорожки на экране этапа + `tests/e2e/stage.spec.ts`

## Phase 5: Завершение

- [X] T007 Прогон модели на настоящем коде (SC-111, SC-112)
- [X] T008 FR-018, FR-031, FR-033 первой версии, contracts/content-schema.md, research R9, content/README, CHANGELOG
- [X] T009 `npm test`, e2e, выкат, проверка сайта
