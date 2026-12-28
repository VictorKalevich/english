import { expect, test } from '@playwright/test';

test('в конце занятия — говорение: круги с таймером, образец, чек-лист, оценка по отметкам', async ({ page }, info) => {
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
  await expect(page.locator('.ds-rating')).toHaveCount(0);
  const items = page.getByRole('checkbox');
  await expect(items).toHaveCount(4);
  for (let i = 0; i < 3; i++) await items.nth(i).click();
  await expect(items.first()).toHaveAttribute('aria-checked', 'true');
  const sent = page.waitForRequest((request) => request.url().endsWith('/api/events') && (request.postData() ?? '').includes('"kind":"speaking"'));
  await page.getByRole('button', { name: 'Далее', exact: true }).click();
  const events = (await sent).postDataJSON().events as Array<{ kind: string; rating: number }>;
  expect(events.find((event) => event.kind === 'speaking')?.rating).toBe(3);
  await expect(page.getByText(/Занятие закончено|Порция готова/)).toBeVisible();
});
