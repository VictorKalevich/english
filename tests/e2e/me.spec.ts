import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

test('выгрузка файлом и удаление аккаунта; повторный вход — с нуля', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'достаточно одного браузера');
  const email = `delete-${Date.now()}@example.test`;
  await page.request.post('/api/dev/login', { data: { email } });
  await page.goto('/session');
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await page.keyboard.press('Digit3');

  await page.goto('/me');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Выгрузить мои данные' }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^english-coach-export-/);
  // Ответ ещё ждал пачку: перед выгрузкой он отправлен (FR-123)
  expect(JSON.parse(readFileSync(await file.path(), 'utf8')).events).toHaveLength(1);

  await page.getByRole('button', { name: 'Удалить аккаунт' }).click();
  await page.getByRole('button', { name: 'Удалить навсегда' }).click();
  await expect(page.getByRole('button', { name: 'Войти через Google' })).toBeVisible();

  await page.request.post('/api/dev/login', { data: { email } });
  const state = await (await page.request.get('/api/state')).json();
  expect(state.states).toEqual([]);
  expect(state.days).toEqual([]);
});
