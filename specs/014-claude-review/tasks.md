# Tasks: Разбор речи с Claude

**Input**: [spec.md](spec.md), [plan.md](plan.md)

## Phase 1: Основа

- [X] T001 Конституция 1.0.5: разбор своей речи — материал, а не письменный ответ (принцип I)
- [X] T002 Миграция `migrations/0003_personal_card.sql`
- [X] T003 `src/shared/personal.ts`: карточка, `isPersonalId`, `withPersonal`, `personalView` + `tests/unit/personal.test.ts`
- [X] T004 Сервер: `/api/cards`, `cards` в `/api/state`, приём ответов по `my.<uuid>`, выгрузка и удаление + `tests/worker/cards.test.ts`

## Phase 2: US1 — унести тему в Claude

- [X] T005 [US1] `src/shared/claude.ts`: выражения дня и текст задания + `tests/unit/claude.test.ts`
- [X] T006 [US1] Экран `/claude`: «Скопировать для Claude», запасной показ текста; входы с главного и из итога

## Phase 3: US2 — вернуть исправления

- [X] T007 [US2] Разбор вставленного текста в `src/shared/claude.ts` + модульные тесты
- [X] T008 [US2] Поле «Вставить разбор», список пар, сохранение; карточки в копии прогресса на устройстве
- [X] T009 [US2] План дня: новые карточки — до половины нормы (`src/shared/plan/queue.ts`); карточка в занятии

## Phase 4: US3 — свои фразы

- [X] T010 [US3] Список «Мои фразы» с удалением; занятие без удалённых карточек

## Phase 5: Завершение

- [X] T011 `tests/e2e/claude.spec.ts`: копирование, вставка, занятие, удаление
- [X] T012 README, CHANGELOG, contracts и data-model первой версии; `npm test`, e2e; миграция на сервер, выкат, проверка сайта
