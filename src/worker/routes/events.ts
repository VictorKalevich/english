import { Hono } from 'hono';
import { OWNER_HEADER } from '../../shared/api.ts';
import { answerEventSchema, compareEvents, DAY_SUBJECT, eventBatchSchema, timeProblem, type AnswerEvent } from '../../shared/events.ts';
import { applyEvent, type MemoryEvent, type MemoryState } from '../../shared/srs/apply-event.ts';
import { replay } from '../../shared/srs/replay.ts';
import { getSchedulers } from '../../shared/srs/scheduler.ts';
import { retentionOf, subjectInfo } from '../content.ts';
import { insertEvents, selectExistingIds, selectSubjectEvents, updateLearnerProgress, upsertDays, type DayDelta } from '../db/events.ts';
import { dayFromRow, learnerFromRow, stateFromRow, type EventRow, type LearnerRow, type MemoryStateRow, type StudyDayRow } from '../db/rows.ts';
import { selectDays, selectLearner, selectRecentDays, selectStates, upsertStates } from '../db/state.ts';
import { recommendVolume } from '../../shared/plan/volume.ts';
import type { AppEnv } from '../env.ts';

/** `POST /api/events` (contracts/api.md): идемпотентная пачка ответов из очереди устройства. */
export const eventRoutes = new Hono<AppEnv>();

interface Rejected {
  id: string;
  reason: string;
}

eventRoutes.post('/', async (c) => {
  const db = c.env.DB;
  const userId = c.get('user').id;
  const owner = c.req.header(OWNER_HEADER);
  if (owner !== undefined && owner !== userId) return c.json({ error: 'other_user', message: 'Это ответы другого ученика' }, 409);
  const batch = eventBatchSchema.safeParse(await c.req.json().catch(() => null));
  if (!batch.success) return c.json({ error: 'bad_request', message: 'Нужна пачка из 1–50 событий' }, 400);

  const now = new Date();
  const rejected: Rejected[] = [];
  const valid: AnswerEvent[] = [];
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const raw of batch.data.events) {
    const rawId = typeof (raw as { id?: unknown })?.id === 'string' ? (raw as { id: string }).id : '';
    const parsed = answerEventSchema.safeParse(raw);
    if (!parsed.success) {
      rejected.push({ id: rawId, reason: 'invalid' });
      continue;
    }
    const event = parsed.data;
    const problem = timeProblem(event, now);
    if (problem) rejected.push({ id: event.id, reason: problem });
    else if (event.subjectId !== DAY_SUBJECT && !subjectInfo(event.subjectId)) rejected.push({ id: event.id, reason: 'unknown_subject' });
    else if (seen.has(event.id)) duplicates.push(event.id);
    else {
      seen.add(event.id);
      valid.push(event);
    }
  }

  const asked = [...new Set(valid.map((event) => event.subjectId))];
  const dayKeys = [...new Set(valid.map((event) => event.dayKey))];
  const [existingRows, stateRows, learnerRows, recentRows] = await db.batch([
    selectExistingIds(db, [...seen]),
    selectStates(db, userId, asked),
    selectLearner(db, userId),
    selectRecentDays(db, userId, 42),
  ]);
  const existing = new Set((existingRows!.results as Array<{ id: string }>).map((row) => row.id));
  const before = new Map((stateRows!.results as MemoryStateRow[]).map((row) => [row.subject_id, stateFromRow(row)]));
  const recent = (recentRows!.results as StudyDayRow[]).map(dayFromRow);
  let learner = learnerFromRow((learnerRows!.results as LearnerRow[])[0] ?? null);
  let days = recent.filter((day) => dayKeys.includes(day.dayKey));

  const fresh = valid.filter((event) => {
    if (!existing.has(event.id)) return true;
    duplicates.push(event.id);
    return false;
  });

  const bySubject = new Map<string, AnswerEvent[]>();
  for (const event of [...fresh].sort(compareEvents)) {
    if (event.subjectId === DAY_SUBJECT) continue;
    bySubject.set(event.subjectId, [...(bySubject.get(event.subjectId) ?? []), event]);
  }
  const subjects = [...bySubject.keys()];

  const outOfOrder = subjects.filter((id) => {
    const state = before.get(id);
    return state !== undefined && bySubject.get(id)!.some((event) => Date.parse(event.answeredAt) < Date.parse(state.lastAnsweredAt));
  });
  const history = new Map<string, MemoryEvent[]>();
  if (outOfOrder.length) {
    for (const row of (await selectSubjectEvents(db, userId, outOfOrder).all<EventRow>()).results) {
      history.set(row.subject_id, [
        ...(history.get(row.subject_id) ?? []),
        { id: row.id, subjectId: row.subject_id, kind: row.kind, rating: row.rating, answeredAt: row.answered_at },
      ]);
    }
  }

  const schedulers = await getSchedulers();
  const deltas = new Map<string, DayDelta>();
  const delta = (dayKey: string): DayDelta => {
    let d = deltas.get(dayKey);
    if (!d) deltas.set(dayKey, (d = { dayKey, recommendedPortions: null, activeSeconds: 0, reviews: 0, news: 0, speaking: 0, minimal: false }));
    return d;
  };
  const changed: MemoryState[] = [];
  let minStage = 1;

  for (const id of subjects) {
    const info = subjectInfo(id)!;
    const retention = retentionOf(info);
    const events = bySubject.get(id)!;
    let state: MemoryState | null = before.get(id) ?? null;
    for (const event of events) {
      if (event.kind === 'review' || event.kind === 'known_check') {
        if (!state || state.reps === 0) delta(event.dayKey).news += 1;
        else delta(event.dayKey).reviews += 1;
      }
      if (event.kind === 'speaking') delta(event.dayKey).speaking += 1;
      if (event.kind === 'stage_control' && event.rating === 3) minStage = Math.max(minStage, Math.min(2, info.stage + 1));
      if (!history.has(id)) state = applyEvent(state, event, retention, schedulers);
    }
    if (history.has(id)) state = replay([...history.get(id)!, ...events], retention, schedulers);
    if (state && state !== before.get(id)) changed.push(state);
  }

  for (const event of fresh) {
    const d = delta(event.dayKey);
    d.activeSeconds += Math.round(event.activeMs / 1000);
    if (event.kind === 'day_minimal') d.minimal = true;
  }

  if (fresh.length) {
    const firstDay = fresh.map((event) => event.dayKey).sort()[0]!;
    const known = new Set(recent.map((d) => d.dayKey));
    const start = [learner.firstDay, firstDay].filter((d): d is string => Boolean(d)).sort()[0]!;
    for (const d of deltas.values()) {
      if (!known.has(d.dayKey)) d.recommendedPortions = recommendVolume(d.dayKey, start, recent).recommended;
    }
    const results = await db.batch([
      insertEvents(db, userId, fresh, now.toISOString()),
      ...(changed.length ? [upsertStates(db, userId, changed)] : []),
      ...upsertDays(db, userId, [...deltas.values()]),
      updateLearnerProgress(db, userId, firstDay, minStage),
      selectLearner(db, userId),
      selectDays(db, userId, dayKeys),
    ]);
    learner = learnerFromRow((results.at(-2)!.results as LearnerRow[])[0] ?? null);
    days = (results.at(-1)!.results as StudyDayRow[]).map(dayFromRow);
  }
  // Состояния уже принятых ответов тоже нужны: устройство могло засчитать их поверх свежего прогресса второй раз
  const states = new Map([...before, ...changed.map((state) => [state.subjectId, state] as const)]);

  return c.json({
    accepted: fresh.map((event) => event.id),
    duplicates,
    rejected,
    states: [...states.values()],
    learner,
    days,
  });
});
