import { expect, test } from '@playwright/test';

test('проверка темы на «Легко» засчитывает тему без изучения', async ({ page, isMobile }, info) => {
  await page.request.post('/api/dev/login', { data: { email: `known-${info.project.name}-${Date.now()}@example.test` } });
  await page.goto('/session');
  const topic = page.getByText('Small talk basics', { exact: true });
  await expect(topic).toBeVisible();
  await expect(page.getByText('Проверка темы · 1 из 5')).toBeVisible();
  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: 'Показать ответ' }).click();
    if (isMobile) await page.getByRole('button', { name: /^Легко/ }).click();
    else await page.keyboard.press('Digit4');
  }
  await expect(page.getByText('Тема засчитана')).toBeVisible();
  // Новые выражения темы убраны из занятия — дальше тема этапа 2 из смеси 80/20, тоже с проверки.
  await expect(topic).toBeHidden();
  await expect(page.getByText('Проверка темы · 1 из 5')).toBeVisible();
});

test('«Я это знаю» и «Другая ошибка» во время занятия', async ({ page }, info) => {
  await page.request.post('/api/dev/login', { data: { email: `extras-${info.project.name}-${Date.now()}@example.test` } });
  await page.goto('/session');
  for (let i = 0; i < 5; i++) {
    await page.getByRole('button', { name: 'Показать ответ' }).click();
    await page.getByRole('button', { name: /^Трудно/ }).click();
  }
  // Первое новое выражение — повтор за диктором: оценивается знакомство с выражением, а не память (FR-009).
  await expect(page.getByText('Repeat after the speaker')).toBeVisible();
  await expect(page.getByText('Listen and repeat out loud')).toHaveClass('ds-eyebrow');
  await page.getByRole('button', { name: 'Повторил вслух' }).click();
  await expect(page.getByText('Оценивай не повтор, а само выражение')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Не вспомнил.*вижу впервые/ })).toBeVisible();
  await page.getByRole('button', { name: 'Другая ошибка' }).click();
  await page.getByRole('button', { name: 'Артикль' }).click();
  await expect(page.getByText(/Ошибка отмечена|Добавлено упражнение/)).toBeVisible();
  await page.getByRole('button', { name: 'Я это знаю' }).click();
  await expect(page.getByText('Выражение вернётся для проверки через 4 недели')).toBeVisible();
});
