import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { initPwaAutoUpdate } from './utils/pwaAutoUpdate';

if (import.meta.env.PROD) {
  initPwaAutoUpdate(__APP_BUILD_ID__);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
