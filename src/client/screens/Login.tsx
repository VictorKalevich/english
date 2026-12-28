import { useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { signInWithGoogle } from '../api/auth.ts';

const ERRORS: Record<string, string> = {
  registration_closed: 'Регистрация сейчас закрыта. Если у тебя уже есть занятия здесь, войди тем же аккаунтом Google.',
};

const UNKNOWN = 'Не получилось войти. Попробуй ещё раз.';

export function Login() {
  const { query } = useLocation();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const error = failed ? UNKNOWN : query.error ? (ERRORS[query.error] ?? UNKNOWN) : null;

  const onSignIn = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await signInWithGoogle();
    } catch (e) {
      console.error(e);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main class="ds-page ds-stack ds-stack--lg">
      <div class="ds-stack">
        <p class="ds-eyebrow">English Coach</p>
        <h1 class="ds-title">Говори по-английски каждый день</h1>
        <p class="ds-text-muted">
          Короткие устные занятия: подсказка, твой ответ вслух, эталон с озвучкой. Повторы приходят тогда, когда выражение
          вот-вот забудется.
        </p>
      </div>
      {error && (
        <div class="ds-card ds-card--accent" role="alert">
          {error}
        </div>
      )}
      <button class="ds-btn ds-btn--google ds-btn--block" type="button" onClick={onSignIn} disabled={busy}>
        Войти через Google
      </button>
    </main>
  );
}
