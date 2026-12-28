import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadContent } from '../../scripts/content-lib.ts';
import { indexItems, topicEntry } from '../../src/shared/content/manifest.ts';
import type { ItemIndexEntry, TopicIndexEntry } from '../../src/shared/content/types.ts';
import { validateContent } from '../../src/shared/content/validate.ts';
import { ENTRY_CHECK_SIZE, entryCheckItems, entryOutcome } from '../../src/shared/plan/entry-check.ts';
import { pickMistakeItem } from '../../src/shared/plan/other-error.ts';
import { checkPosition, createSession, finishedEntryCheck, insertTask, removePending, answer } from '../../src/shared/plan/session.ts';
import type { MemoryState } from '../../src/shared/srs/apply-event.ts';

let items: ItemIndexEntry[];
let topic: TopicIndexEntry;
let index: Map<string, ItemIndexEntry>;

beforeAll(() => {
  const { content } = validateContent(loadContent(join(import.meta.dirname, '..', 'fixtures'), 'content'));
  items = indexItems(content.topics);
  topic = topicEntry(content.topics[0]!, '');
  index = new Map(items.map((i) => [i.id, i]));
});

const someState = (subjectId: string, lastAnsweredAt = '2026-12-01T00:00:00.000Z'): MemoryState => ({
  subjectId, mode: 'review', rung: 2, due: '2026-12-30T00:00:00.000Z', card: null, scheduledDays: 5, reps: 2, lapses: 0,
  lastReview: lastAnsweredAt, lastAnsweredAt, variantCursor: 2,
});

describe('проверка перед темой (FR-019)', () => {
  it('5 заданий, сначала ядро', () => {
    const ids = entryCheckItems(topic, index, new Map())!;
    expect(ids).toHaveLength(ENTRY_CHECK_SIZE);
    expect(ids.slice(0, 4).every((id) => index.get(id)!.group === 'core')).toBe(true);
  });

  it('начатая тема не проверяется', () => {
    expect(entryCheckItems(topic, index, new Map([['greetings.hi-there', someState('greetings.hi-there')]]))).toBeNull();
  });

  it('все «Легко» — тема засчитана', () => {
    expect(entryOutcome(topic.items.map((subjectId) => ({ subjectId, rating: 4 as const })))).toEqual({ topicKnown: true, known: topic.items });
  });

  it('хотя бы одно ниже «Легко» — тема изучается, «Легко» засчитываются по одному', () => {
    const answers = topic.items.map((subjectId, i) => ({ subjectId, rating: (i === 2 ? 3 : 4) as 3 | 4 }));
    const outcome = entryOutcome(answers);
    expect(outcome.topicKnown).toBe(false);
    expect(outcome.known).toHaveLength(4);
    expect(outcome.known).not.toContain(topic.items[2]);
  });

  it('конец проверки виден по очереди занятия; засчитанная тема убирает свои новые задания', () => {
    const tasks = [
      ...topic.items.map((subjectId) => ({ subjectId, topicId: topic.id, kind: 'entry_check' as const })),
      ...topic.items.map((subjectId) => ({ subjectId, topicId: topic.id, kind: 'new' as const })),
    ];
    let session = createSession('s', '2026-12-21', { tasks, dueCount: 0, newCount: 5 });
    expect(checkPosition(session)).toEqual({ number: 1, total: 5 });
    for (let i = 0; i < 4; i++) session = answer(session, 4, null, new Date());
    expect(checkPosition(session)).toEqual({ number: 5, total: 5 });
    expect(finishedEntryCheck(session, topic.id)).toBeNull();
    session = answer(session, 4, null, new Date());
    expect(checkPosition(session)).toBeNull();
    expect(entryOutcome(finishedEntryCheck(session, topic.id)!).topicKnown).toBe(true);
    session = removePending(session, (t) => t.topicId === topic.id && t.kind === 'new');
    expect(session.queue.slice(session.index)).toEqual([]);
  });
});

describe('«Другая ошибка» (FR-011, research.md R8)', () => {
  it('сначала невведённое упражнение на этот вид ошибки', () => {
    expect(pickMistakeItem(items, new Map(), 'tense')?.id).toBe('greetings.i-agree');
  });

  it('вида other и вида без упражнений — ничего', () => {
    expect(pickMistakeItem(items, new Map(), 'other')).toBeNull();
    expect(pickMistakeItem(items, new Map(), 'article')).toBeNull();
  });

  it('уже стоящее в очереди не берётся; давно повторённое — берётся', () => {
    expect(pickMistakeItem(items, new Map(), 'tense', new Set(['greetings.i-agree']))).toBeNull();
    expect(pickMistakeItem(items, new Map([['greetings.i-agree', someState('greetings.i-agree')]]), 'tense')?.id).toBe('greetings.i-agree');
  });

  it('упражнение встаёт через два задания от текущего', () => {
    const session = createSession('s', '2026-12-21', { tasks: topic.items.map((subjectId) => ({ subjectId, topicId: topic.id, kind: 'review' as const })), dueCount: 5, newCount: 0 });
    const next = insertTask(session, { subjectId: 'greetings.i-agree', topicId: topic.id, kind: 'new' });
    expect(next.queue[2]).toMatchObject({ subjectId: 'greetings.i-agree', kind: 'new', attempt: 0 });
  });
});
