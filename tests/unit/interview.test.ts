import { beforeAll, describe, expect, it } from 'vitest';
import type { ItemIndexEntry, Manifest, StageId, TopicIndexEntry } from '../../src/shared/content/types.ts';
import { withPersonal } from '../../src/shared/personal.ts';
import { interviewStep, pickNew, pickSpeaking, planDay, TASK_SECONDS, type PlannedTask } from '../../src/shared/plan/queue.ts';
import type { MemoryState } from '../../src/shared/srs/apply-event.ts';
import { getSchedulers, type Schedulers } from '../../src/shared/srs/scheduler.ts';

const NOW = new Date('2026-12-29T09:00:00Z');
const TZ = -180;

function topic(id: string, stage: StageId, order: number, n: number): { topic: TopicIndexEntry; items: ItemIndexEntry[] } {
  const items = Array.from({ length: n }, (_, i): ItemIndexEntry => ({ id: `${id}.i${i}`, topic: id, stage, group: 'core', why: 'talk', kind: 'formula' }));
  return { topic: { id, stage, order, title: { en: id, ru: id }, benefit: { en: id, ru: id }, items: items.map((i) => i.id), file: '' }, items };
}

const parts = [topic('talk', 1, 10, 20), topic('me', 1, 90, 6), topic('next', 2, 10, 20), topic('star', 2, 90, 6)];
const manifest: Pick<Manifest, 'items' | 'topics' | 'speaking' | 'interview'> = {
  topics: parts.map((p) => p.topic),
  items: parts.flatMap((p) => p.items),
  speaking: [
    { id: 's1.monologue.day', stage: 1, format: 'monologue_321' },
    { id: 's1.monologue.trip', stage: 1, format: 'monologue_321' },
    { id: 's1.question.me', stage: 1, format: 'timed_question' },
    { id: 's2.monologue.city', stage: 2, format: 'monologue_321' },
    { id: 's2.question.star', stage: 2, format: 'timed_question' },
  ],
  interview: [
    { topic: 'me', speaking: ['s1.question.me'] },
    { topic: 'star', speaking: ['s2.question.star'] },
  ],
};

const state = (subjectId: string, fields: Partial<MemoryState> = {}): [string, MemoryState] => [
  subjectId,
  {
    subjectId, mode: 'review', rung: 1, due: '2027-02-01T00:00:00.000Z', card: null, scheduledDays: 30, reps: 2, lapses: 0,
    lastReview: '2026-12-20T09:00:00.000Z', lastAnsweredAt: '2026-12-20T09:00:00.000Z', variantCursor: 1, ...fields,
  },
];
const introduced = (id: string) => parts.find((p) => p.topic.id === id)!.items.map((item) => state(item.id));
const byTopic = (items: ItemIndexEntry[]) => items.map((item) => item.topic).join(' ');

describe('новые выражения из дорожки (FR-112)', () => {
  it('четверть — дорожка, из остальных около 80% — этап и 20% — следующий', () => {
    expect(byTopic(pickNew(manifest, new Map(), 1, 8))).toBe('me me talk talk talk talk talk next');
  });

  it('следующая тема дорожки начинается, даже если её этап ещё закрыт', () => {
    expect(byTopic(pickNew(manifest, new Map(introduced('me')), 1, 8))).toBe('star star talk talk talk talk talk next');
  });

  it('дорожка закончилась — все новые из этапов; этапы закончились — из дорожки', () => {
    expect(byTopic(pickNew(manifest, new Map([...introduced('me'), ...introduced('star')]), 1, 5))).toBe('talk talk talk talk next');
    expect(byTopic(pickNew(manifest, new Map([...introduced('talk'), ...introduced('next')]), 1, 8))).toBe('me me me me me me star star');
  });

  it('одно новое — из этапа; контент без дорожки — прежнее правило', () => {
    expect(byTopic(pickNew(manifest, new Map(), 1, 1))).toBe('talk');
    const { interview: _, ...old } = manifest;
    expect(byTopic(pickNew(old, new Map(), 1, 5))).toBe('talk talk talk talk next');
  });

  it('номер текущего шага', () => {
    expect(interviewStep(manifest, new Map())).toBe(0);
    expect(interviewStep(manifest, new Map(introduced('me')))).toBe(1);
    expect(interviewStep(manifest, new Map([...introduced('me'), ...introduced('star')]))).toBe(2);
  });
});

describe('говорение на дорожке (FR-113)', () => {
  const pick = (...states: Array<[string, MemoryState]>) =>
    pickSpeaking({ now: NOW, tzOffset: TZ, manifest, states: new Map(states), currentStage: 1 })?.subjectId;

  it('первое — вопрос дорожки, дальше по очереди с заданиями этапа', () => {
    expect(pick()).toBe('s1.question.me');
    expect(pick(state('s1.question.me'))).toBe('s1.monologue.day');
  });

  it('вопросы темы, до которой очередь не дошла, не приходят', () => {
    const half = [state('s1.question.me'), state('s1.monologue.day')];
    expect(pick(...half)).toBe('s1.monologue.trip');
    expect(pick(...half, ...introduced('me'))).toBe('s2.question.star');
  });

  it('повтор и новое чередуются', () => {
    const due = state('s1.question.me', { due: '2026-12-28T09:00:00.000Z', lastAnsweredAt: '2026-12-26T09:00:00.000Z' });
    expect(pick(due, state('s1.monologue.day', { reps: 1, lastAnsweredAt: '2026-12-28T09:00:00.000Z' }))).toBe('s1.question.me');
    expect(pick(due, state('s1.monologue.day', { reps: 2, lastAnsweredAt: '2026-12-28T09:00:00.000Z' }))).toBe('s1.monologue.trip');
  });

  it('новых не осталось — повтор, даже если прошлое говорение тоже было повтором', () => {
    const all = manifest.speaking.map((task) => state(task.id, { due: '2026-12-28T09:00:00.000Z' }));
    expect(pick(...all, ...introduced('me'))).toBe('s1.monologue.day');
  });
});

describe('место говорения и свои фразы (FR-114, FR-107)', () => {
  let schedulers: Schedulers;
  beforeAll(async () => {
    schedulers = await getSchedulers();
  });
  const plan = (newAllowance: number, states = new Map<string, MemoryState>(), m = manifest) =>
    planDay({ now: NOW, tzOffset: TZ, manifest: m, states, schedulers, currentStage: 1, newAllowance, speaking: true, warmupSize: 0 }).tasks;
  const at = (tasks: PlannedTask[]) => tasks.findIndex((task) => task.kind === 'speaking');

  it('после первой порции, но не внутри проверки темы: сразу за первым новым', () => {
    const tasks = plan(8);
    const index = at(tasks);
    expect(tasks.slice(0, index).reduce((sum, task) => sum + TASK_SECONDS[task.kind], 0)).toBeGreaterThanOrEqual(360);
    expect(tasks[index - 1]).toMatchObject({ kind: 'new', topicId: 'talk' });
    expect(tasks[index - 2]!.kind).toBe('entry_check');
    expect(index).toBeLessThan(tasks.length - 1);
  });

  it('заданий меньше чем на порцию — в конце', () => {
    const tasks = plan(1);
    expect(at(tasks)).toBe(tasks.length - 1);
  });

  it('сначала свои фразы — не больше половины нормы, затем четверть от остатка из дорожки', () => {
    const cards = Array.from({ length: 6 }, (_, i) => ({ id: `my.00000000-0000-4000-8000-00000000000${i}`, wrong: 'a', better: 'b', createdAt: '2026-12-29T00:00:00.000Z' }));
    const news = plan(8, new Map(), withPersonal(manifest, cards)).filter((task) => task.kind === 'new');
    expect(news.map((task) => task.topicId).join(' ')).toBe('my my my my me talk talk next');
  });
});
