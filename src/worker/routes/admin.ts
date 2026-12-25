import { Hono } from 'hono';
import { z } from 'zod';
import { addDays } from '../../shared/plan/day.ts';
import { runwayDays } from '../../shared/plan/runway.ts';
import { contentIndex } from '../content.ts';
import type { AppEnv } from '../env.ts';

/** `/api/admin/*` (contracts/api.md): сообщения о проблемах, регистрация, запас контента. Чужие ответы не видны. */
export const adminRoutes = new Hono<AppEnv>();

adminRoutes.get('/reports', async (c) => {
  const status = c.req.query('status');
  const where = status === 'open' || status === 'done' ? 'WHERE status = ?' : '';
  const statement = c.env.DB.prepare(
    `SELECT id, subject_id AS subjectId, kind, comment, status, created_at AS createdAt FROM problem_report ${where} ORDER BY created_at DESC LIMIT 200`,
  );
  const { results } = await (where ? statement.bind(status) : statement).all();
  return c.json(results);
});

adminRoutes.patch('/reports/:id', async (c) => {
  const parsed = z.strictObject({ status: z.enum(['open', 'done']) }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'bad_request' }, 400);
  const result = await c.env.DB.prepare('UPDATE problem_report SET status = ? WHERE id = ?').bind(parsed.data.status, c.req.param('id')).run();
  if (result.meta.changes === 0) return c.json({ error: 'not_found' }, 404);
  return c.json({ ok: true });
});

adminRoutes.get('/settings', async (c) => {
  const row = await c.env.DB.prepare("SELECT value FROM app_setting WHERE key = 'registration_open'").first<{ value: string }>();
  return c.json({ registrationOpen: row?.value !== '0' });
});

adminRoutes.put('/settings', async (c) => {
  const parsed = z.strictObject({ registrationOpen: z.boolean() }).safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'bad_request' }, 400);
  await c.env.DB.prepare("INSERT INTO app_setting (key, value) VALUES ('registration_open', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value")
    .bind(parsed.data.registrationOpen ? '1' : '0')
    .run();
  return c.json({ registrationOpen: parsed.data.registrationOpen });
});

/** Наименьший запас новых выражений среди учеников с темпом (FR-043). */
adminRoutes.get('/runway', async (c) => {
  const items = Object.entries(contentIndex.subjects).filter(([, info]) => info.group !== 'speaking' && info.group !== 'recognition');
  const today = new Date().toISOString().slice(0, 10);
  const from = addDays(today, -14);
  const { results } = await c.env.DB.prepare(
    `SELECT l.user_id AS userId,
            (SELECT COUNT(*) FROM memory_state m WHERE m.user_id = l.user_id AND m.subject_id IN (SELECT value FROM json_each(?1))) AS introduced,
            (SELECT COALESCE(SUM(news), 0) FROM study_day d WHERE d.user_id = l.user_id AND d.day_key >= ?2 AND d.day_key < ?3) AS recentNews
     FROM learner l`,
  )
    .bind(JSON.stringify(items.map(([id]) => id)), from, today)
    .all<{ userId: string; introduced: number; recentNews: number }>();
  const runways = results
    .map((row) => runwayDays(items.length - row.introduced, row.recentNews / 14))
    .filter((days): days is number => days !== null);
  return c.json({ minRunwayDays: runways.length ? Math.min(...runways) : null, learners: results.length });
});
