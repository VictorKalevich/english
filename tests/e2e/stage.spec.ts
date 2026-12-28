import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { dayKey } from '../../src/shared/plan/day.ts';

const TOPICS = 'content/topics/2';
const core = readdirSync(TOPICS)
  .flatMap((file) => (JSON.parse(readFileSync(`${TOPICS}/${file}`, 'utf8')) as { items: Array<{ id: string; group: string }> }).items)
  .filter((item) => item.group === 'core')
  .map((item) => item.id);

test('экран этапа показывает, где ученик на дорожке собеседований (FR-116)', async ({ page }, info) => {
  await page.request.post('/api/dev/login', { data: { email: `track-${info.project.name}-${Date.now()}@example.test` } });
  await page.goto('/stage');
  await expect(page.getByText('Дорожка собеседований')).toBeVisible();
  await expect(page.getByText('Сейчас: О себе')).toBeVisible();
  await expect(page.getByText('тема 1 из 13')).toBeVisible();
});

test('последний этап: контрольное задание открывается по порогу, время кругов засчитывается целиком (FR-027, FR-032)', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'длинный сценарий достаточно проверить в одном браузере');
  // Часы страницы убегут вперёд на 10 минут, а сервер не принимает ответы из будущего
  await page.clock.install({ time: Date.now() - 15 * 60_000 });
  await page.request.post('/api/dev/login', { data: { email: `stage-${Date.now()}@example.test` } });
  const now = new Date();
  const seed = (subjectId: string, fields: object) => ({
    id: crypto.randomUUID(),
    subjectId,
    answeredAt: now.toISOString(),
    dayKey: dayKey(now, now.getTimezoneOffset()),
    activeMs: 0,
    sessionId: 'seed',
    portionNo: 1,
    device: 'other',
    ...fields,
  });
  const events = [
    seed('s1.control.everyday-topics', { kind: 'stage_control', exercise: 'stage_control', rating: 3 }),
    ...core.map((id) => seed(id, { kind: 'known' })),
  ];
  for (let i = 0; i < events.length; i += 50) {
    const batch = events.slice(i, i + 50);
    const res = await page.request.post('/api/events', { data: { events: batch } });
    expect((await res.json()).accepted).toHaveLength(batch.length);
  }

  await page.goto('/stage');
  await expect(page.getByText('Это последний этап в текущей партии контента')).toBeVisible();
  await page.getByRole('button', { name: 'Пройти контрольное задание' }).click();
  await page.getByRole('button', { name: /^Начать ·/ }).click();
  for (let topic = 1; topic <= 5; topic++) {
    // Перематывать можно только после первого тика: до него таймер ещё не запомнил начало
    await expect(page.getByRole('timer')).toContainText(new RegExp(`Тема ${topic} из 5.*1:5\\d`));
    await page.clock.fastForward('02:00');
    if (topic < 5) await page.getByRole('button', { name: /^Тема/ }).click();
  }

  const sent = page.waitForRequest((request) => request.url().endsWith('/api/events') && (request.postData() ?? '').includes('"stage_control"'));
  await page.getByRole('button', { name: 'Пройдено' }).click();
  const [event] = (await sent).postDataJSON().events as Array<{ rating: number; activeMs: number }>;
  expect(event!.rating).toBe(3);
  expect(event!.activeMs).toBeGreaterThanOrEqual(10 * 60_000);
  await expect(page.getByText('Этап 2 пройден!')).toBeVisible();
  await expect(page.getByText('Порог этапа достигнут')).toBeVisible();
});
