import { expect, test, type Page } from '@playwright/test';

const STATE = '**/api/state';
const API = (url: URL) => url.pathname.startsWith('/api/');
const CONTENT = (url: URL) => url.pathname.startsWith('/content/');
const greeting = (page: Page) => page.getByRole('heading', { name: 'Привет, Тестовый!' });
const startButton = (page: Page) => page.getByRole('button', { name: 'Начать занятие' });
const loginButton = (page: Page) => page.getByRole('button', { name: 'Войти через Google' });

async function login(page: Page, name: string): Promise<string> {
  const email = `${name}-${crypto.randomUUID()}@example.test`;
  await page.request.post('/api/dev/login', { data: { email } });
  return email;
}

async function answerOne(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^(Показать ответ|Повторил вслух)$/ }).click();
  await page.getByRole('button', { name: /^Трудно/ }).click();
}

/** Пять ответов — пачка, которая уходит сразу (specs/016-cloudflare-load, FR-121). */
async function answerBatch(page: Page) {
  for (let i = 0; i < 5; i++) await answerOne(page);
}

/** Открывает главный экран и ждёт, пока копия прогресса ляжет на устройство. */
async function openHome(page: Page): Promise<void> {
  await page.goto('/');
  await expect(startButton(page)).toBeEnabled();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise((resolve) => {
            const request = indexedDB.open('english-coach-state');
            request.onsuccess = () => {
              const db = request.result;
              const get = db.transaction('state').objectStore('state').get('snapshot.v1');
              get.onsuccess = () => (db.close(), resolve(Boolean(get.result)));
            };
          }),
      ),
    )
    .toBe(true);
}

test('открытие: один запрос к серверу, а экран из копии появляется до его ответа', async ({ page }) => {
  await login(page, 'open');
  const requests: string[] = [];
  page.on('request', (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/')) requests.push(pathname);
  });
  await openHome(page);
  expect(requests).toEqual(['/api/state']);

  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(STATE, async (route) => {
    await held;
    await route.continue();
  });
  await page.reload();
  await expect(greeting(page)).toBeVisible();
  await expect(startButton(page)).toBeEnabled();
  const answered = page.waitForResponse(STATE);
  release();
  expect((await answered).status()).toBe(200);
  await expect(page.getByText('Нет связи с сервером')).toHaveCount(0);
});

test('без сервера: занятие начинается по копии, ответы уходят, когда связь вернулась', async ({ page }) => {
  await login(page, 'cold');
  await page.goto('/session');
  await answerOne(page);
  await expect(page.locator('.ds-sync')).toBeHidden();
  await page.getByRole('button', { name: 'Закончить на сегодня' }).click();
  await page.getByRole('button', { name: 'На главный' }).click();
  await expect(startButton(page)).toBeEnabled();

  await page.route(API, (route) => route.abort('connectionfailed'));
  await page.reload();
  await expect(greeting(page)).toBeVisible();
  await expect(page.getByText('Нет связи с сервером. Показан прогресс')).toBeVisible();
  await startButton(page).click();
  await answerOne(page);
  await answerOne(page);
  await expect(page.locator('.ds-sync')).toHaveText('Не отправлено: 2');

  // Перезагрузка не теряет ни ответы, ни место в занятии
  await page.reload();
  await expect(page.locator('.ds-sync')).toHaveText('Не отправлено: 2');
  await expect(page.locator('.ds-exercise')).toBeVisible();

  await page.unroute(API);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.locator('.ds-sync')).toBeHidden({ timeout: 10_000 });
  const exported = await (await page.request.get('/api/me/export')).json();
  expect(exported.events).toHaveLength(3);
});

test('без сервера и без текстов заданий: понятное сообщение вместо вечной загрузки', async ({ page }) => {
  await login(page, 'texts');
  await openHome(page);
  await page.route(API, (route) => route.abort('connectionfailed'));
  await page.route(CONTENT, (route) => route.abort('connectionfailed'));
  await page.reload();
  await startButton(page).click();
  await expect(page.getByText('Не получилось собрать занятие')).toBeVisible();

  await page.unroute(API);
  await page.unroute(CONTENT);
  await page.getByRole('button', { name: 'Попробовать ещё раз' }).click();
  await expect(page.locator('.ds-exercise')).toBeVisible();
});

test('без сервера и без копии: сообщение, а после возврата связи — вход', async ({ page }) => {
  await page.route(STATE, (route) => route.abort('connectionfailed'));
  await page.goto('/');
  await expect(page.getByText('Нет связи с сервером')).toBeVisible();
  await page.unroute(STATE);
  await page.getByRole('button', { name: 'Попробовать ещё раз' }).click();
  await expect(loginButton(page)).toBeVisible();
});

test('выход удаляет копию и неотправленные ответы: следующему ученику они не достаются', async ({ page }) => {
  await login(page, 'first');
  await page.goto('/session');
  await page.route('**/api/events', (route) => route.abort('connectionfailed'));
  await answerBatch(page);
  await expect(page.locator('.ds-sync')).toBeVisible();
  await page.goto('/');

  // Без связи выйти нельзя: сессия осталась бы открытой
  await page.route('**/api/auth/sign-out', (route) => route.abort('connectionfailed'));
  await page.getByRole('button', { name: 'Выйти' }).click();
  await page.getByRole('button', { name: 'Всё равно выйти' }).click();
  await expect(page.getByText('Не удалось выйти — проверь связь')).toBeVisible();
  await expect(greeting(page)).toBeVisible();

  await page.unroute('**/api/auth/sign-out');
  await page.getByRole('button', { name: 'Выйти' }).click();
  await page.getByRole('button', { name: 'Всё равно выйти' }).click();
  await expect(loginButton(page)).toBeVisible();

  await page.route(STATE, (route) => route.abort('connectionfailed'));
  await page.goto('/');
  await expect(page.getByText('Нет связи с сервером')).toBeVisible();
  await expect(greeting(page)).toHaveCount(0);

  await page.unroute(STATE);
  await page.unroute('**/api/events');
  await login(page, 'second');
  await openHome(page);
  await expect(page.locator('.ds-sync')).toHaveCount(0);
  const exported = await (await page.request.get('/api/me/export')).json();
  expect(exported.events).toEqual([]);
});

test('сессия закончилась: вход вместо копии, ответы ждут того же ученика и не уходят другому', async ({ page, context }) => {
  const email = await login(page, 'expired');
  await page.goto('/session');
  await page.route('**/api/events', (route) => route.abort('connectionfailed'));
  await answerBatch(page);
  await expect(page.locator('.ds-sync')).toBeVisible();

  await context.clearCookies();
  await page.goto('/');
  await expect(loginButton(page)).toBeVisible();
  await page.unroute('**/api/events');

  await page.request.post('/api/dev/login', { data: { email } });
  await page.goto('/');
  await expect(greeting(page)).toBeVisible();
  await expect.poll(async () => (await (await page.request.get('/api/me/export')).json()).events.length).toBe(5);

  await page.route('**/api/events', (route) => route.abort('connectionfailed'));
  await page.goto('/session');
  await answerBatch(page);
  await expect(page.locator('.ds-sync')).toBeVisible();
  await context.clearCookies();
  await page.goto('/');
  await expect(loginButton(page)).toBeVisible();
  await page.unroute('**/api/events');
  await login(page, 'other');
  await openHome(page);
  await expect(page.locator('.ds-sync')).toHaveCount(0);
  expect((await (await page.request.get('/api/me/export')).json()).events).toEqual([]);
});

test('в соседней вкладке вошёл другой: ответы прежнего ученика к нему не попадают (FR-128)', async ({ page }) => {
  await login(page, 'before');
  await openHome(page);
  await page.route('**/api/events', (route) => route.abort('connectionfailed'));
  await page.goto('/session');
  await answerBatch(page);
  await expect(page.locator('.ds-sync')).toBeVisible();
  await page.unroute('**/api/events');

  // Открытая страница, копия прогресса и ответы — прежнего ученика, а сессия уже чужая: страница откроется заново сама
  await login(page, 'after');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(startButton(page)).toBeEnabled({ timeout: 10_000 });
  await expect(page.locator('.ds-sync')).toHaveCount(0);
  await openHome(page);
  const exported = await (await page.request.get('/api/me/export')).json();
  expect(exported.events).toEqual([]);
  expect(exported.states ?? []).toEqual([]);
});
