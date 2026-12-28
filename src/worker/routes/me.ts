import { Hono } from 'hono';
import { z } from 'zod';
import { getAuth } from '../auth.ts';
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

/** `GET /api/me/export` (FR-004): всё о пользователе одним JSON-файлом. */
meRoutes.get('/export', async (c) => {
  const user = c.get('user');
  const db = c.env.DB;
  const [events, days, reports, cards] = await db.batch([
    db.prepare('SELECT * FROM answer_event WHERE user_id = ? ORDER BY answered_at').bind(user.id),
    db.prepare('SELECT * FROM study_day WHERE user_id = ? ORDER BY day_key').bind(user.id),
    db.prepare('SELECT id, subject_id, kind, comment, status, created_at FROM problem_report WHERE user_id = ? ORDER BY created_at').bind(user.id),
    db.prepare('SELECT id, wrong, better, created_at FROM personal_card WHERE user_id = ? ORDER BY created_at').bind(user.id),
  ]);
  const body = {
    exportedAt: new Date().toISOString(),
    user: { email: user.email, name: user.name },
    learner: await getLearner(db, user.id),
    events: events!.results,
    days: days!.results,
    reports: reports!.results,
    cards: cards!.results,
  };
  const date = body.exportedAt.slice(0, 10);
  return c.body(JSON.stringify(body, null, 2), 200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Disposition': `attachment; filename="english-coach-export-${date}.json"`,
  });
});

/** `DELETE /api/me` (FR-004): удалить аккаунт и все данные после подтверждения. */
meRoutes.delete('/', async (c) => {
  const parsed = z.strictObject({ confirm: z.literal('DELETE') }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'bad_request', message: 'Нужно подтверждение удаления' }, 400);
  const userId = c.get('user').id;
  const db = c.env.DB;
  // Сначала выход: сбрасывает cookie сессии и её кеш, иначе кеш ещё 5 минут считал бы удалённого пользователя вошедшим.
  const signOut = await getAuth(c.env).api.signOut({ headers: c.req.raw.headers, asResponse: true });
  await db.batch(
    ['answer_event', 'memory_state', 'study_day', 'problem_report', 'personal_card', 'learner', 'session', 'account'].map((table) =>
      db.prepare(`DELETE FROM "${table}" WHERE ${table === 'session' || table === 'account' ? '"userId"' : 'user_id'} = ?`).bind(userId),
    ).concat(db.prepare('DELETE FROM "user" WHERE id = ?').bind(userId)),
  );
  const headers = new Headers();
  for (const cookie of signOut.headers.getSetCookie()) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 204, headers });
});
