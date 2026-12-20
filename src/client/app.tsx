import { useEffect } from 'preact/hooks';
import { LocationProvider, Route, Router, useLocation } from 'preact-iso';
import { flush } from './offline/sync.ts';
import { Home } from './screens/Home.tsx';
import { Login } from './screens/Login.tsx';
import { SessionScreen } from './screens/Session.tsx';
import { loadMe, me } from './store/session.ts';
import { Toast } from './ui/Toast.tsx';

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
    void loadMe().then(() => {
      if (me.value) void flush();
    });
  }, []);

  if (me.value === undefined) return <Splash />;

  return (
    <LocationProvider>
      <Guard />
      <Router>
        <Route path="/login" component={Login} />
        <Route path="/session" component={SessionScreen} />
        <Route path="/" component={Home} />
        <Route default component={Home} />
      </Router>
      <Toast />
    </LocationProvider>
  );
}
