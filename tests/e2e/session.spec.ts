import { expect, test, type Page } from '@playwright/test';
import { dayKey } from '../../src/shared/plan/day.ts';

async function login(page: Page, email: string) {
  const res = await page.request.post('/api/dev/login', { data: { email } });
  expect(res.ok()).toBeTruthy();
}

test('занятие: подсказка, перевод, эталон, оценка, итог со следующим занятием', async ({ page, isMobile }, info) => {
  await login(page, `e2e-${info.project.name}-${Date.now()}@example.test`);
  await page.goto('/');
  await expect(page.getByText('Следующее занятие')).toBeVisible();
  await page.getByRole('button', { name: 'Начать занятие' }).click();

  await expect(page.locator('.ds-exercise')).toBeVisible();
  await page.getByRole('button', { name: 'По-русски' }).first().click();
  await expect(page.locator('.ds-exercise__translation').first()).toBeVisible();

  const reveal = page.getByRole('button', { name: /^(Показать ответ|Повторил вслух)$/ });
  const portionDone = page.getByText('Порция готова');
  for (let i = 0; i < 30; i++) {
    await expect(reveal.or(portionDone)).toBeVisible();
    if (await portionDone.isVisible()) break;
    await reveal.click();
    await expect(page.locator('.ds-rating')).toBeVisible();
    if (isMobile) await page.getByRole('button', { name: /^Хорошо/ }).click();
    else await page.keyboard.press(i % 4 === 0 ? 'Digit2' : 'Digit3');
  }

  await expect(page.getByText('Порция готова')).toBeVisible();
  await page.getByRole('button', { name: 'Закончить' }).click();
  await expect(page.getByText('Занятие закончено')).toBeVisible();
  await expect(page.getByText('Следующее занятие')).toBeVisible();

  await expect
    .poll(async () => (await (await page.request.get('/api/state')).json()).states.length, { timeout: 10_000 })
    .toBeGreaterThan(0);
});

test('своё предложение показывает выражение до ответа (FR-015)', async ({ page }, info) => {
  await login(page, `own-${info.project.name}-${Date.now()}@example.test`);
  const at = new Date(Date.now() - 50 * 86_400_000);
  const seeded = await page.request.post('/api/events', {
    data: {
      events: [
        {
          id: crypto.randomUUID(),
          subjectId: 'small-talk-basics.how-is-it-going',
          kind: 'known_check',
          exercise: 'cue',
          rating: 4,
          answeredAt: at.toISOString(),
          dayKey: dayKey(at, at.getTimezoneOffset()),
          activeMs: 5000,
          sessionId: 'seed',
          portionNo: 1,
          device: 'other',
        },
      ],
    },
  });
  expect((await seeded.json()).states[0].rung).toBe(4);

  await page.goto('/session');
  await expect(page.getByText('Своё предложение')).toBeVisible();
  await expect(page.getByText('Скажи с этим выражением:')).toBeVisible();
  await expect(page.locator('.ds-exercise__target')).toHaveText("How's it going");
  await expect(page.getByRole('button', { name: 'Показать ответ' })).toBeVisible();
});
