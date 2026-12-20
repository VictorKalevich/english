import { describe, expect, it } from 'vitest';
import { login, request } from './helpers.ts';

describe('/api/admin', () => {
  it('список сообщений без данных автора, смена статуса', async () => {
    const learner = await login('admin-t1@example.test');
    const id = crypto.randomUUID();
    await request('/api/reports', { method: 'POST', cookie: learner.cookie, body: JSON.stringify({ id, subjectId: 'small-talk-basics.how-is-it-going', kind: 'translation' }) });
    const admin = await login('admin@example.test');
    const list = (await (await request('/api/admin/reports?status=open', { cookie: admin.cookie })).json()) as any[];
    const report = list.find((r) => r.id === id);
    expect(report).toMatchObject({ subjectId: 'small-talk-basics.how-is-it-going', kind: 'translation', status: 'open' });
    expect(Object.keys(report)).not.toContain('user_id');
    expect(Object.keys(report)).not.toContain('userId');
    const patched = await request(`/api/admin/reports/${id}`, { method: 'PATCH', cookie: admin.cookie, body: JSON.stringify({ status: 'done' }) });
    expect(patched.status).toBe(200);
    const open = (await (await request('/api/admin/reports?status=open', { cookie: admin.cookie })).json()) as any[];
    expect(open.find((r) => r.id === id)).toBeUndefined();
  });

  it('переключение регистрации', async () => {
    const admin = await login('admin@example.test');
    const closed = await request('/api/admin/settings', { method: 'PUT', cookie: admin.cookie, body: JSON.stringify({ registrationOpen: false }) });
    expect(await closed.json()).toEqual({ registrationOpen: false });
    expect(await (await request('/api/admin/settings', { cookie: admin.cookie })).json()).toEqual({ registrationOpen: false });
    await request('/api/admin/settings', { method: 'PUT', cookie: admin.cookie, body: JSON.stringify({ registrationOpen: true }) });
  });

  it('запас контента: null без темпа, число — при темпе', async () => {
    const admin = await login('admin@example.test');
    const empty = (await (await request('/api/admin/runway', { cookie: admin.cookie })).json()) as any;
    expect(empty.minRunwayDays).toBeNull();
    const learner = await login('admin-t3@example.test');
    const day = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
    const events = ['small-talk-basics.how-is-it-going', 'small-talk-basics.nice-to-meet-you'].map((subjectId) => ({
      id: crypto.randomUUID(), subjectId, kind: 'review', exercise: 'shadow', rating: 3, errorKind: null,
      answeredAt: new Date(Date.now() - 2 * 86_400_000).toISOString(), dayKey: day, activeMs: 10_000, sessionId: 's', portionNo: 1, device: 'ios',
    }));
    await request('/api/events', { method: 'POST', cookie: learner.cookie, body: JSON.stringify({ events }) });
    const runway = (await (await request('/api/admin/runway', { cookie: admin.cookie })).json()) as any;
    expect(runway.minRunwayDays).toBeGreaterThan(0);
  });
});
