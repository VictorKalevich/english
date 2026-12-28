import { pendingCount, sendFailed } from '../offline/outbox.ts';

/** «Не отправлено: N» — только когда отправить ответы не получилось (FR-037). */
export function SyncBadge() {
  const n = pendingCount.value;
  if (n === 0 || !sendFailed.value) return null;
  return (
    <span class="ds-sync" role="status">
      Не отправлено: {n}
    </span>
  );
}
