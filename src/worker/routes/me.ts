import { Hono } from 'hono';
import { z } from 'zod';
import { getLearner } from '../db/state.ts';
import type { AppEnv } from '../env.ts';

/** `/api/me/*` (contracts/api.md): настройки, выгрузка и удаление своих данных. */
export const meRoutes = new Hono<AppEnv>();

const settingsSchema = z.strictObject({
  voiceUri: z.string().min(1).max(300).nullable(),
  autoplay: z.boolean(),
});

meRoutes.put('/settings', async (c) => {
  const parsed = settingsSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'bad_request' }, 400);
  const userId = c.get('user').id;
  await c.env.DB.prepare('UPDATE learner SET voice_uri = ?, autoplay = ?, updated_at = ? WHERE user_id = ?')
    .bind(parsed.data.voiceUri, parsed.data.autoplay ? 1 : 0, new Date().toISOString(), userId)
    .run();
  return c.json({ learner: await getLearner(c.env.DB, userId) });
});
