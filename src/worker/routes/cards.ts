import { Hono } from 'hono';
import { z } from 'zod';
import { isPersonalId, MAX_CARDS, MAX_NEW_CARDS, MAX_PHRASE } from '../../shared/personal.ts';
import { cardFromRow, insertCards, selectCards, type CardRow } from '../db/cards.ts';
import type { AppEnv } from '../env.ts';

/** `/api/cards` (specs/014-claude-review/plan.md): личные карточки из разбора с Claude. */
export const cardRoutes = new Hono<AppEnv>();

const phrase = z.string().trim().min(1).max(MAX_PHRASE);
const bodySchema = z.strictObject({
  cards: z
    .array(z.strictObject({ id: z.string().refine(isPersonalId), wrong: phrase, better: phrase }))
    .min(1)
    .max(MAX_NEW_CARDS),
});

cardRoutes.post('/', async (c) => {
  const parsed = bodySchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'bad_request', message: `Нужно от 1 до ${MAX_NEW_CARDS} фраз, каждая до ${MAX_PHRASE} знаков` }, 400);
  const db = c.env.DB;
  const userId = c.get('user').id;
  const row = await db.prepare('SELECT COUNT(*) AS n FROM personal_card WHERE user_id = ?').bind(userId).first<{ n: number }>();
  if ((row?.n ?? 0) + parsed.data.cards.length > MAX_CARDS) {
    return c.json({ error: 'too_many', message: `Своих фраз может быть не больше ${MAX_CARDS}. Удали выученные` }, 409);
  }
  const [, cards] = await db.batch<CardRow>([insertCards(db, userId, parsed.data.cards, new Date().toISOString()), selectCards(db, userId)]);
  return c.json({ cards: cards!.results.map(cardFromRow) });
});

cardRoutes.delete('/:id', async (c) => {
  const db = c.env.DB;
  const userId = c.get('user').id;
  const id = c.req.param('id');
  if (!isPersonalId(id)) return c.json({ error: 'not_found' }, 404);
  const results = await db.batch<CardRow>([
    db.prepare('DELETE FROM personal_card WHERE user_id = ? AND id = ?').bind(userId, id),
    db.prepare('DELETE FROM memory_state WHERE user_id = ? AND subject_id = ?').bind(userId, id),
    selectCards(db, userId),
  ]);
  return c.json({ cards: results[2]!.results.map(cardFromRow) });
});
