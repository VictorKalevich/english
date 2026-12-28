import { Hono } from 'hono';
import { contentIndex } from '../content.ts';
import { cardFromRow, selectCards, type CardRow } from '../db/cards.ts';
import { dayFromRow, learnerFromRow, stateFromRow, type LearnerRow, type MemoryStateRow, type StudyDayRow } from '../db/rows.ts';
import { selectAllStates, selectLearner, selectRecentDays } from '../db/state.ts';
import type { AppEnv } from '../env.ts';

/** `GET /api/state` (contracts/api.md): всё, чтобы собрать занятие и главный экран. */
export const stateRoutes = new Hono<AppEnv>();

stateRoutes.get('/', async (c) => {
  const user = c.get('user');
  const db = c.env.DB;
  const [learner, states, days, cards] = await db.batch([
    selectLearner(db, user.id),
    selectAllStates(db, user.id),
    selectRecentDays(db, user.id),
    selectCards(db, user.id),
  ]);
  return c.json({
    user: { ...user, isAdmin: c.get('isAdmin') },
    learner: learnerFromRow((learner!.results as LearnerRow[])[0] ?? null),
    states: (states!.results as MemoryStateRow[]).map(stateFromRow),
    days: (days!.results as StudyDayRow[]).map(dayFromRow),
    cards: (cards!.results as CardRow[]).map(cardFromRow),
    contentVersion: contentIndex.version,
    serverTime: new Date().toISOString(),
  });
});
