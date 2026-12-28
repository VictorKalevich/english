import { useLocation } from 'preact-iso';
import { hardItems } from '../../shared/plan/session.ts';
import { itemTitle, session } from '../session/engine.ts';
import { NextSessionCard } from '../ui/NextSessionCard.tsx';
import { plural } from '../ui/labels.ts';

/** Итог занятия: что было трудным и когда следующее занятие (FR-030). */
export function Summary() {
  const { route } = useLocation();
  const s = session.value;
  const answered = s ? s.answered.filter((a) => a.rating !== null).length : 0;
  const hard = s ? hardItems(s) : [];
  return (
    <main class="ds-page ds-stack ds-stack--lg">
      <div class="ds-stack">
        <p class="ds-eyebrow">Занятие закончено</p>
        <h1 class="ds-title">
          {answered} {plural(answered, 'ответ', 'ответа', 'ответов')} вслух
        </h1>
      </div>
      {hard.length > 0 && (
        <section class="ds-stack">
          <h2 class="ds-subtitle">Было трудно</h2>
          <ul class="ds-card ds-card--flush ds-list">
            {hard.map((id) => (
              <li class="ds-list__item" lang="en">
                {itemTitle(id)}
              </li>
            ))}
          </ul>
          <p class="ds-text-sm ds-text-muted">Это вернётся раньше остального.</p>
        </section>
      )}
      <NextSessionCard />
      <button class="ds-btn ds-btn--block" type="button" onClick={() => route('/')}>
        На главный
      </button>
      <button class="ds-btn ds-btn--secondary ds-btn--block" type="button" onClick={() => route('/claude')}>
        Разобрать рассказ с Claude
      </button>
    </main>
  );
}
