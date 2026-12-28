import { describe, expect, it } from 'vitest';
import { claudePrompt, parseReview, phrasesOfDay, speakingOfDay } from '../../src/shared/claude.ts';
import type { ItemIndexEntry, Manifest } from '../../src/shared/content/types.ts';
import type { MemoryState } from '../../src/shared/srs/apply-event.ts';

const TZ = -180;
const entry = (id: string, group: ItemIndexEntry['group'] = 'core', topic = 't'): ItemIndexEntry => ({ id, topic, stage: 1, group, why: 'talk', kind: 'formula' });
const state = (subjectId: string, lastAnsweredAt: string, scheduledDays = 5): MemoryState => ({
  subjectId, mode: 'review', rung: 2, due: lastAnsweredAt, card: {} as MemoryState['card'], scheduledDays, reps: 1, lapses: 0,
  lastReview: lastAnsweredAt, lastAnsweredAt, variantCursor: 1,
});
const map = (...states: MemoryState[]) => new Map(states.map((s) => [s.subjectId, s]));

describe('разбор ответа Claude (FR-104)', () => {
  it('находит список среди остального текста', () => {
    const text = [
      'Great job! You sounded much more confident.',
      '',
      'my phrase = better phrase',
      'I have 5 years experience = I have five years of experience',
      '- I am agree with this = I agree with this',
      '2) “He explain me the task” → "He explained the task to me"',
      '* **I did a mistake** -> **I made a mistake**',
      'Good luck with your interview!',
    ].join('\r\n');
    expect(parseReview(text)).toEqual([
      { wrong: 'I have 5 years experience', better: 'I have five years of experience' },
      { wrong: 'I am agree with this', better: 'I agree with this' },
      { wrong: 'He explain me the task', better: 'He explained the task to me' },
      { wrong: 'I did a mistake', better: 'I made a mistake' },
    ]);
  });

  it('понимает таблицу', () => {
    expect(parseReview('| My phrase | Better phrase |\n|---|---|\n| I work here since 2020 | I have worked here since 2020 |')).toEqual([
      { wrong: 'I work here since 2020', better: 'I have worked here since 2020' },
    ]);
  });

  it('пропускает одинаковые половины, повторы, пустое и слишком длинное', () => {
    const long = 'word '.repeat(60);
    expect(parseReview(`It depends. = it depends\n a = \n = b\n${long} = short\nI am agree = I agree\ni am agree = I agree!`)).toEqual([{ wrong: 'I am agree', better: 'I agree' }]);
  });

  it('берёт не больше 20 пар', () => {
    const text = Array.from({ length: 30 }, (_, i) => `wrong phrase ${i} = right phrase ${i}`).join('\n');
    expect(parseReview(text)).toHaveLength(20);
  });

  it('дефис внутри слова и тире в речи — не разделители', () => {
    expect(parseReview('It was a well-known bug — we fixed it')).toEqual([]);
  });
});

describe('задание для Claude (FR-102)', () => {
  it('выражения последнего учебного дня, сначала трудные; узнавание и свои фразы не входят', () => {
    const manifest = { items: [entry('a'), entry('b'), entry('c'), entry('old'), entry('rare', 'recognition'), entry('mine', 'active', 'my')] };
    const today = '2026-12-29T10:00:00.000Z';
    const states = map(state('a', today, 9), state('b', today, 0), state('c', today, 3), state('old', '2026-12-28T10:00:00.000Z', 0), state('rare', today, 0), state('mine', today, 0));
    expect(phrasesOfDay(manifest, states, TZ)).toEqual(['b', 'c', 'a']);
    expect(phrasesOfDay(manifest, states, TZ, 2)).toEqual(['b', 'c']);
    expect(phrasesOfDay(manifest, new Map(), TZ)).toEqual([]);
  });

  it('тема — говорение, пройденное сегодня последним', () => {
    const speaking = [
      { id: 's1', stage: 1, format: 'monologue_321' },
      { id: 's2', stage: 1, format: 'timed_question' },
      { id: 'ctl', stage: 1, format: 'stage_control' },
    ] as Manifest['speaking'];
    const states = map(state('s1', '2026-12-29T09:00:00.000Z'), state('s2', '2026-12-29T10:00:00.000Z'), state('ctl', '2026-12-29T11:00:00.000Z'));
    expect(speakingOfDay(speaking, states, '2026-12-29', TZ)).toBe('s2');
    expect(speakingOfDay(speaking, states, '2026-12-30', TZ)).toBeNull();
  });

  it('в тексте есть тема, выражения, уровень и формат, который понимает разбор', () => {
    const text = claudePrompt({ stage: 1, topic: 'My typical workday', question: 'Describe a typical workday.', phrases: ['to be honest', 'it depends'] });
    expect(text).toContain('Topic: My typical workday');
    expect(text).toContain('to be honest; it depends');
    expect(text).toContain('My level is B1, my goal is B2');
    expect(text).toMatch(/Leave out names of people, companies and projects/);
    expect(parseReview(text)).toEqual([]);
    expect(claudePrompt({ stage: 2, topic: 'T', question: 'Q', phrases: [] })).not.toContain('Phrases I am learning');
  });
});
