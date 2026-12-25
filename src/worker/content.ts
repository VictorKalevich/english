import type { WorkerContentIndex } from '../shared/content/types.ts';
import { retentionFor, type RetentionClass } from '../shared/srs/scheduler.ts';
import generated from './generated/content-index.json';

export const contentIndex = generated as WorkerContentIndex;

export type SubjectInfo = WorkerContentIndex['subjects'][string];

export function subjectInfo(id: string): SubjectInfo | undefined {
  return contentIndex.subjects[id];
}

export function retentionOf(info: SubjectInfo): RetentionClass | null {
  return retentionFor(info.group);
}
