import React from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { reloadOnceForStaleBuild } from './utils/lazyWithRetry';

window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  reloadOnceForStaleBuild();
});

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
