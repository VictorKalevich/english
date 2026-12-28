import { useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { api } from '../api/client.ts';
import { flushWithin } from '../offline/sync.ts';
import { forgetAccount } from '../store/data.ts';
import { me } from '../store/session.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { SignOutButton } from '../ui/SignOut.tsx';
import { showToast } from '../ui/Toast.tsx';

/** Мои данные: выгрузка файлом и удаление аккаунта (история 8, FR-004). */
export function MeScreen() {
  const { route } = useLocation();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      await flushWithin();
      const res = await fetch('/api/me/export', { credentials: 'same-origin' });
      if (!res.ok) throw new Error(String(res.status));
      const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ?? 'english-coach-export.json';
      const url = URL.createObjectURL(await res.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      showToast('Не удалось выгрузить данные — проверь связь');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api('/me', { method: 'DELETE', body: { confirm: 'DELETE' } });
      await forgetAccount();
      route('/login', true);
    } catch {
      setBusy(false);
      showToast('Не удалось удалить аккаунт — проверь связь');
    }
  };

  return (
    <main class="ds-page ds-stack ds-stack--lg">
      <h1 class="ds-title">Мои данные</h1>
      <section class="ds-card ds-stack">
        <span class="ds-eyebrow">Аккаунт</span>
        <p>{me.value?.user.email}</p>
        <SignOutButton class="ds-btn ds-btn--secondary ds-btn--block" />
      </section>
      <section class="ds-card ds-stack">
        <span class="ds-eyebrow">Выгрузка</span>
        <p class="ds-text-muted">Файл JSON со всеми ответами, итогами дней, своими фразами, настройками и сообщениями о проблемах.</p>
        <button class="ds-btn ds-btn--block" type="button" disabled={busy} onClick={() => void download()}>
          Выгрузить мои данные
        </button>
      </section>
      <section class="ds-card ds-stack">
        <span class="ds-eyebrow">Удаление</span>
        <p class="ds-text-muted">Аккаунт и весь прогресс удалятся без возможности восстановления.</p>
        <button class="ds-btn ds-btn--danger ds-btn--block" type="button" disabled={busy} onClick={() => setConfirming(true)}>
          Удалить аккаунт
        </button>
      </section>
      {confirming && (
        <Sheet title="Удалить аккаунт навсегда?" onClose={() => setConfirming(false)}>
          <p class="ds-text-muted">Все ответы, повторы и настройки будут удалены. При следующем входе прогресс начнётся с нуля.</p>
          <button class="ds-btn ds-btn--block" type="button" onClick={() => setConfirming(false)}>
            Отмена
          </button>
          <button class="ds-btn ds-btn--danger ds-btn--block" type="button" disabled={busy} onClick={() => void remove()}>
            Удалить навсегда
          </button>
        </Sheet>
      )}
      <button class="ds-link-btn" type="button" onClick={() => route('/')}>
        На главный
      </button>
    </main>
  );
}
