/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        velvet: '#080C0A',
        pine: '#0F1613',
        candy: '#C81E45',
        emerald: {
          neon: '#D4A736',
        },
        gold: '#D4A736',
      },
      fontFamily: {
        display: ['"Bricolage Grotesque"', '-apple-system', 'BlinkMacSystemFont', 'sans-serif'],
        sans: ['-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'Roboto', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        glowRed: '0 0 28px rgba(200, 30, 69, 0.34)',
        glowGold: '0 0 28px rgba(212, 167, 54, 0.28)',
        glowEmerald: '0 0 24px rgba(212, 167, 54, 0.24)',
      },
      keyframes: {
        floatSlow: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-6px)' },
        },
        shimmer: {
          '0%': { backgroundPosition: '200% 0' },
          '100%': { backgroundPosition: '-200% 0' },
        },
        popIn: {
          '0%': { opacity: '0', transform: 'translateY(12px) scale(0.97)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        snowfall: {
          '0%': { transform: 'translateY(-10vh) translateX(0)', opacity: '0' },
          '15%': { opacity: '0.65' },
          '85%': { opacity: '0.55' },
          '100%': { transform: 'translateY(105vh) translateX(18px)', opacity: '0' },
        },
      },
      animation: {
        'float-slow': 'floatSlow 4.5s ease-in-out infinite',
        'pop-in': 'popIn 0.35s cubic-bezier(0.22, 1, 0.36, 1) forwards',
        shimmer: 'shimmer 3s linear infinite',
      },
    },
  },
  plugins: [],
};
