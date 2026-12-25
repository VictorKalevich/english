import { Hono } from 'hono';
import { createAuth } from '../auth.ts';
import { DEV_LOGIN_PATH, devLoginEnabled } from '../dev-login.ts';
import type { AppEnv } from '../env.ts';

/** `POST /api/dev/login` (contracts/api.md): только DEV_LOGIN=1 и localhost, иначе 404. */
export const devRoutes = new Hono<AppEnv>();

devRoutes.post('/login', async (c) => {
  if (!devLoginEnabled(c.env, c.req.url)) return c.json({ error: 'not_found' }, 404);
  const target = new URL(`/api/auth${DEV_LOGIN_PATH}`, c.req.url);
  const headers = new Headers(c.req.raw.headers);
  headers.set('origin', target.origin);
  headers.set('content-type', 'application/json');
  return createAuth(c.env).handler(new Request(target, { method: 'POST', headers, body: await c.req.text() }));
});
