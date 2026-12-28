import type { z } from 'zod';
import { interviewFileSchema, speakingFileSchema, stagesFileSchema, topicSchema } from './schema.ts';
import type { InterviewStep, Item, SpeakingTask, Stage, Topic } from './types.ts';

export interface SourceFile {
  /** Путь от корня репозитория, с прямыми слешами: content/topics/1/010-small-talk.json */
  path: string;
  data: unknown;
  parseError?: string;
}

export interface ContentInput {
  stages: SourceFile | null;
  topics: SourceFile[];
  speaking: SourceFile[];
  interview: SourceFile | null;
}

export interface ContentError {
  file: string;
  id?: string;
  field?: string;
  message: string;
}

export interface Content {
  stages: Stage[];
  topics: Topic[];
  speaking: SpeakingTask[];
  interview: InterviewStep[];
}

export interface ContentReport {
  topics: number;
  items: number;
  itemsByStage: Record<string, number>;
  itemsByGroup: Record<string, number>;
  itemsByKind: Record<string, number>;
  speakingByFormat: Record<string, number>;
  interviewTopics: number;
}

export interface ValidationResult {
  errors: ContentError[];
  content: Content;
  report: ContentReport;
}

export function formatError(error: ContentError): string {
  return [error.file, error.id, error.field].filter(Boolean).join(' › ') + `: ${error.message}`;
}

/** Нормализация для сравнения форм: регистр, типографские апострофы, пунктуация, пробелы. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/\.\.\./g, '…')
    .replace(/[^\p{L}\p{N}'…\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Содержит ли текст форму; «…» в форме — место для своих слов, части должны идти по порядку. */
export function containsForm(text: string, form: string): boolean {
  const haystack = ` ${normalize(text).replace(/…/g, ' ')} `;
  const parts = normalize(form)
    .split('…')
    .map((part) => part.trim())
    .filter(Boolean);
  let from = 0;
  for (const part of parts) {
    const at = haystack.indexOf(` ${part} `, from);
    if (at < 0) return false;
    from = at + part.length + 1;
  }
  return parts.length > 0;
}

function pathOf(path: PropertyKey[]): string {
  return path.reduce<string>((acc, key) => (typeof key === 'number' ? `${acc}[${key}]` : acc ? `${acc}.${String(key)}` : String(key)), '');
}

function schemaErrors(file: SourceFile, error: z.ZodError): ContentError[] {
  if (file.parseError) return [{ file: file.path, message: `не JSON: ${file.parseError}` }];
  const raw = file.data as { items?: Array<{ id?: unknown }>; tasks?: Array<{ id?: unknown }>; id?: unknown };
  return error.issues.map((issue) => {
    const [head, index, ...rest] = issue.path;
    const list = head === 'items' ? raw?.items : head === 'tasks' ? raw?.tasks : undefined;
    const owner = list && typeof index === 'number' ? list[index]?.id : undefined;
    if (typeof owner === 'string') return { file: file.path, id: owner, field: pathOf(rest) || undefined, message: issue.message };
    return { file: file.path, id: typeof raw?.id === 'string' ? raw.id : undefined, field: pathOf(issue.path) || undefined, message: issue.message };
  });
}

function bump(map: Record<string, number>, key: string) {
  map[key] = (map[key] ?? 0) + 1;
}

export function validateContent(input: ContentInput): ValidationResult {
  const errors: ContentError[] = [];
  const content: Content = { stages: [], topics: [], speaking: [], interview: [] };
  const fileOf = new Map<string, string>();

  if (!input.stages) {
    errors.push({ file: 'content/stages.json', message: 'файл этапов не найден' });
  } else {
    const parsed = stagesFileSchema.safeParse(input.stages.data);
    if (parsed.success) content.stages = parsed.data.stages;
    else errors.push(...schemaErrors(input.stages, parsed.error));
  }

  const unparsedItemIds = new Set<string>();
  for (const file of input.topics) {
    const parsed = topicSchema.safeParse(file.data);
    if (!parsed.success) {
      errors.push(...schemaErrors(file, parsed.error));
      const rawItems = (file.data as { items?: unknown } | null)?.items;
      if (Array.isArray(rawItems)) {
        for (const raw of rawItems) if (typeof raw?.id === 'string') unparsedItemIds.add(raw.id);
      }
      continue;
    }
    const topic = parsed.data;
    const match = /content\/topics\/(\d+)\/(\d+)-([a-z0-9-]+)\.json$/.exec(file.path);
    if (!match || Number(match[1]) !== topic.stage || Number(match[2]) !== topic.order || match[3] !== topic.id) {
      errors.push({
        file: file.path,
        id: topic.id,
        message: `файл должен называться content/topics/${topic.stage}/${String(topic.order).padStart(3, '0')}-${topic.id}.json`,
      });
    }
    fileOf.set(topic.id, file.path);
    content.topics.push(topic);
  }

  for (const file of input.speaking) {
    const parsed = speakingFileSchema.safeParse(file.data);
    if (!parsed.success) {
      errors.push(...schemaErrors(file, parsed.error));
      continue;
    }
    for (const task of parsed.data.tasks) {
      if (task.stage !== parsed.data.stage) {
        errors.push({ file: file.path, id: task.id, field: 'stage', message: `задание этапа ${task.stage} лежит в файле этапа ${parsed.data.stage}` });
      }
      fileOf.set(task.id, file.path);
      content.speaking.push(task);
    }
  }

  if (input.interview) {
    const parsed = interviewFileSchema.safeParse(input.interview.data);
    if (parsed.success) content.interview = parsed.data.steps;
    else errors.push(...schemaErrors(input.interview, parsed.error));
  }

  const ids = new Map<string, string>();
  const claim = (id: string, file: string) => {
    const previous = ids.get(id);
    if (previous) errors.push({ file, id, message: `id уже занят в ${previous}` });
    else ids.set(id, file);
  };

  const items = new Map<string, Item>();
  const formsByStage = new Map<string, string>();
  const stageIds = new Set(content.stages.map((stage) => stage.id));

  for (const topic of content.topics) {
    const file = fileOf.get(topic.id)!;
    claim(topic.id, file);
    if (content.stages.length > 0 && !stageIds.has(topic.stage)) {
      errors.push({ file, id: topic.id, field: 'stage', message: `этапа ${topic.stage} нет в content/stages.json` });
    }
    for (const item of topic.items) {
      claim(item.id, file);
      items.set(item.id, item);
      if (!item.id.startsWith(`${topic.id}.`)) {
        errors.push({ file, id: item.id, field: 'id', message: `id выражения должен начинаться с «${topic.id}.»` });
      }
      const formKey = `${topic.stage}:${normalize(item.form)}`;
      const sameForm = formsByStage.get(formKey);
      if (sameForm) errors.push({ file, id: item.id, field: 'form', message: `та же форма уже есть в этапе ${topic.stage}: ${sameForm}` });
      else formsByStage.set(formKey, item.id);

      const forms = [item.form, ...item.variants];
      const mustContain = (value: string, field: string) => {
        if (!forms.some((form) => containsForm(value, form))) {
          errors.push({ file, id: item.id, field, message: `нет формы «${item.form}» или её вариантов` });
        }
      };
      item.cues.forEach((cue, i) => mustContain(cue.answer, `cues[${i}].answer`));
      item.clozes.forEach((cloze, i) => {
        mustContain(cloze.answer, `clozes[${i}].answer`);
        const [before = '', after = ''] = cloze.text.split('___');
        const answer = normalize(cloze.answer);
        if (!answer.startsWith(normalize(before)) || !answer.endsWith(normalize(after))) {
          errors.push({ file, id: item.id, field: `clozes[${i}].answer`, message: 'ответ не совпадает с текстом вокруг пропуска' });
        }
      });
      item.situations.forEach((situation, i) => mustContain(situation.model, `situations[${i}].model`));
      item.transforms.forEach((transform, i) => mustContain(transform.model, `transforms[${i}].model`));
      if (item.mistake) mustContain(item.mistake.right, 'mistake.right');
    }
  }

  for (const task of content.speaking) {
    const file = fileOf.get(task.id)!;
    claim(task.id, file);
    task.keyPhrases.forEach((phrase, i) => {
      if (!items.has(phrase) && !unparsedItemIds.has(phrase)) errors.push({ file, id: task.id, field: `keyPhrases[${i}]`, message: `выражения ${phrase} нет в контенте` });
    });
  }

  for (const stage of content.stages) {
    const control = content.speaking.find((task) => task.id === stage.gate.controlTaskId);
    if (!control) {
      errors.push({ file: input.stages!.path, id: `stage ${stage.id}`, field: 'gate.controlTaskId', message: `задания ${stage.gate.controlTaskId} нет` });
    } else if (control.format !== 'stage_control' || control.stage !== stage.id) {
      errors.push({
        file: input.stages!.path,
        id: `stage ${stage.id}`,
        field: 'gate.controlTaskId',
        message: 'контрольное задание должно быть формата stage_control и того же этапа',
      });
    }
  }

  const inTrack = new Set<string>();
  content.interview.forEach((step, i) => {
    const file = input.interview!.path;
    const once = (id: string, field: string) => {
      if (inTrack.has(id)) errors.push({ file, id, field, message: 'повторяется в дорожке' });
      inTrack.add(id);
    };
    once(step.topic, `steps[${i}].topic`);
    if (!fileOf.has(step.topic)) errors.push({ file, id: step.topic, field: `steps[${i}].topic`, message: `темы ${step.topic} нет в контенте` });
    step.speaking.forEach((id, j) => {
      const field = `steps[${i}].speaking[${j}]`;
      once(id, field);
      const task = content.speaking.find((t) => t.id === id);
      if (!task) errors.push({ file, id, field, message: `задания ${id} нет` });
      else if (task.format === 'stage_control') errors.push({ file, id, field, message: 'контрольное задание этапа в дорожку не входит' });
    });
  });

  const report: ContentReport = {
    topics: content.topics.length,
    items: items.size,
    itemsByStage: {},
    itemsByGroup: {},
    itemsByKind: {},
    speakingByFormat: {},
    interviewTopics: content.interview.length,
  };
  for (const topic of content.topics) {
    for (const item of topic.items) {
      bump(report.itemsByStage, String(topic.stage));
      bump(report.itemsByGroup, item.group);
      bump(report.itemsByKind, item.kind);
    }
  }
  for (const task of content.speaking) bump(report.speakingByFormat, task.format);

  return { errors, content, report };
}
