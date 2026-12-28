import { describe, expect, it } from 'vitest';
import { retryDelay } from '../../src/shared/retry.ts';

describe('повтор отправки (FR-124)', () => {
  it('без сети — каждые 5 секунд', () => {
    expect([1, 2, 10].map((failures) => retryDelay(0, failures))).toEqual([5_000, 5_000, 5_000]);
  });

  it('после ошибки сервера — всё реже, но не реже раза в минуту', () => {
    expect([1, 2, 3, 4, 5, 20].map((failures) => retryDelay(503, failures))).toEqual([5_000, 10_000, 20_000, 40_000, 60_000, 60_000]);
    expect(retryDelay(429, 1)).toBe(5_000);
    expect(retryDelay(408, 2)).toBe(10_000);
  });

  it('отклонённый запрос и закончившийся вход не повторяются', () => {
    expect([400, 401, 403, 404].map((status) => retryDelay(status, 1))).toEqual([null, null, null, null]);
  });
});
