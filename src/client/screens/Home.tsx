import { useEffect, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { signOut } from '../api/auth.ts';
import { ensureData, manifest } from '../store/data.ts';
import { me } from '../store/session.ts';
import { pendingCount } from '../offline/outbox.ts';
import { SyncBadge } from '../ui/SyncBadge.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { StageCard, TodayCard, WeekCard } from '../ui/HomeBlocks.tsx';
import { NextSessionCard } from '../ui/NextSessionCard.tsx';
import { RunwayCard } from '../ui/RunwayCard.tsx';

export function Home() {
  const { route } = useLocation();
  const [error, setError] = useState<string | null>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const exit = async () => {
    await signOut();
    me.value = null;
  };
  useEffect(() => {
    ensureData().catch(() => setError('Не удалось загрузить данные. Проверьте связь и обновите страницу.'));
  }, []);

  const name = me.value?.user.name?.split(' ')[0];
  return (
    <main class="ds-page ds-page--wide ds-stack ds-stack--lg">
      <div class="ds-stack">
        <p class="ds-eyebrow">English Coach</p>
        <h1 class="ds-title">{name ? `Привет, ${name}!` : 'Привет!'}</h1>
        <SyncBadge />
      </div>
      {error && (
        <div class="ds-card ds-card--accent" role="alert">
          {error}
        </div>
      )}
      {manifest.value ? (
        <div class="ds-columns">
          <NextSessionCard />
          <RunwayCard />
          <TodayCard />
          <WeekCard />
          <StageCard />
        </div>
      ) : (
        !error && (
          <div class="ds-card ds-stack" aria-busy="true">
            <div class="ds-skeleton" />
            <div class="ds-skeleton" />
          </div>
        )
      )}
      <div class="ds-columns">
        <button class="ds-btn ds-btn--block" type="button" onClick={() => route('/session')} disabled={!manifest.value}>
          Начать занятие
        </button>
        <button class="ds-btn ds-btn--secondary ds-btn--block" type="button" onClick={() => route('/session?minimal=1')} disabled={!manifest.value}>
          Минимальный день · 10 минут
        </button>
      </div>
      <div class="ds-row ds-row--between">
        <span class="ds-row">
          <button class="ds-link-btn" type="button" onClick={() => route('/settings')}>
            Настройки
          </button>
          <button class="ds-link-btn" type="button" onClick={() => route('/me')}>
            Мои данные
          </button>
          {me.value?.isAdmin && (
            <button class="ds-link-btn" type="button" onClick={() => route('/admin')}>
              Администратор
            </button>
          )}
        </span>
        <button
          class="ds-link-btn"
          type="button"
          onClick={() => (pendingCount.value > 0 ? setConfirmExit(true) : void exit())}
        >
          Выйти
        </button>
      </div>
      {confirmExit && (
        <Sheet title="Выйти из аккаунта?" onClose={() => setConfirmExit(false)}>
          <p class="ds-text-muted">
            Есть неотправленные ответы: {pendingCount.value}. Они уйдут на сервер, когда появится сеть, — а если выйти сейчас, пропадут.
          </p>
          <button class="ds-btn ds-btn--block" type="button" onClick={() => setConfirmExit(false)}>
            Остаться
          </button>
          <button class="ds-btn ds-btn--danger ds-btn--block" type="button" onClick={() => void exit()}>
            Всё равно выйти
          </button>
        </Sheet>
      )}
    </main>
  );
}
