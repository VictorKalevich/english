import { flushReports } from './reports.ts';
import { restartFlush } from './sync.ts';

/**
 * Отправка очереди без Background Sync (в Safari его нет, research.md R5): при старте, при появлении сети и при
 * возврате на экран. `onReturn` — обновить прогресс с других устройств.
 */
export function startBackgroundSync(onReturn: () => void): void {
  const send = () => {
    void restartFlush();
    void flushReports();
  };
  send();
  window.addEventListener('online', send);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    send();
    onReturn();
  });
  void requestPersistence();
}

/** Просим браузер не очищать хранилище: на iPhone это помогает приложению с экрана «Домой». */
async function requestPersistence(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // хранилище без persist() тоже работает, просто может быть очищено системой
  }
}
