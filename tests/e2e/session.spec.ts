import { expect, test, type Page } from '@playwright/test';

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
