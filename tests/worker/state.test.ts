import { describe, expect, it } from 'vitest';
import generated from '../../src/worker/generated/content-index.json';
import { login, request } from './helpers.ts';

function review(subjectId: string, dayKey: string) {
  return {
    id: crypto.randomUUID(),
    subjectId,
    kind: 'review',
    exercise: 'cue',
    rating: 3,
    errorKind: null,
    answeredAt: new Date(Date.now() - 60_000).toISOString(),
    dayKey,
    activeMs: 15_000,
    sessionId: 's',
    portionNo: 1,
    device: 'ios',
  };
}

describe('GET /api/state', () => {
  it('без сессии — 401', async () => {
    expect((await request('/api/state')).status).toBe(401);
  });

  it('новый ученик: пустой прогресс, этап 1, версия контента', async () => {
    const { cookie } = await login('state1@example.test');
    const body = (await (await request('/api/state', { cookie })).json()) as any;
    expect(body).toMatchObject({
      user: { email: 'state1@example.test', isAdmin: false },
      learner: { firstDay: null, currentStage: 1, voiceUri: null, autoplay: true },
      states: [],
      days: [],
      contentVersion: generated.version,
    });
    expect(Date.parse(body.serverTime)).not.toBeNaN();
  });

  it('видит только свои данные', async () => {
    const a = await login('state2a@example.test');
    const b = await login('state2b@example.test');
    await request('/api/events', { method: 'POST', cookie: a.cookie, body: JSON.stringify({ events: [review('small-talk-basics.how-is-it-going', '2026-12-20')] }) });
    const mine = (await (await request('/api/state', { cookie: a.cookie })).json()) as any;
    const theirs = (await (await request('/api/state', { cookie: b.cookie })).json()) as any;
    expect(mine.states).toHaveLength(1);
    expect(mine.days).toHaveLength(1);
    expect(theirs.states).toEqual([]);
    expect(theirs.days).toEqual([]);
  });
});
