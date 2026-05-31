import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  async reportError(payload) {
    try {
      await fetch('/auth/log-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        credentials: 'include'
      });
    } catch (err) {
      // ignore reporting failures
    }
  }

  componentDidCatch(error, info) {
    this.setState({ hasError: true });
    const payload = {
      message: error?.message || String(error),
      stack: error?.stack || null,
      info,
      url: window.location.href,
      userAgent: navigator.userAgent
    };
    this.reportError(payload);
    // also output locally
    console.error('Captured error boundary:', payload);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-navy text-slate-200">
          <div className="max-w-xl rounded-2xl border border-slate-800 bg-panel p-8 text-center">
            <h2 className="text-xl font-semibold">Something went wrong</h2>
            <p className="mt-4 text-sm text-slate-400">We're capturing the error — reload the page or try again later.</p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
