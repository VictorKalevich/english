import { FIX, SHADOW, type ExerciseView, type TaskKind } from './content/exercise.ts';
import type { ItemIndexEntry, Manifest } from './content/types.ts';

/** Фраза ученика, которую поправил Claude (specs/014-claude-review). */
export interface PersonalCard {
  /** `my.<uuid>` — он же предмет в журнале ответов и в памяти. */
  id: string;
  wrong: string;
  better: string;
  createdAt: string;
}

export type NewPersonalCard = Omit<PersonalCard, 'createdAt'>;

/** Тема личных карточек в указателе: в контенте такой нет, поэтому проверки перед темой и файла с текстами у неё нет. */
export const PERSONAL_TOPIC = 'my';
export const MAX_PHRASE = 200;
export const MAX_NEW_CARDS = 20;
export const MAX_CARDS = 500;

const ID = /^my\.[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isPersonalId(id: string): boolean {
  return ID.test(id);
}

/** Указатель выражений вместе с личными карточками: очередь, неделя и память работают с ними как с остальными. */
export function withPersonal<T extends Pick<Manifest, 'items'>>(manifest: T, cards: PersonalCard[]): T {
  if (cards.length === 0) return manifest;
  const own = cards.map((card): ItemIndexEntry => ({ id: card.id, topic: PERSONAL_TOPIC, stage: 1, group: 'active', why: 'talk', kind: 'mistake' }));
  return { ...manifest, items: [...manifest.items, ...own] };
}

/** Упражнение по карточке: своя фраза → правильный вариант; в разминке — повтор правильного за диктором. */
export function personalView(card: PersonalCard, kind: TaskKind): ExerciseView {
  const view = { subjectId: card.id, answer: card.better, forms: [] };
  return kind === 'warmup'
    ? { ...view, exercise: 'shadow', prompt: SHADOW, source: card.better }
    : { ...view, exercise: 'fix', prompt: FIX, source: card.wrong };
}
