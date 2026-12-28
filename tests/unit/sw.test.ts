import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const FILE = 'https://app.test/assets/index-new.js';
const page = () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } });
const script = () => new Response('', { headers: { 'Content-Type': 'text/javascript' } });

/** Запрашивает скрипт через public/sw.js с подставными кешем и сетью: что получила страница и что осталось в кеше. */
async function requestScript(cached: Response | null, network: (init?: RequestInit) => Response) {
  const files = new Map<string, Response>(cached ? [[FILE, cached]] : []);
  const cache = {
    match: async (request: Request) => files.get(request.url),
    put: async (request: Request, response: Response) => void files.set(request.url, response),
  };
  const listeners = new Map<string, (event: unknown) => void>();
  const context = createContext({
    self: {
      location: new URL('https://app.test/'),
      addEventListener: (type: string, listener: (event: unknown) => void) => listeners.set(type, listener),
    },
    caches: { match: cache.match, open: async () => cache },
    fetch: async (_request: Request, init?: RequestInit) => network(init),
    URL,
    Response,
  });
  runInContext(readFileSync('public/sw.js', 'utf8'), context);
  const response = await new Promise<Response>((respondWith) => listeners.get('fetch')!({ request: new Request(FILE), respondWith }));
  await new Promise((resolve) => setTimeout(resolve));
  return { received: response.headers.get('Content-Type'), kept: files.get(FILE)?.headers.get('Content-Type') };
}

describe('service worker и файлы с хешем', () => {
  it('сохранённый скрипт отдаётся без сети', async () => {
    const offline = () => {
      throw new Error('нет сети');
    };
    expect(await requestScript(script(), offline)).toEqual({ received: 'text/javascript', kept: 'text/javascript' });
  });

  it('страница, пришедшая вместо скрипта, в кеш не попадает', async () => {
    expect((await requestScript(null, page)).kept).toBeUndefined();
  });

  it('испорченная копия заменяется скриптом, даже если она лежит и в кеше браузера', async () => {
    const network = (init?: RequestInit) => (init?.cache === 'reload' ? script() : page());
    expect(await requestScript(page(), network)).toEqual({ received: 'text/javascript', kept: 'text/javascript' });
  });
});
