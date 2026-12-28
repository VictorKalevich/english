import { delMany, keys } from 'idb-keyval';
import { contentFiles } from '../../shared/content/manifest.ts';
import type { Manifest } from '../../shared/content/types.ts';
import { contentStore } from './loader.ts';

/** Кеш service worker'а (public/sw.js). */
const CACHE = 'english-coach-v1';
const KEY = 'english-coach-files';
/** Во время выката серверы недолго отвечают разными версиями, поэтому прошлая версия нужна ещё какое-то время. */
const KEEP_MS = 60 * 60_000;

interface Seen {
  version: string;
  since: number;
  cleaned: boolean;
}

/**
 * Удаляет с устройства скрипты и контент прошлых версий (specs/016-cloudflare-load, FR-127). Вызывать, когда копия
 * прогресса уже ссылается на текущий контент: без сети программа открывается по ней.
 */
export async function cleanOldFiles(manifest: Manifest): Promise<void> {
  const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src ?? '';
  const version = `${manifest.version} ${entry}`;
  const seen = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Seen | null;
  if (seen?.version !== version) {
    localStorage.setItem(KEY, JSON.stringify({ version, since: Date.now(), cleaned: false } satisfies Seen));
    return;
  }
  if (seen.cleaned || Date.now() - seen.since < KEEP_MS) return;

  const content = new Set(contentFiles(manifest));
  const stale = (await keys<string>(contentStore)).filter((file) => !content.has(file));
  await delMany(stale, contentStore);

  if ('caches' in window && (await caches.has(CACHE))) {
    const links = [...document.querySelectorAll<HTMLLinkElement>('link[href]')].map((link) => link.href);
    const loaded = performance.getEntriesByType('resource').map((resource) => resource.name);
    const used = new Set([...[entry, ...links, ...loaded].filter(Boolean).map((url) => new URL(url).pathname), ...[...content].map((file) => `/content/${file}`)]);
    const cache = await caches.open(CACHE);
    for (const request of await cache.keys()) {
      const { pathname } = new URL(request.url);
      if (/^\/(assets|content)\//.test(pathname) && !used.has(pathname)) await cache.delete(request);
    }
  }
  localStorage.setItem(KEY, JSON.stringify({ ...seen, cleaned: true } satisfies Seen));
}
