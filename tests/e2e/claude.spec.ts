import { expect, test } from '@playwright/test';

const REVIEW = `Well done! Here is your list:
my phrase = better phrase
I have 5 years experience = I have five years of experience
I am agree with you = I agree with you
He explain me the task → He explained the task to me`;

test('разбор с Claude: скопировать задание, вставить ответ, повторить фразу в занятии, удалить', async ({ page, context }, info) => {
  await page.request.post('/api/dev/login', { data: { email: `claude-${crypto.randomUUID()}@example.test` } });
  const chromium = info.project.name === 'chromium';
  if (chromium) await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  await page.getByRole('button', { name: 'Разбор с Claude' }).click();

  const copy = page.getByRole('button', { name: 'Скопировать для Claude' });
  await expect(copy).toBeEnabled();
  await copy.click();
  if (chromium) {
    await expect(page.getByText('Скопировано')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('my phrase = better phrase');
  }

  const field = page.getByLabel('Ответ Claude целиком или только список');
  await field.fill('No list here');
  await expect(page.getByText('Фраз не нашлось')).toBeVisible();
  await field.fill(REVIEW);
  await expect(page.getByRole('checkbox')).toHaveCount(3);
  await page.getByRole('checkbox', { name: /I agree with you/ }).click();
  await page.getByRole('button', { name: 'Добавить 2 фразы в повторения' }).click();
  await expect(page.getByText('Мои фразы · 2')).toBeVisible();
  await expect(field).toHaveValue('');

  // Уже добавленное второй раз не предлагается
  await field.fill('I have 5 years experience = I have five years of experience');
  await expect(page.getByText('Все эти фразы уже добавлены')).toBeVisible();

  await page.goto('/session');
  await expect(page.getByText('твоя фраза')).toBeVisible();
  await expect(page.getByText('I have 5 years experience')).toBeVisible();
  await page.getByRole('button', { name: 'Показать ответ' }).click();
  await expect(page.locator('.ds-exercise__answer')).toContainText('I have five years of experience');
  await expect(page.getByRole('button', { name: 'Сообщить о проблеме' })).toHaveCount(0);
  await page.getByRole('button', { name: /^Хорошо/ }).click();
  await expect(page.getByText('He explain me the task')).toBeVisible();

  // Фраза удалена, пока занятие начато: её задания из очереди пропадают
  await page.goto('/claude');
  await page.getByRole('button', { name: 'Удалить: He explained the task to me' }).click();
  await expect(page.getByText('Мои фразы · 1')).toBeVisible();
  await page.goto('/session');
  await expect(page.locator('.ds-exercise')).toBeVisible();
  await expect(page.getByText('He explain me the task')).toHaveCount(0);
});

test('браузер не дал скопировать — задание показано текстом', async ({ page }) => {
  await page.request.post('/api/dev/login', { data: { email: `claude-copy-${crypto.randomUUID()}@example.test` } });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: () => Promise.reject(new Error('denied')) } });
  });
  await page.goto('/claude');
  await page.getByRole('button', { name: 'Скопировать для Claude' }).click();
  await expect(page.getByLabel(/Браузер не дал скопировать/)).toHaveValue(/You are my English speaking coach/);
});

test('без связи фразы не добавляются, а текст остаётся в поле', async ({ page }) => {
  await page.request.post('/api/dev/login', { data: { email: `claude-off-${crypto.randomUUID()}@example.test` } });
  await page.goto('/claude');
  await page.route('**/api/cards', (route) => route.abort('connectionfailed'));
  const field = page.getByLabel('Ответ Claude целиком или только список');
  await field.fill('I am agree with you = I agree with you');
  await page.getByRole('button', { name: /^Добавить 1 фразу/ }).click();
  await expect(page.getByText('Не получилось добавить')).toBeVisible();
  await expect(field).toHaveValue('I am agree with you = I agree with you');
});
