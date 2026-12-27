import type { ItemWhy } from '../../shared/content/types.ts';
import type { Exercise, Rating } from '../../shared/events.ts';

export const EXERCISE_LABEL: Record<Exercise, string> = {
  shadow: 'Repeat after the speaker',
  cue: 'Подсказка-описание',
  cloze: 'Пропуск в контексте',
  situation: 'Ситуация',
  transform: 'Трансформация',
  own: 'Своё предложение',
  fix: 'Исправь ошибку',
  monologue_321: 'Монолог 3/2/1',
  timed_question: 'Вопрос с таймером',
  stage_control: 'Контрольное задание',
};

/** Упражнения с одной и той же инструкцией: она набрана как подпись, чтобы не читалась частью задания. */
export const FIXED_INSTRUCTION: ReadonlySet<Exercise> = new Set<Exercise>(['shadow', 'cloze', 'fix']);

export const WHY_LABEL: Record<ItemWhy, { text: string; className: string }> = {
  talk: { text: 'часто в разговоре', className: 'ds-tag ds-tag--freq' },
  interview: { text: 'нужно на собеседовании', className: 'ds-tag ds-tag--interview' },
  rare: { text: 'редкое — достаточно узнавать', className: 'ds-tag' },
};

export const RATINGS: Array<{ rating: Rating; label: string; hint: string; modifier: string }> = [
  { rating: 1, label: 'Не вспомнил', hint: 'или ошибся в выражении', modifier: 'again' },
  { rating: 2, label: 'Трудно', hint: 'долгая пауза или мелкая ошибка', modifier: 'hard' },
  { rating: 3, label: 'Хорошо', hint: 'короткая заминка', modifier: 'good' },
  { rating: 4, label: 'Легко', hint: 'сразу', modifier: 'easy' },
];

/** Пояснения к тем же оценкам у повтора за диктором: вспоминать там нечего, отмечается знакомство с выражением. */
export const SHADOW_HINTS: Record<Rating, string> = {
  1: 'вижу впервые',
  2: 'узнаю, но сам не скажу',
  3: 'знаю, но говорю редко',
  4: 'уже использую в речи',
};

export function plural(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

export function dayLabel(key: string): string {
  const [, m, d] = key.split('-').map(Number);
  return `${d} ${MONTHS[(m ?? 1) - 1]}`;
}
