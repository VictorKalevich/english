import { describe, expect, it } from 'vitest';
import type { ItemIndexEntry, Manifest, TopicIndexEntry } from '../../src/shared/content/types.ts';
import { controlAvailable, stageProgress } from '../../src/shared/plan/home.ts';
import { pickNew, pickSpeaking } from '../../src/shared/plan/queue.ts';
import type { MemoryState } from '../../src/shared/srs/apply-event.ts';

function topic(id: string, stage: 1 | 2, order: number, n: number): { topic: TopicIndexEntry; items: ItemIndexEntry[] } {
  const items = Array.from({ length: n }, (_, i): ItemIndexEntry => ({ id: `${id}.i${i}`, topic: id, stage, group: 'core', why: 'talk', kind: 'formula' }));
  return { topic: { id, stage, order, title: { en: id, ru: id }, benefit: { en: id, ru: id }, items: items.map((i) => i.id), file: '' }, items };
}

const s1 = topic('s1a', 1, 10, 10);
const s2 = topic('s2a', 2, 10, 10);
const manifest: Pick<Manifest, 'items' | 'topics'> = { items: [...s1.items, ...s2.items], topics: [s1.topic, s2.topic] };

const held = (subjectId: string): MemoryState => ({
  subjectId, mode: 'review', rung: 4, due: '2027-02-01T00:00:00.000Z', card: null, scheduledDays: 30, reps: 5, lapses: 0,
  lastReview: '2026-12-01T00:00:00.000Z', lastAnsweredAt: '2026-12-01T00:00:00.000Z', variantCursor: 5,
});

describe('этапы', () => {
  it('новые: около 80% текущего этапа и 20% следующего (FR-033)', () => {
    const picked = pickNew(manifest, new Map(), 1, 10);
    expect(picked.filter((i) => i.stage === 1)).toHaveLength(8);
    expect(picked.filter((i) => i.stage === 2)).toHaveLength(2);
  });

  it('если следующего этапа нет в контенте — все новые из текущего', () => {
    const onlyStage1 = { items: s1.items, topics: [s1.topic] };
    expect(pickNew(onlyStage1, new Map(), 1, 5).every((i) => i.stage === 1)).toBe(true);
  });

  it('на последнем этапе контента доля «следующего» берётся из текущего', () => {
    expect(pickNew(manifest, new Map(), 2, 5).every((i) => i.stage === 2)).toBe(true);
  });

  it('контрольное задание недоступно ниже порога и доступно с 80% ядра (FR-032)', () => {
    const states7 = new Map(s1.items.slice(0, 7).map((i) => [i.id, held(i.id)]));
    const states8 = new Map(s1.items.slice(0, 8).map((i) => [i.id, held(i.id)]));
    const below = stageProgress(manifest, states7, 1);
    const at = stageProgress(manifest, states8, 1);
    expect(controlAvailable(below, 0.8)).toBe(false);
    expect(below.toGate).toBe(1);
    expect(controlAvailable(at, 0.8)).toBe(true);
  });

  it('говорение: сначала по сроку, иначе новое задание текущего этапа, контрольное — никогда', () => {
    const speaking: Manifest['speaking'] = [
      { id: 's1.control.x', stage: 1, format: 'stage_control' },
      { id: 's1.monologue.a', stage: 1, format: 'monologue_321' },
      { id: 's1.question.b', stage: 1, format: 'timed_question' },
      { id: 's2.question.c', stage: 2, format: 'timed_question' },
    ];
    const now = new Date('2026-12-21T09:00:00Z');
    expect(pickSpeaking({ now, tzOffset: -180, states: new Map(), currentStage: 1, speaking })?.subjectId).toBe('s1.monologue.a');
    const due = new Map([['s1.question.b', { ...held('s1.question.b'), due: '2026-12-20T09:00:00.000Z' }]]);
    expect(pickSpeaking({ now, tzOffset: -180, states: due, currentStage: 1, speaking })?.subjectId).toBe('s1.question.b');
  });
});
