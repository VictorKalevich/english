import { describe, expect, it } from 'vitest';
import { addDays, dayKey, daysBetween, dayStart } from '../../src/shared/plan/day.ts';

const UTC_PLUS_3 = -180; // UTC+3
const NEW_YORK = 300; // UTC−5

describe('учебный день', () => {
  it('до 04:00 местного времени — ещё вчерашний день', () => {
    expect(dayKey(new Date('2026-12-20T00:59:00Z'), UTC_PLUS_3)).toBe('2026-12-19'); // 03:59
    expect(dayKey(new Date('2026-12-20T01:00:00Z'), UTC_PLUS_3)).toBe('2026-12-20'); // 04:00
  });

  it('полночь не меняет день', () => {
    expect(dayKey(new Date('2026-12-20T21:30:00Z'), UTC_PLUS_3)).toBe('2026-12-20'); // 00:30 следующих суток
    expect(dayKey(new Date('2026-12-20T20:59:00Z'), UTC_PLUS_3)).toBe('2026-12-20'); // 23:59
  });

  it('учитывает часовой пояс устройства', () => {
    const at = new Date('2026-12-20T08:00:00Z');
    expect(dayKey(at, UTC_PLUS_3)).toBe('2026-12-20'); // 11:00
    expect(dayKey(at, NEW_YORK)).toBe('2026-12-19'); // 03:00 в Нью-Йорке
  });

  it('начало дня — 04:00 местного времени', () => {
    expect(dayStart('2026-12-20', UTC_PLUS_3).toISOString()).toBe('2026-12-20T01:00:00.000Z');
    expect(dayKey(dayStart('2026-12-20', UTC_PLUS_3), UTC_PLUS_3)).toBe('2026-12-20');
  });

  it('арифметика дней', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween('2026-12-20', '2027-01-03')).toBe(14);
  });
});
