import { expect, test } from '@playwright/test';

test('сообщение о проблеме доходит до администратора; регистрация переключается', async ({ browser }, info) => {
  test.skip(info.project.name !== 'chromium', 'сценарий администратора достаточно проверить в одном браузере');
  const learnerContext = await browser.newContext();
  const learner = await learnerContext.newPage();
  await learner.request.post('/api/dev/login', { data: { email: `reporter-${Date.now()}@example.test` } });
  await learner.goto('/session');
  await learner.getByRole('button', { name: 'Показать ответ' }).click();
  await learner.getByRole('button', { name: 'Сообщить о проблеме' }).click();
  await learner.getByRole('button', { name: 'Ошибка в переводе' }).click();
  const comment = `e2e-${Date.now()}`;
  await learner.getByLabel('Комментарий (необязательно)').fill(comment);
  await learner.getByRole('button', { name: 'Отправить' }).click();
  await expect(learner.getByText('Спасибо! Сообщение сохранено')).toBeVisible();

  const adminContext = await browser.newContext();
  const admin = await adminContext.newPage();
  await admin.request.post('/api/dev/login', { data: { email: 'admin@example.test' } });
  await admin.goto('/admin');
  await expect(admin.getByText(comment)).toBeVisible();
  await expect(admin.getByText(/reporter-/)).toBeHidden();

  const toggle = admin.getByRole('button', { name: /^(Открыта|Закрыта)$/ });
  const before = await toggle.textContent();
  await toggle.click();
  await expect(toggle).not.toHaveText(before!);
  await toggle.click();
  await expect(toggle).toHaveText(before!);
});
