import { expect, test } from '@playwright/test';

test('вход: сбой сервера виден на странице, кнопку можно нажать снова', async ({ page }) => {
  await page.route('**/api/auth/sign-in/social', (route) => route.fulfill({ status: 500 }));
  await page.goto('/login');
  const button = page.getByRole('button', { name: 'Войти через Google' });
  await button.click();
  await expect(page.getByRole('alert')).toHaveText('Не получилось войти. Попробуйте ещё раз.');
  await expect(button).toBeEnabled();
});
