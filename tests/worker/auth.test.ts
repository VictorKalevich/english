import { describe, expect, it } from 'vitest';
import { APIError } from 'better-auth/api';
import { assertCanRegister, isRegistrationOpen } from '../../src/worker/auth.ts';
import type { Bindings } from '../../src/worker/env.ts';
import { env, login, request } from './helpers.ts';

const bindings = env as unknown as Bindings;

async function setRegistration(open: boolean) {
  await env.DB.prepare("UPDATE app_setting SET value = ? WHERE key = 'registration_open'").bind(open ? '1' : '0').run();
}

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
