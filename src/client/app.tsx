import { useEffect } from 'preact/hooks';
import { LocationProvider, Route, Router, useLocation } from 'preact-iso';
import { Login } from './screens/Login.tsx';
import { loadMe, me } from './store/session.ts';

function Home() {
  return (
    <main class="ds-page ds-stack">
      <h1 class="ds-title">English Coach</h1>
      <p class="ds-text-muted">Скоро здесь будут занятия.</p>
    </main>
  );
}

function Splash() {
  return (
    <main class="ds-page ds-stack" aria-busy="true">
      <div class="ds-skeleton" />
      <div class="ds-skeleton" />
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
  useEffect(() => {
    void loadMe();
  }, []);

  if (me.value === undefined) return <Splash />;

  return (
    <LocationProvider>
      <Guard />
      <Router>
        <Route path="/login" component={Login} />
        <Route path="/" component={Home} />
        <Route default component={Home} />
      </Router>
    </LocationProvider>
  );
}
