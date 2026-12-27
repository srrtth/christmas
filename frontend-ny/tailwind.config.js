/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        evergreen: '#06130E',
        pine: '#0B1F17',
        forest: '#123124',
        festiveRed: '#DC2626',
        berry: '#EF4444',
        festiveGreen: '#16A34A',
        mint: '#4ADE80',
        snow: '#FFFFFF',
      },
      fontFamily: {
        display: ['"Fraunces"', '"Outfit"', '-apple-system', 'sans-serif'],
        sans: ['"Outfit"', '-apple-system', 'BlinkMacSystemFont', '"Segoe UI"', 'sans-serif'],
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      boxShadow: {
        glowRed: '0 0 28px rgba(220, 38, 38, 0.42)',
        glowGreen: '0 0 28px rgba(22, 163, 74, 0.4)',
        glowWhite: '0 0 28px rgba(255, 255, 255, 0.22)',
      },
      keyframes: {
        floatSlow: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-6px)' },
        },
        popIn: {
          '0%': { opacity: '0', transform: 'translateY(10px) scale(0.98)' },
          '100%': { opacity: '1', transform: 'translateY(0) scale(1)' },
        },
        tapBounce: {
          '0%': { transform: 'scale(1)' },
          '45%': { transform: 'scale(0.94)' },
          '100%': { transform: 'scale(1)' },
        },
      },
      animation: {
        'float-slow': 'floatSlow 4.5s ease-in-out infinite',
        'pop-in': 'popIn 0.22s cubic-bezier(0.22, 1, 0.36, 1) forwards',
        'tap-bounce': 'tapBounce 0.16s ease-out',
      },
    },
  },
  plugins: [],
};
