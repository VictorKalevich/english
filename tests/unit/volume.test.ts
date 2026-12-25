import { describe, expect, it } from 'vitest';
import type { StudyDay } from '../../src/shared/api.ts';
import { addDays } from '../../src/shared/plan/day.ts';
import { dayLimits, DEFAULT_NEW_PER_DAY, MIN_PORTIONS, recommendVolume, REVIEWS_PER_PORTION } from '../../src/shared/plan/volume.ts';

const FIRST = '2026-12-01';

function day(dayKey: string, portions: number, recommendedPortions: number | null = null): StudyDay {
  return { dayKey, portions, activeSeconds: portions * 360, reviews: portions * 10, news: 0, speaking: 0, recommendedPortions, minimal: false };
}

/** История из `n` дней начиная с FIRST: portions(i) порций, рекомендация recommended(i). */
function history(n: number, portions: (i: number) => number, recommended: (i: number) => number | null = () => null): StudyDay[] {
  return Array.from({ length: n }, (_, i) => day(addDays(FIRST, i), portions(i), recommended(i)));
}

describe('объём занятий', () => {
  it('первые 14 дней — калибровка без рекомендации', () => {
    for (let i = 0; i < 14; i++) {
      const volume = recommendVolume(addDays(FIRST, i), FIRST, history(i, () => 3));
      expect(volume).toMatchObject({ calibrating: true, calibrationDay: i + 1, recommended: null, newPerDay: DEFAULT_NEW_PER_DAY });
    }
  });

  it('новый ученик без первого дня — калибровка, день 1', () => {
    expect(recommendVolume('2026-12-20', null, [])).toMatchObject({ calibrating: true, calibrationDay: 1 });
  });

  it('с 15-го дня рекомендация в пределах одной порции от фактического среднего (SC-008)', () => {
    const portions = (i: number) => [3, 4, 2, 3, 5, 3, 0, 4, 3, 2, 3, 4, 3, 0][i]!;
    const days = history(14, portions);
    const volume = recommendVolume(addDays(FIRST, 14), FIRST, days);
    const studied = days.filter((d) => d.portions > 0);
    const average = studied.reduce((s, d) => s + d.portions, 0) / studied.length;
    expect(volume.calibrating).toBe(false);
    expect(Math.abs(volume.recommended! - average)).toBeLessThanOrEqual(1);
  });

  it('выполнял рекомендацию в 70%+ дней — на порцию больше; меньше чем в 50% — на порцию меньше', () => {
    const today = addDays(FIRST, 28);
    const done = history(28, (i) => (i < 14 ? 3 : 4), (i) => (i < 14 ? null : 4));
    expect(recommendVolume(today, FIRST, done).recommended).toBe(5);
    const missed = history(28, (i) => (i < 14 ? 3 : 1), (i) => (i < 14 ? null : 4));
    expect(recommendVolume(today, FIRST, missed).recommended).toBe(3);
  });

  it('рекомендация не опускается ниже минимального дня', () => {
    const today = addDays(FIRST, 28);
    expect(recommendVolume(today, FIRST, history(28, () => 1, (i) => (i < 14 ? null : 2))).recommended).toBe(MIN_PORTIONS);
  });

  it('после перерыва в 7 дней повторов в день не больше ёмкости, новые ждут (SC-009)', () => {
    const volume = recommendVolume(addDays(FIRST, 28), FIRST, history(21, () => 3, (i) => (i < 14 ? null : 3)));
    const capacity = volume.recommended! * REVIEWS_PER_PORTION;
    const limits = dayLimits(volume, capacity * 3, capacity * 1.5, 0);
    expect(limits.maxReviews).toBe(capacity);
    expect(limits.newAllowance).toBe(0);
  });

  it('новые уменьшаются, если повторов на неделю больше ёмкости, и учитывают уже введённые сегодня', () => {
    const volume = recommendVolume(addDays(FIRST, 3), FIRST, []);
    const capacity = 4 * REVIEWS_PER_PORTION;
    expect(dayLimits(volume, 10, capacity / 2, 3).newAllowance).toBe(DEFAULT_NEW_PER_DAY - 3);
    expect(dayLimits(volume, 10, capacity * 2, 0).newAllowance).toBe(Math.floor(DEFAULT_NEW_PER_DAY / 2));
  });
});
