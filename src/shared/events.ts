import { z } from 'zod';
import { ERROR_KINDS } from './content/schema.ts';

export const EVENT_KINDS = [
  'review',
  'entry_check',
  'topic_known',
  'known',
  'known_check',
  'other_error',
  'relearn',
  'postpone',
  'speaking',
  'stage_control',
  'day_minimal',
] as const;

export const EXERCISES = [
  'shadow',
  'cue',
  'cloze',
  'situation',
  'transform',
  'own',
  'fix',
  'monologue_321',
  'timed_question',
  'stage_control',
] as const;

export const DEVICES = ['ios', 'android', 'windows', 'other'] as const;

export type EventKind = (typeof EVENT_KINDS)[number];
export type Exercise = (typeof EXERCISES)[number];
export type Device = (typeof DEVICES)[number];
export type Rating = 1 | 2 | 3 | 4;

export const MAX_BATCH = 50;
export const MAX_FUTURE_MS = 5 * 60_000;
export const MAX_AGE_MS = 60 * 24 * 60 * 60_000;
export const DAY_SUBJECT = 'day';

const NEEDS_RATING: ReadonlySet<EventKind> = new Set(['review', 'entry_check', 'known_check', 'speaking', 'stage_control']);

export const answerEventSchema = z
  .strictObject({
    id: z.uuid(),
    subjectId: z.string().min(1).max(200),
    kind: z.enum(EVENT_KINDS),
    exercise: z.enum(EXERCISES).nullable().default(null),
    rating: z
      .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
      .nullable()
      .default(null),
    errorKind: z.enum(ERROR_KINDS).nullable().default(null),
    answeredAt: z.iso.datetime({ offset: true }),
    dayKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    activeMs: z.number().int().min(0).max(3_600_000),
    sessionId: z.string().min(1).max(64),
    portionNo: z.number().int().min(0).max(1000),
    device: z.enum(DEVICES),
  })
  .superRefine((event, ctx) => {
    if (NEEDS_RATING.has(event.kind) && event.rating === null) {
      ctx.addIssue({ code: 'custom', path: ['rating'], message: `для ${event.kind} нужна оценка` });
    }
    if (event.kind === 'stage_control' && event.rating !== null && event.rating !== 1 && event.rating !== 3) {
      ctx.addIssue({ code: 'custom', path: ['rating'], message: 'контрольное задание: 1 — не пройдено, 3 — пройдено' });
    }
    if (event.kind === 'other_error' && event.errorKind === null) {
      ctx.addIssue({ code: 'custom', path: ['errorKind'], message: 'для other_error нужен вид ошибки' });
    }
    if ((event.kind === 'day_minimal') !== (event.subjectId === DAY_SUBJECT)) {
      ctx.addIssue({ code: 'custom', path: ['subjectId'], message: `subjectId «${DAY_SUBJECT}» только у day_minimal` });
    }
  });

export type AnswerEvent = z.output<typeof answerEventSchema>;
export type AnswerEventInput = z.input<typeof answerEventSchema>;

export const eventBatchSchema = z.strictObject({ events: z.array(z.unknown()).min(1).max(MAX_BATCH) });

export type TimeProblem = 'future' | 'too_old';

export function timeProblem(event: Pick<AnswerEvent, 'answeredAt'>, now: Date): TimeProblem | null {
  const at = Date.parse(event.answeredAt);
  if (at > now.getTime() + MAX_FUTURE_MS) return 'future';
  if (at < now.getTime() - MAX_AGE_MS) return 'too_old';
  return null;
}

/** Порядок применения событий: по времени ответа, при равенстве — по id. */
export function compareEvents(a: Pick<AnswerEvent, 'answeredAt' | 'id'>, b: Pick<AnswerEvent, 'answeredAt' | 'id'>): number {
  return Date.parse(a.answeredAt) - Date.parse(b.answeredAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
