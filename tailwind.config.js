/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/renderer/index.html', './src/renderer/src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        lp: {
          bg: 'var(--lp-bg)',
          panel: 'var(--lp-panel)',
          panel2: 'var(--lp-panel2)',
          deep: 'var(--lp-deep)',
          border: 'var(--lp-border)',
          borderlight: 'var(--lp-borderlight)',
          accent: 'var(--lp-accent)',
          accent2: 'var(--lp-accent2)',
          good: 'var(--lp-good)',
          warn: 'var(--lp-warn)',
          bad: 'var(--lp-bad)',
          muted: 'var(--lp-muted)',
          text: 'var(--lp-text)'
        }
      },
      fontFamily: {
        mono: ['"JetBrains Mono"', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'Consolas', 'monospace']
      },
      boxShadow: {
        glow: 'var(--lp-glow)'
      }
    }
  },
  plugins: []
}
