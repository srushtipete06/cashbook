import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { initStore } from './lib/store.js';
import { isNative, setupAndroidBackButton } from './lib/native.js';
import { isModalOpen } from './components/ui.jsx';
import './index.css';

initStore();
setupAndroidBackButton(isModalOpen);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// The Android app already ships its files offline, so the service worker is only for the website.
if ('serviceWorker' in navigator && import.meta.env.PROD && !isNative) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => console.warn('Service worker registration failed', err));
  });
}
