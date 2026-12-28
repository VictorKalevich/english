import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { dayKey } from '../../src/shared/plan/day.ts';

const topic = JSON.parse(readFileSync('content/topics/1/010-small-talk-basics.json', 'utf8')) as { items: Array<{ id: string; group: string }> };

test('минимальный день без повторов добирается новыми выражениями', async ({ page }, info) => {
  await page.request.post('/api/dev/login', { data: { email: `minimal-${info.project.name}-${Date.now()}@example.test` } });
  await page.goto('/');
  await page.getByRole('button', { name: /^Минимальный день/ }).click();
  await expect(page.getByText('Проверка темы · 1 из 5')).toBeVisible();
  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: 'Показать ответ' }).click();
    await page.getByRole('button', { name: /^Трудно/ }).click();
  }
  await expect(page.getByText('Repeat after the speaker')).toBeVisible();
});

test('минимальный день, когда на сегодня всё пройдено, объясняет причину и ведёт в обычное занятие', async ({ page }, info) => {
  await page.request.post('/api/dev/login', { data: { email: `minimal-done-${info.project.name}-${Date.now()}@example.test` } });
  const now = new Date();
  const events = topic.items
    .filter((item) => item.group !== 'recognition')
    .slice(0, 8)
    .map((item) => ({
      id: crypto.randomUUID(),
      subjectId: item.id,
      kind: 'review',
      exercise: 'shadow',
      rating: 4,
      answeredAt: now.toISOString(),
      dayKey: dayKey(now, now.getTimezoneOffset()),
      activeMs: 5000,
      sessionId: 'seed',
      portionNo: 1,
      device: 'other',
    }));
  const seeded = await page.request.post('/api/events', { data: { events } });
  expect((await seeded.json()).accepted).toHaveLength(8);

  await page.goto('/');
  await page.getByRole('button', { name: /^Минимальный день/ }).click();
  await expect(page.getByText('Повторов и новых на сегодня нет')).toBeVisible();
  await expect(page.getByText('На сегодня всё')).toBeHidden();

  await page.getByRole('button', { name: 'Начать обычное занятие' }).click();
  await expect(page.locator('.ds-exercise')).toBeVisible();
  await expect(page).toHaveURL(/\/session$/);
});
