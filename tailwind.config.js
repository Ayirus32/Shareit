/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './lib/**/*.{js,ts,jsx,tsx,mdx}'
  ],
  theme: {
    extend: {
      colors: {
        ink: '#0f172a',
        sand: '#f5f1e8',
        gold: '#d4a53f',
        teal: '#0f766e',
        coral: '#f97316'
      },
      boxShadow: {
        glow: '0 24px 80px rgba(15, 118, 110, 0.18)'
      },
      backgroundImage: {
        'hero-grid':
          'radial-gradient(circle at top left, rgba(15, 118, 110, 0.16), transparent 30%), radial-gradient(circle at top right, rgba(212, 165, 63, 0.15), transparent 24%), linear-gradient(180deg, #f6f1e8 0%, #f2eee6 100%)'
      }
    }
  },
  plugins: []
};