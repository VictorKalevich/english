import { expect, test, type Page } from '@playwright/test';

const CACHE = 'english-coach-v1';

/** Что лежит в хранилищах файлов: контент в IndexedDB и кеш service worker'а. */
function stored(page: Page): Promise<{ content: string[]; cached: string[] }> {
  return page.evaluate(async (name) => {
    const content = await new Promise<string[]>((resolve, reject) => {
      const open = indexedDB.open('english-coach-content');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const request = open.result.transaction('files').objectStore('files').getAllKeys();
        request.onsuccess = () => resolve(request.result as string[]);
      };
    });
    const cached = (await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname);
    return { content, cached };
  }, CACHE);
}

test('файлы прошлых версий удаляются через час, нужные остаются (FR-127)', async ({ page }, info) => {
  await page.request.post('/api/dev/login', { data: { email: `cleanup-${info.project.name}-${crypto.randomUUID()}@example.test` } });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Начать занятие' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('english-coach-files'))).not.toBeNull();
  const manifest = (await stored(page)).content.find((file) => file.startsWith('manifest.'))!;

  const plant = (hoursAgo: number) =>
    page.evaluate(
      async ({ name, manifest, since }) => {
        const cache = await caches.open(name);
        for (const path of ['/', '/assets/index-old.js', '/content/topics/old.000.json', `/content/${manifest}`]) await cache.put(path, new Response('{}'));
        await new Promise((resolve) => {
          const open = indexedDB.open('english-coach-content');
          open.onsuccess = () => {
            const tx = open.result.transaction('files', 'readwrite');
            tx.objectStore('files').put({}, 'topics/old.000.json');
            tx.oncomplete = resolve;
          };
        });
        localStorage.setItem('english-coach-files', JSON.stringify({ ...JSON.parse(localStorage.getItem('english-coach-files')!), since }));
      },
      { name: CACHE, manifest, since: Date.now() - hoursAgo * 3_600_000 },
    );

  await plant(0.5);
  const fresh = page.waitForResponse('**/api/state');
  await page.reload();
  await fresh;
  await expect(page.getByRole('button', { name: 'Начать занятие' })).toBeVisible();
  expect((await stored(page)).content).toContain('topics/old.000.json');

  await plant(2);
  await page.reload();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('english-coach-files')!).cleaned)).toBe(true);
  const { content, cached } = await stored(page);
  expect(content).toContain(manifest);
  expect(content).not.toContain('topics/old.000.json');
  // WebKit в тестах сам теряет Cache Storage при перезагрузке страницы
  if (info.project.name === 'chromium') expect(cached.sort()).toEqual(['/', `/content/${manifest}`]);
});
