import type { Exercise } from '../events.ts';
import type { MemoryState } from '../srs/apply-event.ts';
import type { Bilingual, Item } from './types.ts';

export type TaskKind = 'warmup' | 'new' | 'review' | 'known_check' | 'entry_check' | 'speaking';

export interface ExerciseView {
  subjectId: string;
  exercise: Exercise;
  /** Подсказка на английском и по-русски; у повтора за диктором — инструкция. */
  prompt: Bilingual;
  /** Фраза до показа ответа: пропуск, исходник трансформации или выражение для своего предложения. */
  source?: string;
  /** Эталон: показывается и озвучивается после «Показать ответ». */
  answer: string;
  forms: string[];
  note?: string;
  rule?: Bilingual;
  mistake?: Item['mistake'];
}

const at = <T>(list: T[], cursor: number): T | undefined => (list.length ? list[cursor % list.length] : undefined);

export const SHADOW: Bilingual = { en: 'Listen and repeat out loud, two or three times.', ru: 'Послушай и повтори вслух два-три раза.' };
export const FIX: Bilingual = { en: 'Say it correctly.', ru: 'Скажи правильно.' };

function shadow(item: Item, cursor: number): ExerciseView {
  const example = at(item.examples, cursor)!;
  return { subjectId: item.id, exercise: 'shadow', prompt: SHADOW, source: example.en, answer: example.en, forms: forms(item), note: example.ru, rule: item.rule, mistake: item.mistake };
}

function cue(item: Item, cursor: number): ExerciseView | null {
  const c = at(item.cues, cursor);
  return c ? { subjectId: item.id, exercise: 'cue', prompt: { en: c.en, ru: c.ru }, answer: c.answer, forms: forms(item) } : null;
}

function cloze(item: Item, cursor: number): ExerciseView | null {
  const c = at(item.clozes, cursor);
  return c
    ? { subjectId: item.id, exercise: 'cloze', prompt: { en: 'Say the whole sentence with the missing words.', ru: `Скажи всю фразу целиком: «${c.ru}»` }, source: c.text, answer: c.answer, forms: forms(item) }
    : null;
}

function situation(item: Item, cursor: number): ExerciseView | null {
  const s = at(item.situations, cursor);
  return s ? { subjectId: item.id, exercise: 'situation', prompt: { en: s.en, ru: s.ru }, answer: s.model, forms: forms(item) } : null;
}

function transform(item: Item, cursor: number): ExerciseView | null {
  const t = at(item.transforms, cursor);
  return t ? { subjectId: item.id, exercise: 'transform', prompt: t.instruction, source: t.source, answer: t.model, forms: forms(item) } : null;
}

function own(item: Item, cursor: number): ExerciseView | null {
  if (!item.own) return null;
  const sample = at(item.examples, cursor)!;
  return { subjectId: item.id, exercise: 'own', prompt: item.own, source: item.form, answer: sample.en, forms: forms(item), note: 'Это пример с тем же выражением — сравни со своей фразой.' };
}

function fix(item: Item): ExerciseView | null {
  if (!item.mistake) return null;
  return { subjectId: item.id, exercise: 'fix', prompt: FIX, source: item.mistake.wrong, answer: item.mistake.right, forms: forms(item), mistake: item.mistake };
}

export function forms(item: Item): string[] {
  return [item.form, ...item.variants];
}

/**
 * Упражнение по ступени памяти (FR-015, data-model memory_state.rung): знакомство → закрепление → перенос →
 * свободное использование; вариант меняется по memory_state.variant_cursor (FR-017).
 */
export function chooseExercise(item: Item, state: MemoryState | null, kind: TaskKind): ExerciseView {
  const cursor = state?.variantCursor ?? 0;
  if (kind === 'entry_check') return cue(item, cursor) ?? situation(item, cursor) ?? shadow(item, cursor);
  if (kind === 'warmup' || kind === 'new' || !state || (state.reps === 0 && state.mode !== 'known_pending')) return shadow(item, cursor);
  if (kind === 'known_check') return cue(item, cursor) ?? situation(item, cursor) ?? shadow(item, cursor);

  const isMistake = item.kind === 'mistake';
  // Два вида упражнений чередуются по чётности счётчика, а вариант внутри вида — по половине счётчика.
  // В своём предложении выражение видно сразу, поэтому на последней ступени память проверяет ситуация.
  const alt = cursor % 2 === 1;
  const v = Math.floor(cursor / 2);
  const options: Array<ExerciseView | null> =
    state.rung <= 1
      ? [isMistake ? fix(item) : null, cue(item, cursor)]
      : state.rung === 2
        ? isMistake
          ? [fix(item), alt ? cloze(item, v) : cue(item, v)]
          : alt
            ? [cloze(item, v), cue(item, v)]
            : [cue(item, v), cloze(item, v)]
        : state.rung === 3
          ? alt && item.transforms.length
            ? [transform(item, v), situation(item, v)]
            : [situation(item, v), transform(item, v)]
          : alt
            ? [own(item, v), situation(item, v)]
            : [situation(item, v), own(item, v)];
  return options.find((option): option is ExerciseView => option !== null) ?? cue(item, cursor) ?? shadow(item, cursor);
}
