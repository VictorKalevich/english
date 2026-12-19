import { describe, expect, it } from 'vitest';
import { env, login, request } from './helpers.ts';

const ITEM = 'small-talk-basics.how-is-it-going';
const OTHER = 'small-talk-basics.nice-to-meet-you';

let counter = 0;
function event(overrides: Record<string, unknown> = {}) {
  counter += 1;
  return {
    id: crypto.randomUUID(),
    subjectId: ITEM,
    kind: 'review',
    exercise: 'cue',
    rating: 3,
    errorKind: null,
    answeredAt: new Date(Date.now() - 60_000 + counter).toISOString(),
    dayKey: '2026-12-20',
    activeMs: 20_000,
    sessionId: 'session-1',
    portionNo: 1,
    device: 'windows',
    ...overrides,
  };
}

async function send(cookie: string, events: unknown[]) {
  const res = await request('/api/events', { method: 'POST', body: JSON.stringify({ events }), cookie });
  return { status: res.status, body: (await res.json()) as any };
}

describe('POST /api/events', () => {
  it('без сессии — 401', async () => {
    expect((await request('/api/events', { method: 'POST', body: JSON.stringify({ events: [event()] }) })).status).toBe(401);
  });

  it('принимает ответ, создаёт состояние памяти, итоги дня и первый день', async () => {
    const { cookie, userId } = await login('events1@example.test');
    const e = event();
    const { status, body } = await send(cookie, [e]);
    expect(status).toBe(200);
    expect(body.accepted).toEqual([e.id]);
    expect(body.states).toHaveLength(1);
    expect(body.states[0]).toMatchObject({ subjectId: ITEM, rung: 2, reps: 1 });
    expect(body.days).toEqual([expect.objectContaining({ dayKey: '2026-12-20', portions: 1, news: 1, reviews: 0, activeSeconds: 20 })]);
    expect(body.learner.firstDay).toBe('2026-12-20');
    const stored = await env.DB.prepare('SELECT COUNT(*) AS n FROM answer_event WHERE user_id = ?').bind(userId).first<{ n: number }>();
    expect(stored?.n).toBe(1);
  });

  it('идемпотентна: повтор того же события — дубль, состояние не меняется', async () => {
    const { cookie } = await login('events2@example.test');
    const e = event();
    const first = await send(cookie, [e]);
    const second = await send(cookie, [e]);
    expect(second.body.accepted).toEqual([]);
    expect(second.body.duplicates).toEqual([e.id]);
    expect(second.body.states).toEqual([]);
    expect(second.body.days[0]?.activeSeconds ?? first.body.days[0].activeSeconds).toBe(first.body.days[0].activeSeconds);
  });

  it('событие не по порядку пересобирает состояние так же, как по порядку', async () => {
    const a = login('events3a@example.test');
    const b = login('events3b@example.test');
    const [userA, userB] = await Promise.all([a, b]);
    const base = Date.now() - 3 * 86_400_000;
    const e1 = event({ answeredAt: new Date(base).toISOString(), rating: 3 });
    const e2 = event({ answeredAt: new Date(base + 2 * 86_400_000).toISOString(), rating: 1 });
    const e3 = event({ answeredAt: new Date(base + 2 * 86_400_000 + 600_000).toISOString(), rating: 3 });

    await send(userA.cookie, [e1, e2, e3]);
    await send(userB.cookie, [e1, e3].map((e) => ({ ...e, id: crypto.randomUUID() })));
    const late = await send(userB.cookie, [{ ...e2, id: crypto.randomUUID() }]);

    const stateA = (await env.DB.prepare('SELECT due, rung, lapses, reps FROM memory_state WHERE user_id = ?').bind(userA.userId).first()) as any;
    expect(late.body.states[0]).toMatchObject({ due: stateA.due, rung: stateA.rung, lapses: stateA.lapses, reps: stateA.reps });
  });

  it('отклоняет неизвестный предмет, неверную оценку и событие из будущего', async () => {
    const { cookie } = await login('events4@example.test');
    const unknown = event({ subjectId: 'no-such.item' });
    const badRating = event({ rating: 7 });
    const future = event({ answeredAt: new Date(Date.now() + 3_600_000).toISOString() });
    const { status, body } = await send(cookie, [unknown, badRating, future]);
    expect(status).toBe(200);
    expect(body.accepted).toEqual([]);
    expect(body.rejected).toEqual([
      { id: unknown.id, reason: 'unknown_subject' },
      { id: badRating.id, reason: 'invalid' },
      { id: future.id, reason: 'future' },
    ]);
  });

  it('пачка больше 50 событий — 400', async () => {
    const { cookie } = await login('events5@example.test');
    const { status } = await send(cookie, Array.from({ length: 51 }, () => event()));
    expect(status).toBe(400);
  });

  it('считает порции по сессии и номеру порции, повторы и минимальный день', async () => {
    const { cookie } = await login('events6@example.test');
    await send(cookie, [event({ subjectId: OTHER, portionNo: 1 })]);
    const { body } = await send(cookie, [
      event({ subjectId: OTHER, portionNo: 2, answeredAt: new Date(Date.now() - 1000).toISOString() }),
      event({ subjectId: 'day', kind: 'day_minimal', exercise: null, rating: null, portionNo: 2 }),
    ]);
    expect(body.days[0]).toMatchObject({ portions: 2, news: 1, reviews: 1, minimal: true });
  });
});
