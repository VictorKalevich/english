import { createMiddleware } from 'hono/factory';
import { createAuth } from '../auth.ts';
import { adminEmails, type AppEnv } from '../env.ts';

/** Пускает дальше только с сессией; кладёт пользователя и признак администратора в контекст. */
export const requireSession = createMiddleware<AppEnv>(async (c, next) => {
  const session = await createAuth(c.env).api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ error: 'unauthorized' }, 401);
  const { id, email, name, image } = session.user;
  c.set('user', { id, email, name, image });
  c.set('isAdmin', adminEmails(c.env).has(email.toLowerCase()));
  await next();
});

export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get('isAdmin')) return c.json({ error: 'forbidden' }, 403);
  await next();
});
