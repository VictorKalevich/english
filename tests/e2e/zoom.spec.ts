import { expect, test, type CDPSession, type Page } from '@playwright/test';

test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });

const scale = (page: Page) => page.evaluate(() => window.visualViewport!.scale);
const viewport = (page: Page) => page.locator('meta[name="viewport"]').getAttribute('content');

async function doubleTap(page: Page, x: number, y: number) {
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
}

async function spreadFingers(cdp: CDPSession) {
  const fingers = (gap: number) => [
    { x: 200 - gap, y: 400, id: 0 },
    { x: 200 + gap, y: 400, id: 1 },
  ];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(40) });
  for (let gap = 45; gap <= 90; gap += 5) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(gap) });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

test('двойное касание не увеличивает страницу и возвращает исходный масштаб', async ({ page, context }, info) => {
  test.skip(info.project.name !== 'chromium', 'жест двумя пальцами в тестах есть только в Chromium');
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Войти через Google' })).toBeVisible();
  const initial = await viewport(page);

  await doubleTap(page, 200, 500);
  await page.waitForTimeout(500);
  expect(await scale(page)).toBe(1);

  const cdp = await context.newCDPSession(page);
  await spreadFingers(cdp);
  await expect.poll(() => scale(page)).toBeGreaterThan(1.5);

  await page.touchscreen.tap(200, 500);
  await page.waitForTimeout(500);
  expect(await scale(page)).toBeGreaterThan(1.5);

  await doubleTap(page, 200, 500);
  await expect.poll(() => scale(page)).toBeCloseTo(1, 2);
  await expect.poll(() => viewport(page)).toBe(initial);

  await spreadFingers(cdp);
  await expect.poll(() => scale(page)).toBeGreaterThan(1.5);
});

test('сброс масштаба в Safari: минимум поднимается до текущего масштаба, затем опускается до 1', async ({ page }) => {
  await page.goto('/login');
  const button = page.getByRole('button', { name: 'Войти через Google' });
  await expect(button).toBeVisible();
  expect(await button.evaluate((el) => getComputedStyle(el).touchAction)).toBe('manipulation');
  const initial = await viewport(page);
  await page.evaluate(() => {
    Object.defineProperty(window.visualViewport!, 'scale', { value: 2.5 });
    const seen: string[] = ((window as unknown as { seen: string[] }).seen = []);
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')!;
    new MutationObserver(() => seen.push(meta.content)).observe(meta, { attributes: true });
  });
  await doubleTap(page, 200, 500);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { seen: string[] }).seen))
    .toEqual([`${initial}, minimum-scale=2.5`, `${initial}, minimum-scale=1, maximum-scale=1`, initial]);
});
