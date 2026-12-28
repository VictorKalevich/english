import { describe, expect, it } from 'vitest';
import { env, json, login, request } from './helpers.ts';

const card = (better = 'I made a mistake') => ({ id: `my.${crypto.randomUUID()}`, wrong: 'I did a mistake', better });
const add = (cookie: string, cards: unknown[]) => request('/api/cards', { ...json({ cards }), cookie });
const answer = (subjectId: string) => ({
  id: crypto.randomUUID(), subjectId, kind: 'review', exercise: 'fix', rating: 3, errorKind: null,
  answeredAt: new Date(Date.now() - 1000).toISOString(), dayKey: '2026-12-29', activeMs: 1000, sessionId: 's', portionNo: 1, device: 'ios',
});

describe('/api/cards', () => {
  it('без сессии — 401', async () => {
    expect((await add('', [card()])).status).toBe(401);
    expect((await request(`/api/cards/${card().id}`, { method: 'DELETE' })).status).toBe(401);
  });

  it('сохраняет, отдаёт с прогрессом и не дублирует при повторе', async () => {
    const { cookie } = await login('cards1@example.test');
    const mine = card();
    expect((await add(cookie, [mine])).status).toBe(200);
    const again = (await (await add(cookie, [mine, card('I agree')])).json()) as any;
    expect(again.cards).toHaveLength(2);
    const list = ['one', 'two', 'three', 'four', 'five', 'six'].map((word) => card(`better ${word}`));
    const ordered = (await (await add(cookie, list)).json()) as any;
    expect(ordered.cards.slice(2).map((c: any) => c.better)).toEqual(list.map((c) => c.better));
    const state = (await (await request('/api/state', { cookie })).json()) as any;
    expect(state.cards).toHaveLength(8);
    expect(state.cards[0]).toMatchObject(mine);
    expect(Date.parse(state.cards[0].createdAt)).not.toBeNaN();
  });

  it('видны только владельцу; чужую удалить нельзя', async () => {
    const a = await login('cards2a@example.test');
    const b = await login('cards2b@example.test');
    const mine = card();
    await add(a.cookie, [mine]);
    expect(((await (await request('/api/state', { cookie: b.cookie })).json()) as any).cards).toEqual([]);
    await request(`/api/cards/${mine.id}`, { method: 'DELETE', cookie: b.cookie });
    expect(((await (await request('/api/state', { cookie: a.cookie })).json()) as any).cards).toHaveLength(1);
  });

  it('ответ по карточке попадает в память; удаление убирает карточку и память, журнал остаётся', async () => {
    const { cookie, userId } = await login('cards3@example.test');
    const mine = card();
    await add(cookie, [mine]);
    const sent = (await (await request('/api/events', { ...json({ events: [answer(mine.id)] }), cookie })).json()) as any;
    expect(sent.rejected).toEqual([]);
    expect(sent.states[0]).toMatchObject({ subjectId: mine.id, reps: 1 });
    expect(sent.days[0].news).toBe(1);

    const removed = await request(`/api/cards/${mine.id}`, { method: 'DELETE', cookie });
    expect(await removed.json()).toEqual({ cards: [] });
    const count = (table: string) => env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`).bind(userId).first<{ n: number }>();
    expect((await count('memory_state'))?.n).toBe(0);
    expect((await count('answer_event'))?.n).toBe(1);
  });

  it('неверные данные — 400, сверх предела — 409', async () => {
    const { cookie, userId } = await login('cards4@example.test');
    for (const cards of [[], [{ ...card(), id: 'my.phrase' }], [{ ...card(), better: ' ' }], [{ ...card(), wrong: 'x'.repeat(201) }], Array.from({ length: 21 }, () => card())]) {
      expect((await add(cookie, cards)).status).toBe(400);
    }
    await env.DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 500)
       INSERT INTO personal_card (id, user_id, wrong, better, created_at) SELECT 'my.test-' || i, ?, 'a', 'b', '2026-12-29' FROM n`,
    ).bind(userId).run();
    expect((await add(cookie, [card()])).status).toBe(409);
  });

  it('входят в выгрузку и удаляются с аккаунтом; сообщить о проблеме с ними нельзя', async () => {
    const { cookie, userId } = await login('cards5@example.test');
    const mine = card();
    await add(cookie, [mine]);
    const report = await request('/api/reports', { ...json({ id: crypto.randomUUID(), subjectId: mine.id, kind: 'other' }), cookie });
    expect(report.status).toBe(400);
    const exported = (await (await request('/api/me/export', { cookie })).json()) as any;
    expect(exported.cards[0]).toMatchObject(mine);
    await request('/api/me', { method: 'DELETE', cookie, headers: { origin: 'http://localhost' }, body: JSON.stringify({ confirm: 'DELETE' }) });
    const left = await env.DB.prepare('SELECT COUNT(*) AS n FROM personal_card WHERE user_id = ?').bind(userId).first<{ n: number }>();
    expect(left?.n).toBe(0);
  });
});
