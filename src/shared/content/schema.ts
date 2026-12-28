import { z } from 'zod';

export const LIMITS = {
  prompt: 220,
  example: 160,
  rule: 400,
  topicItems: { min: 5, max: 40 },
} as const;

const text = (max?: number) => (max ? z.string().trim().min(1).max(max) : z.string().trim().min(1));
const bilingual = (max?: number) => z.strictObject({ en: text(max), ru: text(max) });

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'ожидается slug: латиница в нижнем регистре, цифры и дефисы');
const dottedId = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$/, 'ожидается id вида «тема.выражение»');

export const STAGE_IDS = [1, 2] as const;
export const stageId = z.union([z.literal(1), z.literal(2)]);

export const ITEM_KINDS = ['formula', 'linker', 'collocation', 'phrasal', 'idiom', 'pattern', 'mistake', 'survival'] as const;
export const ITEM_GROUPS = ['core', 'active', 'familiar', 'recognition'] as const;
export const ITEM_WHY = ['talk', 'interview', 'rare'] as const;
export const CEFR = ['A2', 'B1', 'B2', 'C1'] as const;
export const ERROR_KINDS = ['article', 'preposition', 'tense', 'word_order', 'pronunciation', 'other'] as const;
export const SPEAKING_FORMATS = ['monologue_321', 'timed_question', 'stage_control'] as const;

export const cueSchema = z.strictObject({ en: text(LIMITS.prompt), ru: text(LIMITS.prompt), answer: text() });
export const clozeSchema = z.strictObject({ text: text(LIMITS.prompt), answer: text(), ru: text(LIMITS.prompt) });
export const situationSchema = z.strictObject({ en: text(LIMITS.prompt), ru: text(LIMITS.prompt), model: text() });
export const transformSchema = z.strictObject({
  instruction: bilingual(LIMITS.prompt),
  source: text(LIMITS.prompt),
  model: text(),
});
export const exampleSchema = bilingual(LIMITS.example);
export const mistakeSchema = z.strictObject({ wrong: text(), right: text(), note: bilingual(LIMITS.rule) });

export const itemSchema = z
  .strictObject({
    id: dottedId,
    kind: z.enum(ITEM_KINDS),
    form: text(),
    variants: z.array(text()).default([]),
    cefr: z.enum(CEFR),
    group: z.enum(ITEM_GROUPS),
    why: z.enum(ITEM_WHY),
    rule: bilingual(LIMITS.rule).optional(),
    cues: z.array(cueSchema).default([]),
    clozes: z.array(clozeSchema).default([]),
    situations: z.array(situationSchema).default([]),
    transforms: z.array(transformSchema).max(3).default([]),
    own: bilingual(LIMITS.prompt).optional(),
    examples: z.array(exampleSchema).min(2).max(3),
    mistake: mistakeSchema.optional(),
    errorKind: z.enum(ERROR_KINDS).optional(),
  })
  .superRefine((item, ctx) => {
    const count = (field: 'cues' | 'clozes' | 'situations', min: number, max: number) => {
      const n = item[field].length;
      if (n < min || n > max) ctx.addIssue({ code: 'custom', path: [field], message: `нужно ${min}–${max}, сейчас ${n}` });
    };
    if (item.group === 'recognition') {
      for (const field of ['cues', 'clozes', 'situations', 'transforms'] as const) {
        if (item[field].length > 0) ctx.addIssue({ code: 'custom', path: [field], message: 'у группы recognition нет упражнений на говорение' });
      }
      if (item.own) ctx.addIssue({ code: 'custom', path: ['own'], message: 'у группы recognition нет упражнений на говорение' });
    } else {
      count('cues', 2, 3);
      count('clozes', 2, 3);
      count('situations', 1, 3);
      if (!item.own) ctx.addIssue({ code: 'custom', path: ['own'], message: 'нужна подсказка «своё предложение»' });
    }
    const isMistake = item.kind === 'mistake';
    if (isMistake !== Boolean(item.mistake)) {
      ctx.addIssue({ code: 'custom', path: ['mistake'], message: 'поле mistake есть тогда и только тогда, когда kind = mistake' });
    }
    if (isMistake !== Boolean(item.errorKind)) {
      ctx.addIssue({ code: 'custom', path: ['errorKind'], message: 'поле errorKind есть тогда и только тогда, когда kind = mistake' });
    }
    item.clozes.forEach((cloze, i) => {
      if (cloze.text.split('___').length !== 2) {
        ctx.addIssue({ code: 'custom', path: ['clozes', i, 'text'], message: 'в тексте должен быть ровно один пропуск ___' });
      }
    });
  });

export const topicSchema = z.strictObject({
  id: slug,
  stage: stageId,
  order: z.number().int().positive(),
  title: bilingual(LIMITS.prompt),
  benefit: bilingual(LIMITS.prompt),
  items: z.array(itemSchema).min(LIMITS.topicItems.min).max(LIMITS.topicItems.max),
});

export const stageSchema = z.strictObject({
  id: stageId,
  title: bilingual(LIMITS.prompt),
  summary: bilingual(LIMITS.rule),
  gate: z.strictObject({
    coreShare: z.number().gt(0).lte(1),
    minIntervalDays: z.number().int().positive(),
    controlTaskId: dottedId,
  }),
});

export const stagesFileSchema = z.strictObject({ stages: z.array(stageSchema).min(1) });

/** Дорожка собеседований: темы по порядку и задания на говорение к каждой (specs/015-interview-track, FR-111). */
export const interviewFileSchema = z.strictObject({
  steps: z.array(z.strictObject({ topic: slug, speaking: z.array(dottedId) })).min(1),
});

export const speakingTaskSchema = z
  .strictObject({
    id: dottedId,
    stage: stageId,
    format: z.enum(SPEAKING_FORMATS),
    topic: bilingual(LIMITS.prompt),
    prompt: bilingual(LIMITS.rule),
    seconds: z.array(z.number().int().positive()).min(1),
    model: text(),
    keyPhrases: z.array(dottedId).default([]),
    checklist: z.array(bilingual(LIMITS.prompt)).default([]),
  })
  .superRefine((task, ctx) => {
    const s = task.seconds;
    const ok =
      task.format === 'monologue_321'
        ? s.length === 3
        : task.format === 'timed_question'
          ? s.length === 1 && s[0]! >= 60 && s[0]! <= 90
          : s.length === 5;
    if (!ok) {
      const expected = { monologue_321: 'три значения (например, [180, 120, 60])', timed_question: 'одно значение 60–90', stage_control: 'пять значений' }[task.format];
      ctx.addIssue({ code: 'custom', path: ['seconds'], message: `для ${task.format} нужно ${expected}` });
    }
    // По числу отметок считается оценка: на коротком чек-листе она теряет смысл.
    if (task.format !== 'stage_control' && task.checklist.length < 3) {
      ctx.addIssue({ code: 'custom', path: ['checklist'], message: 'нужно не меньше трёх пунктов' });
    }
  });

export const speakingFileSchema = z.strictObject({ stage: stageId, tasks: z.array(speakingTaskSchema) });
