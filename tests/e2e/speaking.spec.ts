import { expect, test } from '@playwright/test';
import { dayKey } from '../../src/shared/plan/day.ts';

test('говорение после первой порции: круги с таймером, образец, чек-лист, оценка по отметкам', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'длинный сценарий достаточно проверить в одном браузере');
  test.setTimeout(120_000);
  // Часы страницы убегут вперёд, а сервер не принимает ответы из будущего
  await page.clock.install({ time: Date.now() - 10 * 60_000 });
  await page.request.post('/api/dev/login', { data: { email: `speaking-${Date.now()}@example.test` } });
  // Первый вопрос дорожки собеседований уже пройден — следующим идёт монолог 3/2/1
  const now = new Date(Date.now() - 20 * 60_000);
  const done = {
    id: crypto.randomUUID(),
    subjectId: 's1.question.tell-me-about-yourself',
    kind: 'speaking',
    exercise: 'timed_question',
    rating: 4,
    answeredAt: now.toISOString(),
    dayKey: dayKey(now, now.getTimezoneOffset()),
    activeMs: 60_000,
    sessionId: 'seed',
    portionNo: 1,
    device: 'other',
  };
  expect((await (await page.request.post('/api/events', { data: { events: [done] } })).json()).accepted).toHaveLength(1);
  await page.goto('/session');

  const reveal = page.getByRole('button', { name: /^(Показать ответ|Повторил вслух)$/ });
  const more = page.getByRole('button', { name: 'Ещё порцию' });
  const start = page.getByRole('button', { name: /^Начать ·/ });
  for (let i = 0; i < 120; i++) {
    await expect(reveal.or(more).or(start)).toBeVisible();
    if (await start.isVisible()) break;
    if (await more.isVisible()) {
      await more.click();
      continue;
    }
    await reveal.click();
    await page.keyboard.press('Digit4');
  }

  await start.click();
  for (let round = 0; round < 3; round++) {
    if (round === 0) {
      // Перематывать можно только после первого тика: до него таймер ещё не запомнил начало
      await expect(page.getByRole('timer')).toContainText(/2:5\d/);
      await page.clock.fastForward('03:00');
    } else await page.getByRole('button', { name: 'Закончить раньше' }).click();
    if (round < 2) await page.getByRole('button', { name: /^Круг/ }).click();
  }
  await expect(page.getByText('Образец ответа')).toBeVisible();
  await expect(page.locator('.ds-rating')).toHaveCount(0);
  const items = page.getByRole('checkbox');
  await expect(items).toHaveCount(4);
  for (let i = 0; i < 3; i++) await items.nth(i).click();
  await expect(items.first()).toHaveAttribute('aria-checked', 'true');
  const sent = page.waitForRequest((request) => request.url().endsWith('/api/events') && (request.postData() ?? '').includes('"kind":"speaking"'));
  await page.getByRole('button', { name: 'Далее', exact: true }).click();
  const events = (await sent).postDataJSON().events as Array<{ kind: string; rating: number; activeMs: number }>;
  const speaking = events.find((event) => event.kind === 'speaking')!;
  expect(speaking.rating).toBe(3);
  expect(speaking.activeMs).toBeGreaterThanOrEqual(3 * 60_000);
  await expect(page.getByText(/Занятие закончено|Порция готова/)).toBeVisible();
});
