import { expect, test } from '@playwright/test';

test('без сети порция продолжается, ответы уходят после возврата сети (SC-004)', async ({ page, context }, info) => {
  await page.request.post('/api/dev/login', { data: { email: `offline-${info.project.name}-${crypto.randomUUID()}@example.test` } });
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

test('отправка, зависшая при обрыве сети, начинается заново, когда сеть вернулась (SC-004)', async ({ page }, info) => {
  await page.request.post('/api/dev/login', { data: { email: `stuck-${info.project.name}-${crypto.randomUUID()}@example.test` } });
  let attempts = 0;
  await page.route('**/api/events', async (route) => {
    attempts += 1;
    // Первый запрос остаётся без ответа, как при обрыве сети посреди отправки
    if (attempts > 1) await route.continue();
  });
  await page.goto('/session');
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await page.getByRole('button', { name: /^Трудно/ }).click();
  await expect.poll(() => attempts).toBe(1);
  // Отправка ещё идёт, а не сорвалась — тревожить ученика рано (FR-037)
  await expect(page.locator('.ds-sync')).toHaveCount(0);

  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(async () => (await (await page.request.get('/api/me/export')).json()).events.length).toBe(1);
  await expect(page.locator('.ds-sync')).toHaveCount(0);
});

test('неудачная отправка повторяется сама, без новых ответов (SC-004)', async ({ page }, info) => {
  await page.request.post('/api/dev/login', { data: { email: `retry-${info.project.name}-${crypto.randomUUID()}@example.test` } });
  let attempts = 0;
  await page.route('**/api/events', async (route) => {
    attempts += 1;
    if (attempts > 1) await route.continue();
    else await route.abort('connectionfailed');
  });
  await page.goto('/session');
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await page.getByRole('button', { name: /^Трудно/ }).click();
  await expect(page.locator('.ds-sync')).toBeVisible();
  await expect(page.locator('.ds-sync')).toBeHidden({ timeout: 10_000 });
});
