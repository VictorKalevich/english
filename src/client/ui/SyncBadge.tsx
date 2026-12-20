import { pendingCount } from '../offline/outbox.ts';

/** «Не отправлено: N» — пока ответы ждут сети (FR-037). */
export function SyncBadge() {
  const n = pendingCount.value;
  if (n === 0) return null;
  return (
    <span class="ds-sync" role="status">
      Не отправлено: {n}
    </span>
  );
}
