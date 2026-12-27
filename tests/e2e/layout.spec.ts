import { expect, test, type Locator, type Page } from '@playwright/test';

async function box(locator: Locator) {
  const rect = await locator.boundingBox();
  if (!rect) throw new Error('элемент не виден');
  return { ...rect, bottom: rect.y + rect.height, right: rect.x + rect.width };
}

async function openRevealed(page: Page, name: string) {
  await page.request.post('/api/dev/login', { data: { email: `${name}-${crypto.randomUUID()}@example.test` } });
  await page.goto('/session');
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.locator('.ds-rating')).toBeVisible();
}

test('«Закончить на сегодня» всегда на экране и не закрывает последние кнопки (FR-038)', async ({ page }) => {
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 480 });
  await openRevealed(page, 'dock');
  const finish = page.getByRole('button', { name: 'Закончить на сегодня' });
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(finish).toBeInViewport({ ratio: 1 });

  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(finish).toBeInViewport({ ratio: 1 });
  const last = await box(page.getByRole('button', { name: 'Сообщить о проблеме' }));
  expect(last.bottom).toBeLessThanOrEqual((await box(page.locator('.ds-dock'))).y);

  await finish.click();
  await expect(page.getByText('Занятие закончено')).toBeVisible();
});

test('на компьютере порция и тема в одном ряду, кнопки оценки видны без прокрутки (FR-038)', async ({ page, isMobile }) => {
  test.skip(isMobile, 'раскладка для компьютера');
  await page.setViewportSize({ width: 1280, height: 640 });
  await openRevealed(page, 'wide');
  const portion = await box(page.locator('.ds-portion'));
  const topic = await box(page.locator('.ds-topic'));
  expect(topic.y).toBe(portion.y);
  expect(topic.x).toBeGreaterThan(portion.right);
  expect((await box(page.locator('.ds-exercise'))).width).toBeGreaterThan(900);
  expect((await box(page.locator('.ds-rating'))).bottom).toBeLessThanOrEqual((await box(page.locator('.ds-dock'))).y);
});
