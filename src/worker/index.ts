import { Hono } from 'hono';
import pkg from '../../package.json';
import type { AppEnv } from './env.ts';

const app = new Hono<AppEnv>().basePath('/api');

app.get('/health', (c) => c.json({ ok: true, version: pkg.version }));

app.notFound((c) => c.json({ error: 'not_found' }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: 'internal', message: 'Что-то пошло не так. Попробуйте ещё раз.' }, 500);
});

export default app;
