import { expect, test, type Page } from '@playwright/test';

async function answer(page: Page, times = 1) {
  for (let i = 0; i < times; i++) {
    await page.getByRole('button', { name: /^(Показать ответ|Повторил вслух)$/ }).click();
    await page.getByRole('button', { name: /^Трудно/ }).click();
  }
}

const savedEvents = async (page: Page) => (await (await page.context().request.get('/api/me/export')).json()).events.length;

test('без сети порция продолжается, ответы уходят после возврата сети (SC-004)', async ({ page, context }, info) => {
  await page.request.post('/api/dev/login', { data: { email: `offline-${info.project.name}-${crypto.randomUUID()}@example.test` } });
  await page.goto('/session');
  await answer(page);
  await context.setOffline(true);
  await answer(page, 2);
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
  await answer(page, 5);
  await expect.poll(() => attempts).toBe(1);
  // Отправка ещё идёт, а не сорвалась — тревожить ученика рано (FR-037)
  await expect(page.locator('.ds-sync')).toHaveCount(0);

  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect.poll(() => savedEvents(page)).toBe(5);
  await expect(page.locator('.ds-sync')).toHaveCount(0);
});

for (const failure of ['обрыв связи', 'ошибка сервера'] as const) {
  test(`неудачная отправка повторяется сама, без новых ответов: ${failure} (SC-004, FR-124)`, async ({ page }, info) => {
    await page.request.post('/api/dev/login', { data: { email: `retry-${info.project.name}-${crypto.randomUUID()}@example.test` } });
    let attempts = 0;
    await page.route('**/api/events', async (route) => {
      attempts += 1;
      if (attempts > 1) await route.continue();
      else if (failure === 'обрыв связи') await route.abort('connectionfailed');
      else await route.fulfill({ status: 503, contentType: 'text/html', body: 'Error 1102' });
    });
    await page.goto('/session');
    await answer(page, 5);
    await expect(page.locator('.ds-sync')).toBeVisible();
    await expect(page.locator('.ds-sync')).toBeHidden({ timeout: 10_000 });
    expect(await savedEvents(page)).toBe(5);
  });
}

test('ответы уходят пачкой по пять, а остаток — при закрытии вкладки (FR-121)', async ({ page }, info) => {
  await page.request.post('/api/dev/login', { data: { email: `batch-${info.project.name}-${crypto.randomUUID()}@example.test` } });
  const batches: number[] = [];
  page.on('request', (request) => {
    if (request.url().endsWith('/api/events')) batches.push((request.postDataJSON() as { events: unknown[] }).events.length);
  });
  await page.goto('/session');
  await answer(page, 4);
  expect(batches).toEqual([]);
  await answer(page);
  await expect.poll(() => savedEvents(page)).toBe(5);
  expect(batches).toEqual([5]);

  await answer(page, 2);
  expect(batches).toEqual([5]);
  await page.goto('about:blank');
  await expect.poll(() => savedEvents(page)).toBe(7);
});
