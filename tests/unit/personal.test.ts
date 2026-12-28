import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { loadContent } from '../../scripts/content-lib.ts';
import { indexItems, topicEntry } from '../../src/shared/content/manifest.ts';
import type { Manifest } from '../../src/shared/content/types.ts';
import { validateContent } from '../../src/shared/content/validate.ts';
import { isPersonalId, personalView, withPersonal, type PersonalCard } from '../../src/shared/personal.ts';
import { stageProgress, weekLoad } from '../../src/shared/plan/home.ts';
import { planDay, unintroduced, type PlanInput } from '../../src/shared/plan/queue.ts';
import { applyEvent, type MemoryState } from '../../src/shared/srs/apply-event.ts';
import { getSchedulers, type Schedulers } from '../../src/shared/srs/scheduler.ts';

const NOW = new Date('2026-12-29T09:00:00Z');
const TZ = -180;
const card = (n: number): PersonalCard => ({ id: `my.00000000-0000-4000-8000-${String(n).padStart(12, '0')}`, wrong: `wrong ${n}`, better: `better ${n}`, createdAt: NOW.toISOString() });
const cards = [1, 2, 3, 4, 5, 6].map(card);

let schedulers: Schedulers;
let base: Pick<Manifest, 'items' | 'topics'>;

beforeAll(async () => {
  schedulers = await getSchedulers();
  const { content } = validateContent(loadContent(join(import.meta.dirname, '..', 'fixtures'), 'content'));
  base = { items: indexItems(content.topics), topics: content.topics.map((t) => topicEntry(t, '')) };
});

const plan = (extra: Partial<PlanInput> = {}) =>
  planDay({ now: NOW, tzOffset: TZ, manifest: withPersonal(base, cards), states: new Map(), schedulers, currentStage: 1, newAllowance: 4, ...extra });
const own = (tasks: Array<{ subjectId: string }>) => tasks.filter((t) => isPersonalId(t.subjectId)).map((t) => t.subjectId);

describe('личные карточки (specs/014-claude-review)', () => {
  it('новые стоят перед темой, занимают не больше половины нормы и обходятся без проверки', () => {
    const { tasks, newCount } = plan();
    expect(newCount).toBe(4);
    expect(own(tasks)).toEqual([cards[0]!.id, cards[1]!.id]);
    expect(tasks.slice(0, 2).every((t) => t.kind === 'new' && t.topicId === 'my')).toBe(true);
    expect(own(plan({ newAllowance: 0 }).tasks)).toEqual([]);
    expect(own(plan({ newAllowance: 1 }).tasks)).toHaveLength(1);
  });

  it('без них план прежний; закончились выражения тем — карточки занимают всю норму', () => {
    const without = planDay({ now: NOW, tzOffset: TZ, manifest: base, states: new Map(), schedulers, currentStage: 1, newAllowance: 4 });
    expect(own(without.tasks)).toEqual([]);
    expect(without.newCount).toBe(4);
    expect(own(plan({ manifest: withPersonal({ ...base, topics: [] }, cards) }).tasks)).toHaveLength(4);
  });

  it('повторяются по сроку, видны в нагрузке недели, но не входят в ядро этапа и запас новых', () => {
    const id = cards[0]!.id;
    const state = applyEvent(null, { id: 'e', subjectId: id, kind: 'review', rating: 3, answeredAt: '2026-12-01T09:00:00Z' }, 'active', schedulers) as MemoryState;
    const states = new Map([[id, state]]);
    const manifest = withPersonal(base, cards);
    expect(plan({ states, newAllowance: 0 }).tasks).toEqual([{ subjectId: id, topicId: 'my', kind: 'review' }]);
    expect(weekLoad(NOW, TZ, manifest, states)[0]!.reviews).toBe(1);
    expect(stageProgress(manifest, states, 1)).toEqual(stageProgress(base, new Map(), 1));
    expect(unintroduced(manifest, new Map(), 2)).toEqual(unintroduced(base, new Map(), 2));
  });

  it('задание: своя фраза → правильная; в разминке — повтор правильной', () => {
    expect(personalView(cards[0]!, 'review')).toMatchObject({ exercise: 'fix', source: 'wrong 1', answer: 'better 1' });
    expect(personalView(cards[0]!, 'warmup')).toMatchObject({ exercise: 'shadow', source: 'better 1', answer: 'better 1' });
  });

  it('узнаёт только свои идентификаторы', () => {
    expect(isPersonalId(cards[0]!.id)).toBe(true);
    expect(isPersonalId('my.phrase')).toBe(false);
    expect(isPersonalId('small-talk-basics.how-is-it-going')).toBe(false);
  });
});
