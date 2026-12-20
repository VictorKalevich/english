import { useEffect, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { signOut } from '../api/auth.ts';
import { ensureData, manifest } from '../store/data.ts';
import { me } from '../store/session.ts';
import { StageCard, TodayCard, WeekCard } from '../ui/HomeBlocks.tsx';
import { NextSessionCard } from '../ui/NextSessionCard.tsx';

export function Home() {
  const { route } = useLocation();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    ensureData().catch(() => setError('Не удалось загрузить данные. Проверьте связь и обновите страницу.'));
  }, []);

  const name = me.value?.user.name?.split(' ')[0];
  return (
    <main class="ds-page ds-stack ds-stack--lg">
      <div class="ds-stack">
        <p class="ds-eyebrow">English Coach</p>
        <h1 class="ds-title">{name ? `Привет, ${name}!` : 'Привет!'}</h1>
      </div>
      {error && (
        <div class="ds-card ds-card--accent" role="alert">
          {error}
        </div>
      )}
      {manifest.value ? (
        <>
          <NextSessionCard />
          <TodayCard />
          <WeekCard />
          <StageCard />
        </>
      ) : (
        !error && (
          <div class="ds-card ds-stack" aria-busy="true">
            <div class="ds-skeleton" />
            <div class="ds-skeleton" />
          </div>
        )
      )}
      <button class="ds-btn ds-btn--block" type="button" onClick={() => route('/session')} disabled={!manifest.value}>
        Начать занятие
      </button>
      <button class="ds-btn ds-btn--secondary ds-btn--block" type="button" onClick={() => route('/session?minimal=1')} disabled={!manifest.value}>
        Минимальный день · 10 минут
      </button>
      <button
        class="ds-link-btn"
        type="button"
        onClick={async () => {
          await signOut();
          me.value = null;
        }}
      >
        Выйти
      </button>
    </main>
  );
}
