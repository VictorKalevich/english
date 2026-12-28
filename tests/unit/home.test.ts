import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadContent } from '../../scripts/content-lib.ts';
import { indexItems, topicEntry } from '../../src/shared/content/manifest.ts';
import type { ItemIndexEntry, TopicIndexEntry } from '../../src/shared/content/types.ts';
import { validateContent } from '../../src/shared/content/validate.ts';
import type { AnswerEvent } from '../../src/shared/events.ts';
import { nextSession, stageProgress, weekLoad } from '../../src/shared/plan/home.ts';
import { applyEvent, type MemoryState } from '../../src/shared/srs/apply-event.ts';
import { getSchedulers, type Schedulers } from '../../src/shared/srs/scheduler.ts';

const TZ = -180;
const NOW = new Date('2026-12-21T09:00:00Z');
const DAY = 86_400_000;

let schedulers: Schedulers;
let items: ItemIndexEntry[];
let topics: TopicIndexEntry[];

beforeAll(async () => {
  schedulers = await getSchedulers();
  const { content } = validateContent(loadContent(join(import.meta.dirname, '..', 'fixtures'), 'content'));
  items = indexItems(content.topics);
  topics = content.topics.map((t) => topicEntry(t, ''));
});

let seq = 0;
function state(subjectId: string, steps: Array<[AnswerEvent['kind'], number, AnswerEvent['rating']]>): MemoryState {
  let s: MemoryState | null = null;
  for (const [kind, daysAgo, rating] of steps) {
    seq += 1;
    s = applyEvent(s, { id: `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`, subjectId, kind, rating, answeredAt: new Date(NOW.getTime() - daysAgo * DAY).toISOString() }, 'core', schedulers);
  }
  return s!;
}

describe('главный экран', () => {
  it('в любом состоянии есть ответ «когда прийти» (SC-005)', () => {
    const cases: Array<[ReadonlyMap<string, MemoryState>, number, boolean]> = [
      [new Map(), 8, true],
      [new Map(), 0, true],
      [new Map(), 0, false],
      [new Map([['greetings.hi-there', state('greetings.hi-there', [['review', 0, 3]])]]), 0, false],
      [new Map([['greetings.hi-there', state('greetings.hi-there', [['review', 20, 3]])]]), 0, false],
    ];
    for (const [states, newLeftToday, hasNew] of cases) {
      const manifest = { items, topics: hasNew ? topics : [] };
      const next = nextSession({ now: NOW, tzOffset: TZ, manifest, states, schedulers, currentStage: 1, newLeftToday, newPerDay: 8 });
      expect(['today', 'tomorrow', 'later']).toContain(next.when);
      expect(next.dayKey >= '2026-12-21').toBe(true);
    }
  });

  it('нагрузка на неделю: просроченное — сегодня, дальше по срокам', () => {
    const overdue = state('greetings.hi-there', [['review', 20, 3]]);
    const fresh = state('greetings.how-is-it-going', [['review', 0, 3]]);
    const week = weekLoad(NOW, TZ, { items }, new Map([['greetings.hi-there', overdue], ['greetings.how-is-it-going', fresh]]));
    expect(week).toHaveLength(7);
    expect(week[0]).toEqual({ dayKey: '2026-12-21', reviews: 1 });
    expect(week.reduce((sum, d) => sum + d.reviews, 0)).toBe(2);
  });

  it('доля ядра этапа: интервал ≥ 21 дня и «Я это знаю» держатся в памяти', () => {
    const coreIds = items.filter((i) => i.group === 'core').map((i) => i.id);
    let long = state(coreIds[0]!, [['review', 60, 3]]);
    for (const daysAgo of [55, 45, 30]) long = applyEvent(long, { id: crypto.randomUUID(), subjectId: coreIds[0]!, kind: 'review', rating: 4, answeredAt: new Date(NOW.getTime() - daysAgo * DAY).toISOString() }, 'core', schedulers)!;
    const states = new Map<string, MemoryState>([
      [coreIds[0]!, long],
      [coreIds[1]!, state(coreIds[1]!, [['known', 1, null]])],
      [coreIds[2]!, state(coreIds[2]!, [['review', 1, 3]])],
    ]);
    expect(long.scheduledDays).toBeGreaterThanOrEqual(21);
    const progress = stageProgress({ items }, states, 1);
    expect(progress).toMatchObject({ core: coreIds.length, held: 2 });
    expect(progress.share).toBeCloseTo(2 / coreIds.length);
    expect(progress.toGate).toBe(Math.ceil(coreIds.length * 0.8) - 2);
  });
});
