import { useState } from 'preact/hooks';
import { signOut } from '../api/auth.ts';
import { pendingCount } from '../offline/outbox.ts';
import { forgetAccount } from '../store/data.ts';
import { Sheet } from './Sheet.tsx';
import { showToast } from './Toast.tsx';

/** «Выйти»: предупреждает о неотправленных ответах и удаляет с устройства личные данные. */
export function SignOutButton({ class: className }: { class: string }) {
  const [confirming, setConfirming] = useState(false);
  const exit = async () => {
    setConfirming(false);
    try {
      await signOut();
    } catch {
      showToast('Не удалось выйти — проверьте связь');
      return;
    }
    await forgetAccount();
  };
  return (
    <>
      <button class={className} type="button" onClick={() => (pendingCount.value > 0 ? setConfirming(true) : void exit())}>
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
