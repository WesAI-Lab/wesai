
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import ErrorBoundary from './components/ErrorBoundary';
import { ToastProvider } from './contexts/ToastContext';
import { ConfirmationProvider } from './contexts/ConfirmationContext';
import { ToastContainer } from './components/Toast';

import { applyAccentPalette, readStoredAccentPalette } from './utils/accentPalette';

function registerServiceWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((error) => {
      console.warn('WesAI offline cache could not be enabled:', error);
    });
  });
}

registerServiceWorker();

applyAccentPalette(readStoredAccentPalette(), { persist: false, dispatch: false });

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <ErrorBoundary scope="app">
      <ToastProvider>
        <ConfirmationProvider>
          <App />
          <ToastContainer />
        </ConfirmationProvider>
      </ToastProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
