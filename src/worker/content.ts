import type { WorkerContentIndex } from '../shared/content/types.ts';
import { isPersonalId, PERSONAL_TOPIC } from '../shared/personal.ts';
import { retentionFor, type RetentionClass } from '../shared/srs/scheduler.ts';
import generated from './generated/content-index.json';

export const contentIndex = generated as WorkerContentIndex;

export type SubjectInfo = WorkerContentIndex['subjects'][string];

const PERSONAL: SubjectInfo = { stage: 1, group: 'active', kind: 'mistake', topic: PERSONAL_TOPIC };

/** Предмет ответа: выражение, говорение или личная карточка. Чья карточка, не сверяем: ответ меняет данные только своего автора. */
export function subjectInfo(id: string): SubjectInfo | undefined {
  return contentIndex.subjects[id] ?? (isPersonalId(id) ? PERSONAL : undefined);
}

export function retentionOf(info: SubjectInfo): RetentionClass | null {
  return retentionFor(info.group);
}
