import { render } from 'preact';
import '../../design-system/tokens.css';
import '../../design-system/components.css';
import { App } from './app.tsx';

render(<App />, document.getElementById('app')!);
