import { useEffect, useState } from 'preact/hooks';
import { LocationProvider, Route, Router, useLocation } from 'preact-iso';
import { startBackgroundSync } from './offline/background.ts';
import { phase } from './session/engine.ts';
import { ensureData } from './store/data.ts';
import { ClaudeReview } from './screens/ClaudeReview.tsx';
import { Settings } from './screens/Settings.tsx';
import { StageScreen } from './screens/Stage.tsx';
import { Admin } from './screens/Admin.tsx';
import { MeScreen } from './screens/Me.tsx';
import { Home } from './screens/Home.tsx';
import { Login } from './screens/Login.tsx';
import { SessionScreen } from './screens/Session.tsx';
import { me } from './store/session.ts';
import { Toast } from './ui/Toast.tsx';

function Splash() {
  return (
    <main class="ds-page ds-stack" aria-busy="true">
      <div class="ds-skeleton" />
      <div class="ds-skeleton" />
    </main>
  );
}

/** Ни сервера, ни копии прогресса на устройстве: показывать нечего. */
function NoConnection({ onRetry }: { onRetry: () => void }) {
  useEffect(() => {
    window.addEventListener('online', onRetry);
    return () => window.removeEventListener('online', onRetry);
  }, []);
  return (
    <main class="ds-page ds-stack">
      <div class="ds-card ds-empty" role="alert">
        <p class="ds-empty__title">Нет связи с сервером</p>
        <p class="ds-text-sm">Проверь интернет и попробуй ещё раз.</p>
      </div>
      <button class="ds-btn ds-btn--block" type="button" onClick={onRetry}>
        Попробовать ещё раз
      </button>
    </main>
  );
}

/** Без сессии — на экран входа; с сессией экран входа не нужен. */
function Guard() {
  const { path, route } = useLocation();
  const session = me.value;
  useEffect(() => {
    if (session === null && path !== '/login') route('/login', true);
    if (session && path === '/login') route('/', true);
  }, [session, path]);
  return null;
}

export function App() {
  const [failed, setFailed] = useState(false);
  const open = async () => {
    setFailed(false);
    await ensureData().catch((error) => console.warn('Прогресс не загружен', error));
    if (me.value === undefined) setFailed(true);
    if (!me.value) return;
    // Вернулись в приложение вне занятия — подтянуть прогресс с других устройств (FR-036).
    startBackgroundSync(() => {
      if (me.value && phase.value !== 'task' && phase.value !== 'portion-end') void ensureData(true).catch(() => undefined);
    });
  };
  useEffect(() => void open(), []);

  if (me.value === undefined) return failed ? <NoConnection onRetry={() => void open()} /> : <Splash />;

  return (
    <LocationProvider>
      <Guard />
      <Router>
        <Route path="/login" component={Login} />
        <Route path="/session" component={SessionScreen} />
        <Route path="/settings" component={Settings} />
        <Route path="/stage" component={StageScreen} />
        <Route path="/admin" component={Admin} />
        <Route path="/me" component={MeScreen} />
        <Route path="/claude" component={ClaudeReview} />
        <Route path="/" component={Home} />
        <Route default component={Home} />
      </Router>
      <Toast />
    </LocationProvider>
  );
}
