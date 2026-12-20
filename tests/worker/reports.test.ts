import { describe, expect, it } from 'vitest';
import { login, request } from './helpers.ts';

const SUBJECT = 'small-talk-basics.how-is-it-going';

describe('POST /api/reports', () => {
  it('сохраняет сообщение; повтор с тем же id — 200 без дубля', async () => {
    const { cookie } = await login('reports1@example.test');
    const body = { id: crypto.randomUUID(), subjectId: SUBJECT, kind: 'unnatural', comment: 'Sounds a bit formal' };
    expect((await request('/api/reports', { method: 'POST', cookie, body: JSON.stringify(body) })).status).toBe(201);
    expect((await request('/api/reports', { method: 'POST', cookie, body: JSON.stringify(body) })).status).toBe(200);
  });

  it('комментарий длиннее 500 символов и неизвестный предмет — 400', async () => {
    const { cookie } = await login('reports2@example.test');
    const long = { id: crypto.randomUUID(), subjectId: SUBJECT, kind: 'other', comment: 'x'.repeat(501) };
    expect((await request('/api/reports', { method: 'POST', cookie, body: JSON.stringify(long) })).status).toBe(400);
    const unknown = { id: crypto.randomUUID(), subjectId: 'nope.nope', kind: 'other' };
    expect((await request('/api/reports', { method: 'POST', cookie, body: JSON.stringify(unknown) })).status).toBe(400);
  });
});
