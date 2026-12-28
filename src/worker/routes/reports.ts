import { Hono } from 'hono';
import { z } from 'zod';
import { contentIndex } from '../content.ts';
import type { AppEnv } from '../env.ts';

export const REPORT_KINDS = ['unnatural', 'translation', 'unclear', 'audio', 'other'] as const;

const reportSchema = z.strictObject({
  id: z.uuid(),
  subjectId: z.string().min(1).max(200),
  kind: z.enum(REPORT_KINDS),
  comment: z.string().trim().max(500).optional(),
});

/** `POST /api/reports` (contracts/api.md, FR-012): идемпотентно по id. */
export const reportRoutes = new Hono<AppEnv>();

reportRoutes.post('/', async (c) => {
  const parsed = reportSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: 'bad_request', message: 'Комментарий — до 500 символов' }, 400);
  const { id, subjectId, kind, comment } = parsed.data;
  // Личные карточки администратору не показываются, поэтому сообщений о них нет
  if (!contentIndex.subjects[subjectId]) return c.json({ error: 'unknown_subject' }, 400);
  const result = await c.env.DB.prepare(
    `INSERT OR IGNORE INTO problem_report (id, user_id, subject_id, kind, comment, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'open', ?)`,
  )
    .bind(id, c.get('user').id, subjectId, kind, comment || null, new Date().toISOString())
    .run();
  return c.json({ ok: true }, result.meta.changes > 0 ? 201 : 200);
});
