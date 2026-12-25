import { describe, expect, it } from 'vitest';
import type { StudyDay } from '../../src/shared/api.ts';
import { addDays } from '../../src/shared/plan/day.ts';
import { newPerDayPace, runwayDays, runwayWarning } from '../../src/shared/plan/runway.ts';

const day = (dayKey: string, news: number): StudyDay => ({ dayKey, portions: 1, activeSeconds: 300, reviews: 10, news, speaking: 0, recommendedPortions: null, minimal: false });

describe('запас новых выражений (FR-043)', () => {
  it('темп — средние новые в день за 14 дней', () => {
    const days = Array.from({ length: 20 }, (_, i) => day(addDays('2026-12-01', i), 10));
    expect(newPerDayPace('2026-12-21', '2026-12-01', days)).toBe(10);
  });

  it('в первые дни делим на прошедшие дни, а не на 14', () => {
    expect(newPerDayPace('2026-12-03', '2026-12-01', [day('2026-12-01', 8), day('2026-12-02', 8)])).toBe(8);
  });

  it('запас = невведённые ÷ темп; предупреждение при < 14 дней или пустом запасе', () => {
    expect(runwayDays(100, 10)).toBe(10);
    expect(runwayWarning(10, 100)).toBe(true);
    expect(runwayWarning(30, 300)).toBe(false);
    expect(runwayWarning(null, 0)).toBe(true);
  });

  it('без темпа — запас неизвестен, предупреждения нет', () => {
    expect(runwayDays(500, 0)).toBeNull();
    expect(runwayWarning(null, 500)).toBe(false);
  });
});
