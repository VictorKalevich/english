import { Hono } from 'hono';
import { contentIndex } from '../content.ts';
import { cardFromRow, selectCards, type CardRow } from '../db/cards.ts';
import { getLearner, listStates, recentDays } from '../db/state.ts';
import type { AppEnv } from '../env.ts';

/** `GET /api/state` (contracts/api.md): всё, чтобы собрать занятие и главный экран. */
export const stateRoutes = new Hono<AppEnv>();

stateRoutes.get('/', async (c) => {
  const user = c.get('user');
  const [learner, states, days, cards] = await Promise.all([
    getLearner(c.env.DB, user.id),
    listStates(c.env.DB, user.id),
    recentDays(c.env.DB, user.id),
    selectCards(c.env.DB, user.id).all<CardRow>(),
  ]);
  return c.json({
    user: { ...user, isAdmin: c.get('isAdmin') },
    learner,
    states,
    days,
    cards: cards.results.map(cardFromRow),
    contentVersion: contentIndex.version,
    serverTime: new Date().toISOString(),
  });
});
