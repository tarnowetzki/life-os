import '@fontsource-variable/manrope';
import '@fontsource-variable/oxanium';
import { createRoot } from 'react-dom/client';
// Before the app, so a module's own styles can build on these.
import './styles.css';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);
