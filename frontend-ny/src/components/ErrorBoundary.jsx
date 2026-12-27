import React from 'react';
import { RefreshCw } from 'lucide-react';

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
      <div className="flex min-h-screen flex-col items-center justify-center bg-evergreen px-6 text-center text-white">
        <div className="glass max-w-sm space-y-4 rounded-[28px] p-6">
          <h1 className="font-display text-2xl font-extrabold text-white">Oops, quick glitch</h1>
          <p className="text-sm text-white/75">{this.state.message}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="btn-green w-full"
          >
            <RefreshCw className="h-4 w-4" />
            Reload app
          </button>
        </div>
      </div>
    );
  }
}
