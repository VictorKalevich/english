import { flushReports } from './reports.ts';
import { flush, restartFlush } from './sync.ts';

/**
 * Отправка очереди без Background Sync (в Safari его нет, research.md R5): при старте, при появлении сети, при возврате
 * на экран и когда экран скрывают или закрывают. `onReturn` — обновить прогресс с других устройств, когда вернулись на экран или появилась сеть.
 */
export function startBackgroundSync(onReturn: () => void): void {
  const send = () => {
    void restartFlush();
    void flushReports();
  };
  send();
  const back = () => {
    send();
    onReturn();
  };
  window.addEventListener('online', back);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') back();
    else void flush();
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
