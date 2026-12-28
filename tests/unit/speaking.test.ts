import { describe, expect, it } from 'vitest';
import { checklistRating } from '../../src/shared/plan/speaking.ts';

describe('оценка говорения по чек-листу', () => {
  it('четыре пункта: число отметок и есть оценка, без отметок — 1', () => {
    expect([0, 1, 2, 3, 4].map((checked) => checklistRating(checked, 4))).toEqual([1, 1, 2, 3, 4]);
  });

  it('три пункта: всё выполнено — 4, ничего — 1', () => {
    expect([0, 1, 2, 3].map((checked) => checklistRating(checked, 3))).toEqual([1, 2, 3, 4]);
  });
});
