import { useEffect, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { ensureData, manifest, stale } from '../store/data.ts';
import { me } from '../store/session.ts';
import { SyncBadge } from '../ui/SyncBadge.tsx';
import { SignOutButton } from '../ui/SignOut.tsx';
import { StageCard, TodayCard, WeekCard } from '../ui/HomeBlocks.tsx';
import { NextSessionCard } from '../ui/NextSessionCard.tsx';
import { RunwayCard } from '../ui/RunwayCard.tsx';

export function Home() {
  const { route } = useLocation();
  const [error, setError] = useState<string | null>(null);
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
        {stale.value && manifest.value && (
          <p class="ds-text-sm ds-text-muted" role="status">
            Нет связи с сервером. Показан прогресс, сохранённый на этом устройстве.
          </p>
        )}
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
        <SignOutButton class="ds-link-btn" />
      </div>
    </main>
  );
}
