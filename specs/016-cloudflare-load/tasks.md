# Tasks: Меньше нагрузки на Cloudflare

**Input**: [spec.md](spec.md), [plan.md](plan.md)

- [X] T001 [US1] `flushSoon`, отправка при скрытии экрана, `flushWithin`; выход, выгрузка и удаление фразы ждут отправку
- [X] T002 [US2] `src/shared/retry.ts` + `tests/unit/retry.test.ts`; повтор после ошибки сервера
- [X] T003 Чтение базы одним `batch` в `/api/events` и `/api/state`; состояния для уже принятых ответов + тесты Worker'а
- [X] T004 [US3] `src/client/content/cleanup.ts` + `tests/e2e/cleanup.spec.ts`
- [X] T005 `tests/e2e/offline.spec.ts`: одна пачка на пять ответов, 503, закрытие вкладки
- [X] T006 FR-037, research R4 и R5, contracts/api.md, CHANGELOG
- [X] T007 Ответы привязаны к ученику: заголовок `x-owner`, `409`, без входа отправки нет (FR-128) + тесты
- [X] T008 `npm test`, e2e, проверка собранной версии с service worker, выкат
- [ ] T009 Замер процессорного времени `/api/events` после недели занятий: сравнить с медианой 10 мс до правок
