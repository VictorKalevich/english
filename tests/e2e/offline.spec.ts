import { expect, test } from '@playwright/test';

test('без сети порция продолжается, ответы уходят после возврата сети (SC-004)', async ({ page, context }, info) => {
  await page.request.post('/api/dev/login', { data: { email: `offline-${info.project.name}-${Date.now()}@example.test` } });
  await page.goto('/session');
  const reveal = page.getByRole('button', { name: /^(Показать ответ|Повторил вслух)$/ });
  const answer = async () => {
    await reveal.click();
    await page.getByRole('button', { name: /^Трудно/ }).click();
  };

  await answer();
  await context.setOffline(true);
  await answer();
  await answer();
  await expect(page.locator('.ds-sync')).toBeVisible();
  await expect(page.locator('.ds-exercise')).toBeVisible();

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('.ds-sync')).toBeHidden({ timeout: 10_000 });

  const state = await (await page.request.get('/api/state')).json();
  expect(state.days[0].portions).toBe(1);
  expect(state.days[0].activeSeconds).toBeGreaterThanOrEqual(0);
});
