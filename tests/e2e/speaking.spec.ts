import { expect, test } from '@playwright/test';

test('в конце занятия — говорение: круги с таймером, образец, чек-лист, самооценка', async ({ page }, info) => {
  test.skip(info.project.name !== 'chromium', 'длинный сценарий достаточно проверить в одном браузере');
  test.setTimeout(120_000);
  await page.request.post('/api/dev/login', { data: { email: `speaking-${Date.now()}@example.test` } });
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
    await page.getByRole('button', { name: 'Закончить раньше' }).click();
    if (round < 2) await page.getByRole('button', { name: /^Круг/ }).click();
  }
  await expect(page.getByText('Образец ответа')).toBeVisible();
  await page.getByRole('checkbox').first().click();
  await expect(page.getByRole('checkbox').first()).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: /^Хорошо/ }).click();
  await expect(page.getByText(/Занятие закончено|Порция готова/)).toBeVisible();
});
