import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import './index.css';
import ErrorBoundary from './components/ErrorBoundary.jsx';

function reportGlobalError(payload) {
  try {
    navigator.sendBeacon && navigator.sendBeacon('/auth/log-error', JSON.stringify(payload));
    // fallback
    fetch('/auth/log-error', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload), credentials: 'include' }).catch(() => {});
  } catch (e) {
    // ignore
  }
}

window.addEventListener('error', (evt) => {
  const payload = {
    message: evt.message,
    filename: evt.filename,
    lineno: evt.lineno,
    colno: evt.colno,
    stack: evt.error?.stack || null,
    url: window.location.href,
    userAgent: navigator.userAgent
  };
  reportGlobalError(payload);
});

window.addEventListener('unhandledrejection', (evt) => {
  const payload = {
    message: evt.reason?.message || String(evt.reason),
    stack: evt.reason?.stack || null,
    url: window.location.href,
    userAgent: navigator.userAgent
  };
  reportGlobalError(payload);
});

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);