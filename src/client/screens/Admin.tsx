import { useEffect, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { api } from '../api/client.ts';
import { me } from '../store/session.ts';
import { dayLabel } from '../ui/labels.ts';
import { showToast } from '../ui/Toast.tsx';

interface Report {
  id: string;
  subjectId: string;
  kind: string;
  comment: string | null;
  status: 'open' | 'done';
  createdAt: string;
}

const KIND_LABEL: Record<string, string> = {
  unnatural: 'Неестественный английский',
  translation: 'Ошибка в переводе',
  unclear: 'Непонятное задание',
  audio: 'Ошибка озвучки',
  other: 'Другое',
};

/** Администратор: сообщения о проблемах без данных автора, регистрация, запас контента (FR-003, FR-043). */
export function Admin() {
  const { route } = useLocation();
  const [status, setStatus] = useState<'open' | 'done'>('open');
  const [reports, setReports] = useState<Report[] | null>(null);
  const [registrationOpen, setRegistrationOpen] = useState<boolean | null>(null);
  const [runway, setRunway] = useState<{ minRunwayDays: number | null; learners: number } | null>(null);

  const load = async () => setReports(await api<Report[]>(`/admin/reports?status=${status}`));
  useEffect(() => {
    if (!me.value?.isAdmin) return;
    void load();
  }, [status]);
  useEffect(() => {
    if (!me.value?.isAdmin) return;
    void api<{ registrationOpen: boolean }>('/admin/settings').then((r) => setRegistrationOpen(r.registrationOpen));
    void api<{ minRunwayDays: number | null; learners: number }>('/admin/runway').then(setRunway);
  }, []);

  if (!me.value?.isAdmin) {
    return (
      <main class="ds-page ds-stack">
        <p class="ds-text-muted">Этот раздел только для администратора.</p>
        <button class="ds-link-btn" type="button" onClick={() => route('/')}>
          На главный
        </button>
      </main>
    );
  }

  const toggleRegistration = async () => {
    const next = !registrationOpen;
    const r = await api<{ registrationOpen: boolean }>('/admin/settings', { method: 'PUT', body: { registrationOpen: next } });
    setRegistrationOpen(r.registrationOpen);
    showToast(r.registrationOpen ? 'Регистрация открыта' : 'Регистрация закрыта');
  };

  const setReportStatus = async (id: string, next: 'open' | 'done') => {
    await api(`/admin/reports/${id}`, { method: 'PATCH', body: { status: next } });
    await load();
  };

  return (
    <main class="ds-page ds-stack ds-stack--lg">
      <h1 class="ds-title">Администратор</h1>
      <section class="ds-card ds-stack">
        <span class="ds-eyebrow">Регистрация</span>
        <div class="ds-row ds-row--between">
          <span>{registrationOpen === null ? '…' : registrationOpen ? 'Открыта: новые пользователи могут войти' : 'Закрыта: входят только уже зарегистрированные'}</span>
          <button class="ds-toggle" type="button" aria-pressed={Boolean(registrationOpen)} disabled={registrationOpen === null} onClick={() => void toggleRegistration()}>
            {registrationOpen ? 'Открыта' : 'Закрыта'}
          </button>
        </div>
      </section>
      <section class="ds-card ds-stack">
        <span class="ds-eyebrow">Запас контента</span>
        <p>
          {runway === null
            ? '…'
            : runway.minRunwayDays === null
              ? `Учеников: ${runway.learners}. Темпа ещё нет — запас не посчитать.`
              : `Учеников: ${runway.learners}. Наименьший запас новых выражений — примерно на ${runway.minRunwayDays} дн.`}
        </p>
        <p class="ds-text-sm ds-text-muted">Когда запас меньше двух недель, запустите Claude и попросите следующую партию контента.</p>
      </section>
      <section class="ds-stack">
        <div class="ds-row ds-row--between">
          <h2 class="ds-subtitle">Сообщения о проблемах</h2>
          <div class="ds-row">
            <button class="ds-toggle" type="button" aria-pressed={status === 'open'} onClick={() => setStatus('open')}>
              Открытые
            </button>
            <button class="ds-toggle" type="button" aria-pressed={status === 'done'} onClick={() => setStatus('done')}>
              Готово
            </button>
          </div>
        </div>
        {reports === null ? (
          <div class="ds-skeleton" />
        ) : reports.length === 0 ? (
          <div class="ds-card ds-empty">
            <p class="ds-empty__title">{status === 'open' ? 'Открытых сообщений нет' : 'Пока пусто'}</p>
          </div>
        ) : (
          <ul class="ds-card ds-card--flush ds-list">
            {reports.map((r) => (
              <li class="ds-list__item">
                <div class="ds-grow ds-stack ds-stack--sm">
                  <span class="ds-text-strong" lang="en">
                    {r.subjectId}
                  </span>
                  <span class="ds-text-sm">{KIND_LABEL[r.kind] ?? r.kind}</span>
                  {r.comment && <span class="ds-text-sm ds-text-muted">{r.comment}</span>}
                  <span class="ds-list__meta">{dayLabel(r.createdAt.slice(0, 10))}</span>
                </div>
                <button class="ds-btn ds-btn--sm ds-btn--secondary" type="button" onClick={() => void setReportStatus(r.id, r.status === 'open' ? 'done' : 'open')}>
                  {r.status === 'open' ? 'Готово' : 'Вернуть'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <button class="ds-link-btn" type="button" onClick={() => route('/')}>
        На главный
      </button>
    </main>
  );
}
