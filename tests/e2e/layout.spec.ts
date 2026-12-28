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
  // Одним замером: экран в это время может плавно прокручиваться
  const [portion, topic] = await page.evaluate(() =>
    ['.ds-portion', '.ds-topic'].map((selector) => document.querySelector(selector)!.getBoundingClientRect().toJSON() as DOMRect),
  );
  expect(topic!.y).toBe(portion!.y);
  expect(topic!.x).toBeGreaterThan(portion!.right);
  expect((await box(page.locator('.ds-exercise'))).width).toBeGreaterThan(900);
  // Если текст длинный, экран сам плавно подводит оценки
  await expect
    .poll(async () => (await box(page.locator('.ds-rating'))).bottom <= (await box(page.locator('.ds-dock'))).y)
    .toBe(true);
});

test('на телефоне начало занятия, эталон и оценки видны без прокрутки (FR-038)', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'раскладка для телефона');
  await page.request.post('/api/dev/login', { data: { email: `phone-${crypto.randomUUID()}@example.test` } });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Начать занятие' })).toBeInViewport({ ratio: 1 });
  await page.getByRole('button', { name: 'Начать занятие' }).click();

  const reveal = page.getByRole('button', { name: /^(Показать ответ|Повторил вслух)$/ });
  // Пять заданий проверки темы и первые новые выражения
  for (let i = 0; i < 8; i++) {
    await expect(reveal).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await reveal.click();
    await expect(page.locator('.ds-exercise__answer')).toBeInViewport({ ratio: 1 });
    await expect
      .poll(async () => (await box(page.locator('.ds-rating'))).bottom <= (await box(page.locator('.ds-dock'))).y)
      .toBe(true);
    await page.getByRole('button', { name: /^Трудно/ }).click();
  }
});

test('описание темы видно на первом задании проверки, дальше открывается кнопкой (FR-019)', async ({ page }) => {
  await openRevealed(page, 'topic');
  const benefit = page.locator('.ds-topic .ds-text-sm');
  await expect(benefit).toBeVisible();
  await page.getByRole('button', { name: /^Трудно/ }).click();
  await expect(page.getByText('Проверка темы · 2 из 5')).toBeVisible();
  await expect(benefit).toBeHidden();
  await page.getByRole('button', { name: 'О теме' }).click();
  await expect(benefit).toBeVisible();
});
