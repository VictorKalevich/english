import { env, exports } from 'cloudflare:workers';

export const ORIGIN = 'http://localhost';

export function request(path: string, init: RequestInit & { cookie?: string } = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.cookie) headers.set('cookie', init.cookie);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  return exports.default.fetch(new Request(`${ORIGIN}${path}`, { ...init, headers }));
}

/** Входит через маршрут разработки и возвращает cookie сессии. */
export async function login(email = 'learner@example.test'): Promise<{ cookie: string; userId: string }> {
  const res = await request('/api/dev/login', { method: 'POST', body: JSON.stringify({ email }) });
  if (res.status !== 200) throw new Error(`dev login failed: ${res.status} ${await res.text()}`);
  const cookie = res.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ');
  const { userId } = (await res.json()) as { userId: string };
  return { cookie, userId };
}

export function json(body: unknown): RequestInit {
  return { method: 'POST', body: JSON.stringify(body) };
}

export { env };
