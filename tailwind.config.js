/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}'
  ],
  theme: {
    extend: {
      fontFamily: {
        display: ['"Sora"', 'ui-sans-serif', 'system-ui'],
        body: ['"Space Grotesk"', 'ui-sans-serif', 'system-ui']
      },
      colors: {
        ink: '#d6f8ff',
        sand: '#0b1026',
        gold: '#ffd166',
        teal: '#21d4fd',
        coral: '#ff5fa2',
        pulse: '#7c3aed'
      },
      boxShadow: {
        glow: '0 30px 90px rgba(33, 212, 253, 0.25)',
        neon: '0 0 0 1px rgba(33, 212, 253, 0.35), 0 0 24px rgba(124, 58, 237, 0.35)',
        panel: '0 16px 48px rgba(5, 8, 25, 0.55)'
      },
      backgroundImage: {
        'hero-grid':
          'radial-gradient(circle at 20% 15%, rgba(33, 212, 253, 0.26), transparent 28%), radial-gradient(circle at 85% 8%, rgba(255, 95, 162, 0.2), transparent 26%), radial-gradient(circle at 72% 80%, rgba(124, 58, 237, 0.24), transparent 32%), linear-gradient(160deg, #040816 0%, #0a1130 45%, #13061e 100%)',
        'panel-glass':
          'linear-gradient(140deg, rgba(255,255,255,0.14), rgba(255,255,255,0.04))'
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-6px)' }
        },
        pulseglow: {
          '0%, 100%': { boxShadow: '0 0 0 1px rgba(33, 212, 253, 0.28), 0 0 24px rgba(124, 58, 237, 0.26)' },
          '50%': { boxShadow: '0 0 0 1px rgba(33, 212, 253, 0.5), 0 0 38px rgba(255, 95, 162, 0.35)' }
        },
        shimmer: {
          '0%': { backgroundPosition: '-200% 0' },
          '100%': { backgroundPosition: '200% 0' }
        }
      },
      animation: {
        float: 'float 6s ease-in-out infinite',
        pulseglow: 'pulseglow 3.6s ease-in-out infinite',
        shimmer: 'shimmer 3s linear infinite'
      }
    }
  },
  plugins: []
};