import { clear, createStore, del, entries, set } from 'idb-keyval';
import { api, ApiError } from '../api/client.ts';

export type ReportKind = 'unnatural' | 'translation' | 'unclear' | 'audio' | 'other';

export interface ProblemReport {
  id: string;
  subjectId: string;
  kind: ReportKind;
  comment?: string;
}

const store = createStore('english-coach-reports', 'reports');

/** Сообщение о проблеме: сначала на устройство, затем на сервер — работает и без сети (FR-012). */
export async function sendReport(report: ProblemReport): Promise<void> {
  await set(report.id, report, store).catch(() => undefined);
  await flushReports();
}

export async function clearReports(): Promise<void> {
  await clear(store).catch(() => undefined);
}

export async function flushReports(): Promise<void> {
  const pending = await entries<string, ProblemReport>(store).catch(() => []);
  for (const [id, report] of pending) {
    try {
      await api('/reports', { body: report });
      await del(id, store);
    } catch (error) {
      if (error instanceof ApiError && error.status === 400) await del(id, store);
      else return;
    }
  }
}
