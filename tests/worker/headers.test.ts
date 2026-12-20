import { describe, expect, it } from 'vitest';
import { request } from './helpers.ts';

describe('заголовки безопасности', () => {
  it('API: nosniff, политика referrer, без кеширования', async () => {
    const res = await request('/api/health');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});
