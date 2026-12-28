import { useState } from 'preact/hooks';
import { signOut } from '../api/auth.ts';
import { pendingCount } from '../offline/outbox.ts';
import { flushWithin } from '../offline/sync.ts';
import { forgetAccount } from '../store/data.ts';
import { Sheet } from './Sheet.tsx';
import { showToast } from './Toast.tsx';

/** «Выйти»: предупреждает о неотправленных ответах и удаляет с устройства личные данные. */
export function SignOutButton({ class: className }: { class: string }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const exit = async () => {
    setConfirming(false);
    try {
      await signOut();
    } catch {
      showToast('Не удалось выйти — проверь связь');
      return;
    }
    await forgetAccount();
  };
  const leave = async () => {
    if (pendingCount.value > 0) {
      setBusy(true);
      await flushWithin();
      setBusy(false);
    }
    if (pendingCount.value > 0) setConfirming(true);
    else await exit();
  };
  return (
    <>
      <button class={className} type="button" disabled={busy} onClick={() => void leave()}>
        Выйти
      </button>
      {confirming && (
        <Sheet title="Выйти из аккаунта?" onClose={() => setConfirming(false)}>
          <p class="ds-text-muted">
            Есть неотправленные ответы: {pendingCount.value}. Они уйдут на сервер, когда появится сеть, — а если выйти сейчас, пропадут.
          </p>
          <button class="ds-btn ds-btn--block" type="button" onClick={() => setConfirming(false)}>
            Остаться
          </button>
          <button class="ds-btn ds-btn--danger ds-btn--block" type="button" onClick={() => void exit()}>
            Всё равно выйти
          </button>
        </Sheet>
      )}
    </>
  );
}
