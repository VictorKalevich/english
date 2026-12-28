import type { Manifest, StageId } from './content/types.ts';
import { MAX_NEW_CARDS, MAX_PHRASE, PERSONAL_TOPIC } from './personal.ts';
import { dayKey } from './plan/day.ts';
import type { MemoryState } from './srs/apply-event.ts';

export const PHRASES_IN_TASK = 6;

/** Выражения последнего учебного дня, сначала самые трудные: их и стоит вставить в рассказ (FR-102). */
export function phrasesOfDay(manifest: Pick<Manifest, 'items'>, states: ReadonlyMap<string, MemoryState>, tzOffset: number, limit = PHRASES_IN_TASK): string[] {
  const spoken = new Set(manifest.items.filter((item) => item.group !== 'recognition' && item.topic !== PERSONAL_TOPIC).map((item) => item.id));
  const answered = [...states.values()]
    .filter((state) => spoken.has(state.subjectId) && state.card !== null)
    .map((state) => ({ state, day: dayKey(new Date(state.lastAnsweredAt), tzOffset) }));
  const last = answered.map(({ day }) => day).sort().at(-1);
  return answered
    .filter(({ day }) => day === last)
    .sort((a, b) => a.state.scheduledDays - b.state.scheduledDays || b.state.lapses - a.state.lapses || a.state.subjectId.localeCompare(b.state.subjectId))
    .slice(0, limit)
    .map(({ state }) => state.subjectId);
}

/** Тема разговора: говорение, пройденное сегодня. */
export function speakingOfDay(speaking: Manifest['speaking'], states: ReadonlyMap<string, MemoryState>, today: string, tzOffset: number): string | null {
  const done = speaking
    .filter((task) => task.format !== 'stage_control')
    .map((task) => ({ id: task.id, at: states.get(task.id)?.lastAnsweredAt }))
    .filter((task): task is { id: string; at: string } => task.at !== undefined && dayKey(new Date(task.at), tzOffset) === today)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return done[0]?.id ?? null;
}

const LEVEL: Record<StageId, { now: string; goal: string }> = {
  1: { now: 'B1', goal: 'B2' },
  2: { now: 'between B1 and B2', goal: 'a confident B2' },
};

export interface ClaudeTask {
  stage: StageId;
  topic: string;
  question: string;
  phrases: string[];
}

/** Задание для своего Claude: программа его не отправляет, текст переносит ученик (принцип VIII). */
export function claudePrompt({ stage, topic, question, phrases }: ClaudeTask): string {
  const { now, goal } = LEVEL[stage];
  return [
    'You are my English speaking coach. I answer by voice. Speak only English and keep each of your turns under three sentences.',
    `My level is ${now}, my goal is ${goal}. I am preparing for job interviews and everyday conversations.`,
    '',
    `Topic: ${topic}`,
    question,
    ...(phrases.length ? ['', `Phrases I am learning now, notice if I use them: ${phrases.join('; ')}.`] : []),
    '',
    'Do it step by step and wait for my answer after each question:',
    '1. Ask me to speak on the topic for two minutes. Do not interrupt or correct me while I speak.',
    '2. Name my three most important mistakes and say the correct version of each.',
    `3. Give me three phrases that a ${stage === 1 ? 'B2' : 'strong B2'} speaker would use instead of mine.`,
    '4. Ask me to tell it again in one minute, and say what got better.',
    '5. Finish with a list of the phrases worth learning, up to eight lines, one phrase per line, exactly in this format:',
    'my phrase = better phrase',
    'Write whole phrases of 3 to 15 words, not single words. Leave out names of people, companies and projects.',
  ].join('\n');
}

export interface ReviewPair {
  wrong: string;
  better: string;
}

/** `=>` и `->` — раньше `=`, чтобы стрелка не разделилась посередине. */
const SEPARATOR = /\s*(?:=>|->|→|⇒|➜|=|\|)\s*/;
const BULLET = /^(?:[-*•–—]|\d{1,2}[.)])\s+/;
const QUOTES = /^["'«“”„‘’`]+|["'»“”„‘’`]+$/g;

function clean(text: string): string {
  return text.replace(/\*\*|__|`/g, '').trim().replace(QUOTES, '').replace(/\s+/g, ' ').trim();
}

function same(text: string): string {
  return text.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\p{N}' ]/gu, '').replace(/\s+/g, ' ').trim();
}

export function pairKey(pair: ReviewPair): string {
  return `${same(pair.wrong)}|${same(pair.better)}`;
}

/** Находит в ответе Claude строки «моя фраза = фраза лучше»; остальной текст пропускает (FR-104). */
export function parseReview(text: string, limit = MAX_NEW_CARDS): ReviewPair[] {
  const found = new Map<string, ReviewPair>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/\*\*|__/g, '').trim().replace(/^\||\|$/g, '').trim().replace(BULLET, '');
    const separator = SEPARATOR.exec(line);
    if (!separator) continue;
    const pair = { wrong: clean(line.slice(0, separator.index)), better: clean(line.slice(separator.index + separator[0].length)) };
    if (!/\p{L}/u.test(pair.wrong) || !/\p{L}/u.test(pair.better)) continue;
    if (pair.wrong.length > MAX_PHRASE || pair.better.length > MAX_PHRASE) continue;
    if (same(pair.wrong) === same(pair.better) || /^(my|your) phrase$/.test(same(pair.wrong))) continue;
    const key = pairKey(pair);
    if (!found.has(key)) found.set(key, pair);
    if (found.size === limit) break;
  }
  return [...found.values()];
}
