import { flush } from './sync.ts';

/**
 * Отправка очереди без Background Sync (в Safari его нет, research.md R5): при старте, при появлении сети и при
 * возврате на экран. `onReturn` — обновить прогресс с других устройств.
 */
export function startBackgroundSync(onReturn: () => void): void {
  void flush();
  window.addEventListener('online', () => void flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    void flush();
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
