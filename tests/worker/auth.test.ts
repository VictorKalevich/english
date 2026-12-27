import { describe, expect, it } from 'vitest';
import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { assertCanRegister, createAuth, getAuth, isRegistrationOpen } from '../../src/worker/auth.ts';
import type { Bindings } from '../../src/worker/env.ts';
import { env, login, request } from './helpers.ts';

const bindings = env as unknown as Bindings;

async function setRegistration(open: boolean) {
  await env.DB.prepare("UPDATE app_setting SET value = ? WHERE key = 'registration_open'").bind(open ? '1' : '0').run();
}

/** База, которая записывает тексты запросов. */
function recordingDb(db: D1Database): { db: D1Database; queries: string[] } {
  const queries: string[] = [];
  const proxy = new Proxy(db, {
    get(target, key) {
      if (key === 'prepare') {
        return (sql: string) => {
          queries.push(sql);
          return target.prepare(sql);
        };
      }
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  return { db: proxy, queries };
}

describe('структура таблиц Better Auth', () => {
  it('миграции соответствуют версии библиотеки', async () => {
    const { options } = createAuth(bindings);
    const checked = betterAuth({ ...options, advanced: { ...options.advanced, database: { validateSchema: true } } });
    await expect(checked.api.getSession({ headers: new Headers() })).resolves.toBeNull();
  });

  it('не проверяется при запросе', async () => {
    const { db, queries } = recordingDb(env.DB);
    await createAuth({ ...bindings, DB: db }).api.getSession({ headers: new Headers() });
    expect(queries).toEqual([]);
  });
});

describe('общий экземпляр Better Auth', () => {
  it('переиспользуется, а после смены секрета собирается заново', () => {
    const first = getAuth({ ...bindings });
    expect(getAuth({ ...bindings })).toBe(first);
    expect(getAuth({ ...bindings, BETTER_AUTH_SECRET: 'another-secret-another-secret-0123456789' })).not.toBe(first);
  });

  it('одновременные запросы разных людей не смешиваются', async () => {
    const people = await Promise.all(Array.from({ length: 8 }, (_, i) => login(`parallel${i}@example.test`)));
    const calls = Array.from({ length: 80 }, async (_, i) => {
      const person = people[i % 9];
      // Без session_data сессия читается из базы, а не из кеша в cookie
      const cookie = i % 2 ? person?.cookie : person?.cookie.split('; ').filter((part) => !part.includes('session_data')).join('; ');
      const res = await request('/api/me', { cookie });
      const body = (await res.json()) as { user?: { id: string } };
      expect([res.status, body.user?.id]).toEqual(person ? [200, person.userId] : [401, undefined]);
    });
    await Promise.all(calls);
  });
});

describe('вход и доступ', () => {
  it('без сессии — 401', async () => {
    const res = await request('/api/me');
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'unauthorized' });
  });

  it('вход для разработки создаёт ученика и сессию', async () => {
    const { cookie, userId } = await login('dev@example.test');
    const res = await request('/api/me', { cookie });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ user: { id: userId, email: 'dev@example.test' }, isAdmin: false });
    const learner = await env.DB.prepare('SELECT current_stage FROM learner WHERE user_id = ?').bind(userId).first();
    expect(learner).toEqual({ current_stage: 1 });
  });

  it('ученику на /api/admin/* — 403, администратору — дальше', async () => {
    const learner = await login('learner2@example.test');
    expect((await request('/api/admin/settings', { cookie: learner.cookie })).status).toBe(403);
    const admin = await login('admin@example.test');
    expect((await request('/api/admin/settings', { cookie: admin.cookie })).status).not.toBe(403);
  });

  it('вход для разработки — только с localhost', async () => {
    const res = await (await import('cloudflare:workers')).exports.default.fetch(
      new Request('https://english-coach.example.workers.dev/api/dev/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'x@example.test' }),
      }),
    );
    expect(res.status).toBe(404);
  });

  it('закрытая регистрация отказывает новому email и пропускает администратора', async () => {
    await setRegistration(false);
    expect(await isRegistrationOpen(env.DB)).toBe(false);
    await expect(assertCanRegister(bindings, 'new@example.test')).rejects.toBeInstanceOf(APIError);
    await expect(assertCanRegister(bindings, 'Admin@Example.test')).resolves.toBeUndefined();
    await setRegistration(true);
    await expect(assertCanRegister(bindings, 'new@example.test')).resolves.toBeUndefined();
  });

  it('при закрытой регистрации новый пользователь не создаётся, существующий входит', async () => {
    const existing = await login('existing@example.test');
    await setRegistration(false);
    const res = await request('/api/dev/login', { method: 'POST', body: JSON.stringify({ email: 'late@example.test' }) });
    expect(res.status).toBe(403);
    const again = await login('existing@example.test');
    expect(again.userId).toBe(existing.userId);
    await setRegistration(true);
  });
});
