import { render } from 'preact';
import '../../design-system/tokens.css';
import '../../design-system/components.css';
import { App } from './app.tsx';
import { startZoomReset } from './zoom.ts';

render(<App />, document.getElementById('app')!);
startZoomReset();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('Service worker не зарегистрирован', error));
  });
}
