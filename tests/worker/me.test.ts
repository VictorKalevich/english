import { describe, expect, it } from 'vitest';
import { env, login, request } from './helpers.ts';

describe('/api/me', () => {
  it('сохраняет голос и автопроигрывание', async () => {
    const { cookie } = await login('me1@example.test');
    const res = await request('/api/me/settings', { method: 'PUT', cookie, body: JSON.stringify({ voiceUri: 'Microsoft Ava Online (Natural)', autoplay: false }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ learner: { voiceUri: 'Microsoft Ava Online (Natural)', autoplay: false } });
    const state = (await (await request('/api/state', { cookie })).json()) as any;
    expect(state.learner).toMatchObject({ voiceUri: 'Microsoft Ava Online (Natural)', autoplay: false });
  });

  it('неверные настройки — 400', async () => {
    const { cookie } = await login('me2@example.test');
    const res = await request('/api/me/settings', { method: 'PUT', cookie, body: JSON.stringify({ voiceUri: 5 }) });
    expect(res.status).toBe(400);
  });

  it('выгрузка содержит только свои ответы, итоги дней и сообщения', async () => {
    const mine = await login('me3@example.test');
    const other = await login('me4@example.test');
    const send = (cookie: string, subjectId: string) =>
      request('/api/events', {
        method: 'POST',
        cookie,
        body: JSON.stringify({
          events: [{ id: crypto.randomUUID(), subjectId, kind: 'review', exercise: 'cue', rating: 3, errorKind: null, answeredAt: new Date(Date.now() - 1000).toISOString(), dayKey: '2026-12-20', activeMs: 1000, sessionId: 's', portionNo: 1, device: 'ios' }],
        }),
      });
    await send(mine.cookie, 'small-talk-basics.how-is-it-going');
    await send(other.cookie, 'small-talk-basics.nice-to-meet-you');
    await request('/api/reports', { method: 'POST', cookie: mine.cookie, body: JSON.stringify({ id: crypto.randomUUID(), subjectId: 'small-talk-basics.how-is-it-going', kind: 'other' }) });
    const res = await request('/api/me/export', { cookie: mine.cookie });
    expect(res.headers.get('content-disposition')).toMatch(/attachment; filename="english-coach-export-/);
    const data = (await res.json()) as any;
    expect(data.user.email).toBe('me3@example.test');
    expect(data.events).toHaveLength(1);
    expect(data.events[0].subject_id).toBe('small-talk-basics.how-is-it-going');
    expect(data.days).toHaveLength(1);
    expect(data.reports).toHaveLength(1);
  });

  it('удаление без подтверждения — 400; с подтверждением — данных нигде не остаётся, сессия недействительна', async () => {
    const { cookie, userId } = await login('me5@example.test');
    await request('/api/me/settings', { method: 'PUT', cookie, body: JSON.stringify({ voiceUri: null, autoplay: true }) });
    expect((await request('/api/me', { method: 'DELETE', cookie, body: JSON.stringify({}) })).status).toBe(400);
    const res = await request('/api/me', { method: 'DELETE', cookie, headers: { origin: 'http://localhost' }, body: JSON.stringify({ confirm: 'DELETE' }) });
    expect(res.status).toBe(204);
    for (const [table, column] of [['answer_event', 'user_id'], ['memory_state', 'user_id'], ['study_day', 'user_id'], ['problem_report', 'user_id'], ['learner', 'user_id'], ['session', '"userId"'], ['account', '"userId"'], ['"user"', 'id']]) {
      const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} = ?`).bind(userId).first<{ n: number }>();
      expect(row?.n, table).toBe(0);
    }
    const cleared = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    expect((await request('/api/state', { cookie: cleared })).status).toBe(401);
  });
});
