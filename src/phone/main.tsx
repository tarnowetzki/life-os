import '@fontsource-variable/manrope';
import '@fontsource-variable/oxanium';
import { createRoot } from 'react-dom/client';
import '../styles.css';
import { setBackend } from '../core/backend';
import { App } from './App';
import { phone } from './backend';
import './phone.css';

setBackend(phone);
if (import.meta.env.PROD) void navigator.serviceWorker?.register('./sw.js').catch(() => {});
createRoot(document.getElementById('root')!).render(<App />);
