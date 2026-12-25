import { beforeAll, describe, expect, it } from 'vitest';
import type { AnswerEvent } from '../../src/shared/events.ts';
import { applyEvent, effectiveMode, isHeld, type MemoryEvent, type MemoryState } from '../../src/shared/srs/apply-event.ts';
import { replay } from '../../src/shared/srs/replay.ts';
import { nextRung, rungFromInterval } from '../../src/shared/srs/rungs.ts';
import { getSchedulers, retentionFor, type Schedulers } from '../../src/shared/srs/scheduler.ts';

let schedulers: Schedulers;
beforeAll(async () => {
  schedulers = await getSchedulers();
});

let seq = 0;
function ev(kind: AnswerEvent['kind'], answeredAt: string, rating: AnswerEvent['rating'] = null, subjectId = 'topic.phrase'): MemoryEvent {
  seq += 1;
  return { id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`, subjectId, kind, rating, answeredAt };
}

function run(events: MemoryEvent[], retention = retentionFor('core')): MemoryState | null {
  return events.reduce<MemoryState | null>((state, event) => applyEvent(state, event, retention, schedulers), null);
}

const T0 = '2026-12-20T10:00:00.000Z';
const at = (days: number, from = T0) => new Date(Date.parse(from) + days * 86_400_000).toISOString();

describe('ступени', () => {
  it('ступень по интервалу', () => {
    expect([rungFromInterval(1), rungFromInterval(7), rungFromInterval(20), rungFromInterval(21)]).toEqual([2, 3, 3, 4]);
  });

  it('«Не вспомнил» опускает на одну ступень, но не ниже первой', () => {
    expect(nextRung(3, 1, 0)).toBe(2);
    expect(nextRung(1, 1, 0)).toBe(1);
  });

  it('успех поднимает не больше чем на одну ступень и не опускает', () => {
    expect(nextRung(1, 3, 30)).toBe(2);
    expect(nextRung(3, 2, 1)).toBe(3);
  });
});

describe('применение событий', () => {
  it('первый ответ создаёт карточку: обучение, ступень 2', () => {
    const state = run([ev('review', T0, 3)])!;
    expect(state.card).not.toBeNull();
    expect(state.rung).toBe(2);
    expect(state.reps).toBe(1);
    expect(Date.parse(state.due)).toBeGreaterThan(Date.parse(T0));
  });

  it('«Не вспомнил» — переобучение, ступень ниже, провал засчитан', () => {
    const first = run([ev('review', T0, 3)])!;
    const second = run([ev('review', T0, 3), ev('review', first.due, 3)])!;
    const failed = run([ev('review', T0, 3), ev('review', first.due, 3), ev('review', second.due, 1)])!;
    expect(failed.mode).toBe('learning');
    expect(failed.rung).toBe(second.rung - 1 || 1);
    expect(failed.lapses).toBe(1);
    expect(Date.parse(failed.due) - Date.parse(second.due)).toBeLessThan(86_400_000);
  });

  it('«Я это знаю» — known_pending на 28 дней, держится в памяти', () => {
    const state = run([ev('known', T0)])!;
    expect(state.mode).toBe('known_pending');
    expect(state.card).toBeNull();
    expect(state.due).toBe(at(28));
    expect(isHeld(state)).toBe(true);
  });

  it('проверка темы на «Легко» даёт тот же режим, что «Я это знаю»', () => {
    expect(run([ev('topic_known', T0)])).toMatchObject({ mode: 'known_pending', due: at(28) });
  });

  it('контрольная проверка известного: ≥ 3 — повторение как после «Легко», иначе — обучение', () => {
    const passed = run([ev('known', T0), ev('known_check', at(28), 3)])!;
    expect(passed.mode).toBe('review');
    expect(passed.rung).toBeGreaterThanOrEqual(2);
    const failed = run([ev('known', T0), ev('known_check', at(28), 1)])!;
    expect(failed.mode).toBe('learning');
    expect(failed.rung).toBe(1);
  });

  it('«Другая ошибка», проверка перед темой и контрольное задание не меняют состояние', () => {
    const before = run([ev('review', T0, 3)])!;
    for (const kind of ['other_error', 'entry_check', 'stage_control'] as const) {
      expect(applyEvent(before, ev(kind, at(1), kind === 'other_error' ? null : 3), 'core', schedulers)).toBe(before);
    }
  });

  it('«Выучить заново» сбрасывает карточку, ступень и провалы, меняет вариант', () => {
    const state = run([ev('review', T0, 3), ev('review', at(2), 1), ev('relearn', at(2.1))])!;
    expect(state).toMatchObject({ mode: 'learning', rung: 1, card: null, lapses: 0 });
    expect(state.variantCursor).toBe(3);
  });

  it('«Отложить» — на 30 дней, после срока возвращается прежний режим', () => {
    const reviewed = run([ev('review', T0, 3), ev('review', at(2), 3)])!;
    const postponed = applyEvent(reviewed, ev('postpone', at(3)), 'core', schedulers)!;
    expect(postponed.mode).toBe('suspended');
    expect(postponed.due).toBe(at(33));
    expect(effectiveMode(postponed, new Date(at(10)))).toBe('suspended');
    expect(effectiveMode(postponed, new Date(at(34)))).toBe(reviewed.mode);
  });

  it('группа recognition не планируется', () => {
    expect(run([ev('review', T0, 3)], retentionFor('recognition'))).toBeNull();
  });

  it('удержание ядра выше — интервал после «Хорошо» не длиннее, чем у знакомого', () => {
    const core = run([ev('review', T0, 3), ev('review', at(3), 3)], 'core')!;
    const familiar = run([ev('review', T0, 3), ev('review', at(3), 3)], 'familiar')!;
    expect(core.scheduledDays).toBeLessThanOrEqual(familiar.scheduledDays);
  });
});

describe('пересборка из журнала', () => {
  it('детерминирована', () => {
    const events = [ev('review', T0, 3), ev('review', at(2), 4)];
    expect(JSON.stringify(run(events))).toBe(JSON.stringify(run(events)));
  });

  it('события не по порядку дают тот же результат, что по порядку', () => {
    const events = [ev('review', T0, 3), ev('review', at(2), 1), ev('review', at(2.01), 3), ev('known', at(5)), ev('known_check', at(33), 3)];
    const inOrder = run(events);
    const shuffled = [events[3]!, events[0]!, events[4]!, events[2]!, events[1]!];
    expect(replay(shuffled, 'core', schedulers)).toEqual(inOrder);
  });
});
