import React from 'react';

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'Something unexpected happened.',
    };
  }

  componentDidCatch(error) {
    console.error('[ErrorBoundary]', error);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-bottle px-6 text-center text-white">
        <div className="w-full max-w-sm border-y border-white/25 py-8">
          <p className="text-xs font-light text-white/70">Something went wrong</p>
          <h1 className="mt-2 font-display text-3xl font-normal text-white">Quick glitch</h1>
          <p className="mt-3 text-sm font-light text-white/80">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-primary mt-6 w-full"
          >
            Reload app
          </button>
        </div>
      </div>
    );
  }
}
