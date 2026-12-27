import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const basePath = (env.VITE_BASE_PATH || './').trim() || './';
  const appName = (env.VITE_APP_NAME || 'New Year Party 2027').trim();

  return {
    plugins: [
      react(),
      {
        name: 'html-app-name-transform',
        transformIndexHtml(html) {
          return html.replace(/__APP_NAME__/g, appName);
        },
      },
    ],
    base: basePath,
    build: {
      outDir: 'dist',
      sourcemap: false,
      target: 'es2020',
      rollupOptions: {
        output: {
          manualChunks: {
            react: ['react', 'react-dom'],
            icons: ['lucide-react'],
          },
        },
      },
    },
    server: {
      port: 5174,
      host: true,
    },
  };
});
