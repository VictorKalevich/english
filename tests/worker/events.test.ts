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

  it('ответы другого ученика не принимает (FR-128)', async () => {
    const { userId: first } = await login('owner-a@example.test');
    const { cookie, userId: second } = await login('owner-b@example.test');
    const body = JSON.stringify({ events: [event()] });
    expect((await request('/api/events', { method: 'POST', body, cookie, headers: { 'x-owner': first } })).status).toBe(409);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM answer_event WHERE user_id = ?').bind(second).first()).toEqual({ n: 0 });
    expect((await request('/api/events', { method: 'POST', body, cookie, headers: { 'x-owner': second } })).status).toBe(200);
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
    // Устройство могло засчитать ответ поверх свежего прогресса ещё раз: состояние сервера это поправит (FR-126)
    expect(second.body.states).toEqual(first.body.states);
    expect(second.body.days).toEqual(first.body.days);
    expect(second.body.learner).toEqual(first.body.learner);
  });

  it('пачка из новых и уже принятых ответов: состояния всех выражений, новые засчитаны один раз', async () => {
    const { cookie } = await login('events-mixed@example.test');
    const old = event();
    await send(cookie, [old]);
    const added = event({ subjectId: OTHER });
    const { body } = await send(cookie, [old, added]);
    expect(body.accepted).toEqual([added.id]);
    expect(body.duplicates).toEqual([old.id]);
    expect(body.states.map((state: any) => [state.subjectId, state.reps]).sort()).toEqual([[ITEM, 1], [OTHER, 1]].sort());
    expect(body.days[0]).toMatchObject({ news: 2, reviews: 0, activeSeconds: 40, portions: 1 });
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

  it('«Я это знаю» и проверка темы — known_pending на 4 недели; контрольная проверка возвращает в повторения', async () => {
    const { cookie } = await login('events7@example.test');
    const known = await send(cookie, [event({ kind: 'known', rating: null, exercise: null })]);
    expect(known.body.states[0]).toMatchObject({ subjectId: ITEM, mode: 'known_pending', card: null, scheduledDays: 28 });
    const topic = await send(cookie, [event({ subjectId: OTHER, kind: 'topic_known', rating: null, exercise: null })]);
    expect(topic.body.states[0]).toMatchObject({ subjectId: OTHER, mode: 'known_pending' });
    const check = await send(cookie, [event({ kind: 'known_check', rating: 3, answeredAt: new Date().toISOString() })]);
    expect(check.body.states[0]).toMatchObject({ subjectId: ITEM, mode: 'review' });
  });

  it('«Другая ошибка» не меняет состояние текущего выражения (SC-007)', async () => {
    const { cookie, userId } = await login('events8@example.test');
    const first = await send(cookie, [event()]);
    const before = await env.DB.prepare('SELECT * FROM memory_state WHERE user_id = ?').bind(userId).first();
    const res = await send(cookie, [event({ kind: 'other_error', rating: null, errorKind: 'article', answeredAt: new Date().toISOString() })]);
    expect(res.body.accepted).toHaveLength(1);
    expect(res.body.states).toEqual(first.body.states);
    const after = await env.DB.prepare('SELECT * FROM memory_state WHERE user_id = ?').bind(userId).first();
    expect(after).toEqual(before);
  });

  it('«Другая ошибка» без вида ошибки отклоняется', async () => {
    const { cookie } = await login('events9@example.test');
    const e = event({ kind: 'other_error', rating: null, errorKind: null });
    expect((await send(cookie, [e])).body.rejected).toEqual([{ id: e.id, reason: 'invalid' }]);
  });

  it('«Выучить заново» сбрасывает карточку, «Отложить» — на 30 дней', async () => {
    const { cookie } = await login('events10@example.test');
    const base = Date.now() - 86_400_000;
    await send(cookie, [event({ answeredAt: new Date(base).toISOString() }), event({ answeredAt: new Date(base + 60_000).toISOString(), rating: 1 })]);
    const relearn = await send(cookie, [event({ kind: 'relearn', rating: null, exercise: null, answeredAt: new Date(base + 120_000).toISOString() })]);
    expect(relearn.body.states[0]).toMatchObject({ mode: 'learning', rung: 1, card: null, lapses: 0 });
    const postpone = await send(cookie, [event({ kind: 'postpone', rating: null, exercise: null, answeredAt: new Date(base + 180_000).toISOString() })]);
    expect(postpone.body.states[0].mode).toBe('suspended');
    expect(Date.parse(postpone.body.states[0].due) - (base + 180_000)).toBe(30 * 86_400_000);
  });

  it('рекомендация дня записывается с первым событием дня: в калибровке — нет, с 15-го дня — есть', async () => {
    const { cookie } = await login('events11@example.test');
    const start = Date.parse('2026-11-20T10:00:00Z');
    const dayKeyOf = (i: number) => new Date(start + i * 86_400_000).toISOString().slice(0, 10);
    const events = Array.from({ length: 15 }, (_, i) =>
      event({ dayKey: dayKeyOf(i), answeredAt: new Date(start + i * 86_400_000).toISOString(), sessionId: `day-${i}`, portionNo: 1 }),
    );
    const first = await send(cookie, events.slice(0, 14));
    expect(first.body.days.every((d: { recommendedPortions: number | null }) => d.recommendedPortions === null)).toBe(true);
    const fifteenth = await send(cookie, events.slice(14));
    expect(fifteenth.body.days[0]).toMatchObject({ dayKey: dayKeyOf(14) });
    expect(fifteenth.body.days[0].recommendedPortions).toBeGreaterThanOrEqual(2);
  });

  it('говорение получает свой интервал; пройденное контрольное задание открывает этап 2', async () => {
    const { cookie } = await login('events12@example.test');
    const speaking = await send(cookie, [event({ subjectId: 's1.monologue.my-typical-workday', kind: 'speaking', exercise: 'monologue_321', rating: 3 })]);
    expect(speaking.body.states[0]).toMatchObject({ subjectId: 's1.monologue.my-typical-workday', reps: 1 });
    expect(speaking.body.days[0].speaking).toBe(1);
    const failed = await send(cookie, [event({ subjectId: 's1.control.everyday-topics', kind: 'stage_control', exercise: 'stage_control', rating: 1 })]);
    expect(failed.body.learner.currentStage).toBe(1);
    const passed = await send(cookie, [event({ subjectId: 's1.control.everyday-topics', kind: 'stage_control', exercise: 'stage_control', rating: 3 })]);
    expect(passed.body.learner.currentStage).toBe(2);
    expect(passed.body.states).toEqual([]);
  });

  it('контрольное задание: оценка только 1 или 3', async () => {
    const { cookie } = await login('events13@example.test');
    const e = event({ subjectId: 's1.control.everyday-topics', kind: 'stage_control', exercise: 'stage_control', rating: 4 });
    expect((await send(cookie, [e])).body.rejected).toEqual([{ id: e.id, reason: 'invalid' }]);
  });
});
