import { env } from 'cloudflare:workers';
import { Hono } from 'hono';
import pkg from '../../package.json';
import { getAuth, warmUpAuth } from './auth.ts';
import type { AppEnv, Bindings } from './env.ts';
import { requireAdmin, requireSession } from './middleware/session.ts';
import { cardRoutes } from './routes/cards.ts';
import { devRoutes } from './routes/dev.ts';
import { eventRoutes } from './routes/events.ts';
import { meRoutes } from './routes/me.ts';
import { adminRoutes } from './routes/admin.ts';
import { reportRoutes } from './routes/reports.ts';
import { stateRoutes } from './routes/state.ts';

await warmUpAuth(env as unknown as Bindings);

const app = new Hono<AppEnv>().basePath('/api');

app.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (!c.res.headers.has('Cache-Control')) c.header('Cache-Control', 'no-store');
});

app.get('/health', (c) => c.json({ ok: true, version: pkg.version }));

app.on(['GET', 'POST'], '/auth/*', (c) => getAuth(c.env).handler(c.req.raw));

app.route('/dev', devRoutes);

app.use('/state', requireSession);
app.use('/events', requireSession);
app.use('/me/*', requireSession);
app.use('/me', requireSession);
app.use('/reports', requireSession);
app.use('/cards', requireSession);
app.use('/cards/*', requireSession);
app.use('/admin/*', requireSession, requireAdmin);

app.route('/state', stateRoutes);
app.route('/events', eventRoutes);
app.route('/me', meRoutes);
app.route('/reports', reportRoutes);
app.route('/cards', cardRoutes);
app.route('/admin', adminRoutes);

app.get('/me', (c) => c.json({ user: c.get('user'), isAdmin: c.get('isAdmin') }));

app.notFound((c) => c.json({ error: 'not_found' }, 404));

app.onError((err, c) => {
  console.error(err);
  return c.json({ error: 'internal', message: 'Что-то пошло не так. Попробуй ещё раз.' }, 500);
});

export default app;
