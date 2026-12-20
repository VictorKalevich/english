import { describe, expect, it } from 'vitest';
import { login, request } from './helpers.ts';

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
});
