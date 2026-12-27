import { expect, test } from '@playwright/test';

test('минимальный день без повторов объясняет причину и ведёт в обычное занятие', async ({ page }, info) => {
  await page.request.post('/api/dev/login', { data: { email: `minimal-${info.project.name}-${Date.now()}@example.test` } });
  await page.goto('/');
  await page.getByRole('button', { name: /^Минимальный день/ }).click();
  await expect(page.getByText('Повторов на сегодня нет')).toBeVisible();
  await expect(page.getByText('На сегодня всё')).toBeHidden();
  await expect(page.getByText(/8 новых/)).toBeVisible();

  await page.getByRole('button', { name: 'Начать обычное занятие' }).click();
  await expect(page.locator('.ds-exercise')).toBeVisible();
  await expect(page).toHaveURL(/\/session$/);
});
