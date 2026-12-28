import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadContent } from '../../scripts/content-lib.ts';
import { containsForm, formatError, normalize, validateContent, type ContentInput } from '../../src/shared/content/validate.ts';

const fixtures = join(import.meta.dirname, '..', 'fixtures');

function fixture(): ContentInput {
  return structuredClone(loadContent(fixtures, 'content'));
}

type AnyRecord = Record<string, any>;

function mutate(edit: (input: { stages: AnyRecord; topic: AnyRecord; speaking: AnyRecord }) => void): string[] {
  const input = fixture();
  edit({ stages: input.stages!.data as AnyRecord, topic: input.topics[0]!.data as AnyRecord, speaking: input.speaking[0]!.data as AnyRecord });
  return validateContent(input).errors.map(formatError);
}

describe('проверка контента', () => {
  it('корректный набор проходит и даёт отчёт', () => {
    const { errors, report } = validateContent(fixture());
    expect(errors).toEqual([]);
    expect(report).toMatchObject({ topics: 1, items: 5, itemsByStage: { '1': 5 }, speakingByFormat: { monologue_321: 1, stage_control: 1 } });
  });

  it('пропущенный русский перевод подсказки называет элемент и поле', () => {
    const errors = mutate(({ topic }) => delete topic.items[0].cues[1].ru);
    expect(errors).toEqual([expect.stringContaining('greetings.hi-there › cues[1].ru')]);
  });

  it('дубль id', () => {
    const errors = mutate(({ topic }) => (topic.items[1].id = 'greetings.hi-there'));
    expect(errors.some((e) => e.includes('greetings.hi-there') && e.includes('id уже занят'))).toBe(true);
  });

  it('пропуск без ___', () => {
    const errors = mutate(({ topic }) => (topic.items[0].clozes[0].text = 'Oh, hi there for sure.'));
    expect(errors).toEqual([expect.stringContaining('clozes[0].text: в тексте должен быть ровно один пропуск ___')]);
  });

  it('ответ без формы выражения', () => {
    const errors = mutate(({ topic }) => (topic.items[2].cues[0].answer = 'Hello!'));
    expect(errors).toEqual([expect.stringContaining('greetings.nice-to-meet-you › cues[0].answer: нет формы')]);
  });

  it('mistake без errorKind', () => {
    const errors = mutate(({ topic }) => delete topic.items[4].errorKind);
    expect(errors).toEqual([expect.stringContaining('greetings.i-agree › errorKind')]);
  });

  it('битая ссылка keyPhrases', () => {
    const errors = mutate(({ speaking }) => (speaking.tasks[0].keyPhrases = ['greetings.missing']));
    expect(errors).toEqual([expect.stringContaining('s1.monologue.my-day › keyPhrases[0]: выражения greetings.missing нет в контенте')]);
  });

  it('короткий чек-лист говорения', () => {
    const errors = mutate(({ speaking }) => speaking.tasks[0].checklist.pop());
    expect(errors).toContainEqual(expect.stringContaining('s1.monologue.my-day › checklist: нужно не меньше трёх пунктов'));
  });

  it('контрольное задание этапа должно существовать', () => {
    const errors = mutate(({ stages }) => (stages.stages[0].gate.controlTaskId = 's1.control.missing'));
    expect(errors).toEqual([expect.stringContaining('gate.controlTaskId: задания s1.control.missing нет')]);
  });

  it('слишком мало примеров и подсказок', () => {
    const errors = mutate(({ topic }) => {
      topic.items[0].examples = topic.items[0].examples.slice(0, 1);
      topic.items[0].cues = topic.items[0].cues.slice(0, 1);
    });
    expect(errors).toHaveLength(2);
  });

  it('у recognition нет упражнений на говорение', () => {
    const errors = mutate(({ topic }) => (topic.items[3].group = 'recognition'));
    expect(errors.some((e) => e.includes('greetings.see-you-later › cues'))).toBe(true);
  });

  it('имя файла темы соответствует order и id', () => {
    const errors = mutate(({ topic }) => (topic.order = 20));
    expect(errors).toEqual([expect.stringContaining('файл должен называться content/topics/1/020-greetings.json')]);
  });

  it('дорожка собеседований: темы и задания существуют, не повторяются, контрольного задания нет', () => {
    const track = (steps: unknown) => {
      const { errors, report } = validateContent({ ...fixture(), interview: { path: 'content/interview.json', data: { steps } } });
      return { errors: errors.map(formatError), topics: report.interviewTopics };
    };
    const control = (fixture().stages!.data as AnyRecord).stages[0].gate.controlTaskId;
    expect(track([{ topic: 'greetings', speaking: ['s1.monologue.my-day'] }])).toEqual({ errors: [], topics: 1 });
    expect(track([{ topic: 'missing', speaking: ['s1.question.missing', control] }]).errors).toEqual([
      expect.stringContaining('steps[0].topic: темы missing нет в контенте'),
      expect.stringContaining('steps[0].speaking[0]: задания s1.question.missing нет'),
      expect.stringContaining('steps[0].speaking[1]: контрольное задание этапа в дорожку не входит'),
    ]);
    expect(track([{ topic: 'greetings', speaking: [] }, { topic: 'greetings', speaking: [] }]).errors).toEqual([expect.stringContaining('steps[1].topic: повторяется в дорожке')]);
  });

  it('невалидный JSON', () => {
    const input = fixture();
    input.topics[0] = { path: 'content/topics/1/010-greetings.json', data: null, parseError: 'Unexpected token' };
    expect(validateContent(input).errors.map(formatError)[0]).toBe('content/topics/1/010-greetings.json: не JSON: Unexpected token');
  });
});

describe('сравнение форм', () => {
  it('нормализует регистр, апострофы и пунктуацию', () => {
    expect(normalize('How’s it GOING?!')).toBe("how's it going");
  });

  it('находит форму с местом для своих слов', () => {
    expect(containsForm("I'm used to working remotely.", "I'm used to …")).toBe(true);
    expect(containsForm('Looking forward to it.', 'look forward to')).toBe(false);
    expect(containsForm('The thing is, we are late.', 'the thing is')).toBe(true);
  });
});
