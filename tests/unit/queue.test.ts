import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadContent } from '../../scripts/content-lib.ts';
import { chooseExercise } from '../../src/shared/content/exercise.ts';
import { indexItems, topicEntry } from '../../src/shared/content/manifest.ts';
import type { Item, Manifest, Topic } from '../../src/shared/content/types.ts';
import { validateContent } from '../../src/shared/content/validate.ts';
import type { AnswerEvent } from '../../src/shared/events.ts';
import { applyEvent, type MemoryState } from '../../src/shared/srs/apply-event.ts';
import { getSchedulers, type Schedulers } from '../../src/shared/srs/scheduler.ts';
import { nextSession, type NextSessionInput } from '../../src/shared/plan/home.ts';
import { dueToday, planDay, TASK_SECONDS, type DayPlan, type PlanInput } from '../../src/shared/plan/queue.ts';
import { activeTime, answer, createSession, currentTask, hardItems, isFinished, portionFinished } from '../../src/shared/plan/session.ts';

const TZ = -180;
const NOW = new Date('2026-12-21T09:00:00Z');
const DAY = 86_400_000;

let schedulers: Schedulers;
let topic: Topic;
let manifest: Pick<Manifest, 'items' | 'topics'>;
const item = (slug: string): Item => topic.items.find((i) => i.id === `greetings.${slug}`)!;

beforeAll(async () => {
  schedulers = await getSchedulers();
  const { content } = validateContent(loadContent(join(import.meta.dirname, '..', 'fixtures'), 'content'));
  topic = content.topics[0]!;
  manifest = { items: indexItems(content.topics), topics: content.topics.map((t) => topicEntry(t, '')) };
});

let seq = 0;
function stateAfter(subjectId: string, steps: Array<[AnswerEvent['kind'], number, AnswerEvent['rating']]>): MemoryState {
  let state: MemoryState | null = null;
  for (const [kind, daysAgo, rating] of steps) {
    seq += 1;
    state = applyEvent(
      state,
      { id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`, subjectId, kind, rating, answeredAt: new Date(NOW.getTime() - daysAgo * DAY).toISOString() },
      'core',
      schedulers,
    );
  }
  return state!;
}

describe('план дня', () => {
  it('новый ученик: проверка темы из 5 заданий (сначала ядро), затем новые выражения по порядку', () => {
    const plan = planDay({ now: NOW, tzOffset: TZ, manifest, states: new Map(), schedulers, currentStage: 1, newAllowance: 3 });
    expect(plan.tasks.map((t) => [t.kind, t.subjectId])).toEqual([
      ['entry_check', 'greetings.hi-there'],
      ['entry_check', 'greetings.how-is-it-going'],
      ['entry_check', 'greetings.nice-to-meet-you'],
      ['entry_check', 'greetings.i-agree'],
      ['entry_check', 'greetings.see-you-later'],
      ['new', 'greetings.hi-there'],
      ['new', 'greetings.how-is-it-going'],
      ['new', 'greetings.nice-to-meet-you'],
    ]);
  });

  it('повторы раньше новых; просроченное ядро первым; known_pending — контрольная проверка', () => {
    const states = new Map<string, MemoryState>([
      ['greetings.see-you-later', stateAfter('greetings.see-you-later', [['review', 10, 3]])],
      ['greetings.hi-there', stateAfter('greetings.hi-there', [['review', 12, 3]])],
      ['greetings.i-agree', stateAfter('greetings.i-agree', [['known', 29, null]])],
    ]);
    const plan = planDay({ now: NOW, tzOffset: TZ, manifest, states, schedulers, currentStage: 1, newAllowance: 1 });
    const order = plan.tasks.map((t) => [t.kind, t.subjectId]);
    expect(order.slice(0, 2)).toEqual(
      expect.arrayContaining([
        ['review', 'greetings.hi-there'],
        ['known_check', 'greetings.i-agree'],
      ]),
    );
    expect(order.slice(2)).toEqual([
      ['review', 'greetings.see-you-later'],
      ['new', 'greetings.how-is-it-going'],
    ]);
  });

  it('выражения группы recognition не попадают в задания', () => {
    const withRecognition = { ...manifest, items: manifest.items.map((i) => (i.id === 'greetings.hi-there' ? { ...i, group: 'recognition' as const } : i)) };
    const plan = planDay({ now: NOW, tzOffset: TZ, manifest: withRecognition, states: new Map(), schedulers, currentStage: 1, newAllowance: 10 });
    expect(plan.tasks.map((t) => t.subjectId)).not.toContain('greetings.hi-there');
  });

  it('предел повторов на день', () => {
    const states = new Map(['hi-there', 'how-is-it-going', 'see-you-later'].map((s) => [`greetings.${s}`, stateAfter(`greetings.${s}`, [['review', 12, 3]])]));
    expect(dueToday({ now: NOW, tzOffset: TZ, manifest, states, schedulers })).toHaveLength(3);
    expect(planDay({ now: NOW, tzOffset: TZ, manifest, states, schedulers, currentStage: 1, newAllowance: 0, maxReviews: 2 }).tasks).toHaveLength(2);
  });
});

describe('минимальный день (FR-025)', () => {
  const minimal = (states: PlanInput['states'], newAllowance = 8, fillSeconds = 600) =>
    planDay({ now: NOW, tzOffset: TZ, manifest, states, schedulers, currentStage: 1, newAllowance, maxReviews: 28, warmupSize: 0, fillSeconds });
  const seconds = (plan: DayPlan) => plan.tasks.reduce((sum, task) => sum + TASK_SECONDS[task.kind], 0);
  const due = (...slugs: string[]) => new Map(slugs.map((s) => [`greetings.${s}`, stateAfter(`greetings.${s}`, [['review', 12, 3]])]));

  it('без повторов — проверка темы и новые, пока укладываются в отведённое время', () => {
    const plan = minimal(new Map(), 8, 300);
    expect(plan.tasks.map((t) => t.kind)).toEqual([...Array(5).fill('entry_check'), 'new', 'new']);
    expect(plan.newCount).toBe(2);
    expect(seconds(plan)).toBeLessThanOrEqual(300);
  });

  it('повторы идут первыми, новые занимают только оставшееся время', () => {
    const plan = minimal(due('hi-there', 'see-you-later'), 8, 2 * TASK_SECONDS.review + TASK_SECONDS.new);
    expect(plan.tasks.map((t) => t.kind)).toEqual(['review', 'review', 'new']);
  });

  it('повторов хватает на всё время — новых нет', () => {
    const plan = minimal(due('hi-there', 'see-you-later'), 8, 2 * TASK_SECONDS.review);
    expect(plan.tasks.map((t) => t.kind)).toEqual(['review', 'review']);
  });

  it('новых не больше дневной нормы, а при долге — ни одного', () => {
    expect(minimal(due('hi-there'), 2).newCount).toBe(2);
    expect(minimal(due('hi-there'), 0).newCount).toBe(0);
  });
});

const newOnly = (n: number): DayPlan => {
  const tasks = manifest.items.slice(0, n).map((i) => ({ subjectId: i.id, topicId: i.topic, kind: 'new' as const }));
  return { tasks, dueCount: 0, newCount: tasks.length };
};

describe('занятие', () => {
  it('«Не вспомнил» возвращает выражение в этом же занятии', () => {
    let session = createSession('s', '2026-12-21', newOnly(5));
    const failed = stateAfter('greetings.hi-there', [['review', 0, 1]]);
    session = answer(session, 1, failed, NOW);
    const repeats = session.queue.slice(session.index).filter((t) => t.subjectId === 'greetings.hi-there');
    expect(repeats).toEqual([expect.objectContaining({ kind: 'review', attempt: 1 })]);
  });

  it('после 6 минут порция заканчивается, ответы запоминаются, трудные выражения видны в итоге', () => {
    let session = createSession('s', '2026-12-21', newOnly(5));
    const ratings = [3, 2, 3, 3] as const;
    for (const rating of ratings) session = answer(session, rating, null, NOW);
    expect(portionFinished(session)).toBe(true);
    expect(isFinished(session)).toBe(false);
    expect(hardItems(session)).toEqual(['greetings.how-is-it-going']);
    expect(currentTask(session)?.subjectId).toBe('greetings.i-agree');
  });
});

describe('активное время (FR-027)', () => {
  const minute = 60_000;

  it('пауза дольше 2 минут не считается', () => {
    expect(activeTime(40_000)).toBe(40_000);
    expect(activeTime(15 * minute)).toBe(2 * minute);
  });

  it('у говорения круги засчитываются целиком, а сверх них — не больше 2 минут', () => {
    const monologue = [180, 120, 60];
    expect(activeTime(7 * minute, monologue)).toBe(7 * minute);
    expect(activeTime(30 * minute, monologue)).toBe(8 * minute);
  });

  it('часы устройства перевели назад — ноль, а не отрицательное время', () => {
    expect(activeTime(-5000)).toBe(0);
  });
});

describe('выбор упражнения', () => {
  it('новое выражение — повтор за диктором', () => {
    expect(chooseExercise(item('hi-there'), null, 'new').exercise).toBe('shadow');
  });

  it('ступени: закрепление — подсказка или пропуск, перенос — ситуация, свободное — своё предложение', () => {
    const base = stateAfter('greetings.hi-there', [['review', 3, 3]]);
    expect(['cue', 'cloze']).toContain(chooseExercise(item('hi-there'), { ...base, rung: 2 }, 'review').exercise);
    expect(chooseExercise(item('hi-there'), { ...base, rung: 3 }, 'review').exercise).toBe('situation');
    expect(chooseExercise(item('hi-there'), { ...base, rung: 4 }, 'review').exercise).toBe('own');
  });

  it('своё предложение называет выражение и чередуется с ситуацией, где его надо вспомнить', () => {
    const base = { ...stateAfter('greetings.hi-there', [['review', 3, 3]]), rung: 4 as const };
    const views = [2, 3, 4, 5].map((variantCursor) => chooseExercise(item('hi-there'), { ...base, variantCursor }, 'review'));
    expect(views.map((view) => view.exercise)).toEqual(['situation', 'own', 'situation', 'own']);
    expect(views[0]!.source).toBeUndefined();
    expect(views[1]!.source).toBe(item('hi-there').form);
  });

  it('варианты меняются вместе со счётчиком (FR-017)', () => {
    const base = stateAfter('greetings.hi-there', [['review', 3, 3]]);
    const a = chooseExercise(item('hi-there'), { ...base, rung: 2, variantCursor: 0 }, 'review');
    const b = chooseExercise(item('hi-there'), { ...base, rung: 2, variantCursor: 2 }, 'review');
    expect(a.exercise).toBe('cue');
    expect(b.exercise).toBe('cue');
    expect(a.prompt.en).not.toBe(b.prompt.en);
  });

  it('типичная ошибка на закреплении — «Исправь ошибку»', () => {
    const base = stateAfter('greetings.i-agree', [['review', 3, 3]]);
    expect(chooseExercise(item('i-agree'), { ...base, rung: 2 }, 'review')).toMatchObject({ exercise: 'fix', source: 'I am agree' });
  });
});

describe('следующее занятие', () => {
  const next = (overrides: Partial<NextSessionInput>) =>
    nextSession({ now: NOW, tzOffset: TZ, manifest, states: new Map(), schedulers, currentStage: 1, newLeftToday: 0, newPerDay: 8, ...overrides });

  it('у нового ученика — сегодня, с новыми выражениями', () => {
    expect(next({ newLeftToday: 3 })).toMatchObject({ when: 'today', reviews: 0, news: 3, speaking: false });
  });

  it('минуты — всё занятие, вместе с проверкой темы и говорением (FR-028)', () => {
    const speaking: Manifest['speaking'] = [{ id: 's1.monologue.a', stage: 1, format: 'monologue_321' }];
    const seconds = 5 * TASK_SECONDS.entry_check + 3 * TASK_SECONDS.new + TASK_SECONDS.speaking;
    expect(next({ manifest: { ...manifest, speaking }, newLeftToday: 3 })).toMatchObject({ speaking: true, minutes: Math.round(seconds / 60) });
  });

  it('повторов не больше, чем войдёт в занятие', () => {
    const states = new Map(['hi-there', 'how-is-it-going', 'see-you-later'].map((s) => [`greetings.${s}`, stateAfter(`greetings.${s}`, [['review', 12, 3]])]));
    expect(next({ states, maxReviews: 2 })).toMatchObject({ when: 'today', reviews: 2 });
  });

  it('всё сделано — завтра, с повторами, которые подойдут к завтрашнему дню', () => {
    const states = new Map([['greetings.hi-there', stateAfter('greetings.hi-there', [['review', 0, 3]])]]);
    expect(next({ states })).toMatchObject({ when: 'tomorrow', reviews: 1 });
  });

  it('контент пройден — день ближайшего повтора', () => {
    const states = new Map([['greetings.hi-there', stateAfter('greetings.hi-there', [['review', 9, 3], ['review', 6, 3], ['review', 0, 3]])]]);
    const later = next({ states, manifest: { ...manifest, topics: [] } });
    expect(later).toMatchObject({ when: 'later', reviews: 1, news: 0 });
    expect(later.dayKey > '2026-12-22').toBe(true);
  });
});
