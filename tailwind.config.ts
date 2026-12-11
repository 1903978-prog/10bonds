import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      // Desktop windows of laptop height (1366x768, 1440x900): the landing page tucks its steps in to fit one screen.
      screens: { wide: "1200px", short: { raw: "(min-width: 1024px) and (max-height: 1100px), (min-width: 2400px) and (max-height: 1400px)" } },
      fontFamily: {
        sans: ["-apple-system", "BlinkMacSystemFont", "SF Pro Text", "Inter", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
      },
      colors: {
        // Colours are variables so the dark theme (html.dark, globals.css) swaps them; the light values are unchanged.
        ink: "rgb(var(--c-ink) / <alpha-value>)",
        mute: "rgb(var(--c-mute) / <alpha-value>)",
        line: "rgb(var(--c-line) / <alpha-value>)",
        canvas: "rgb(var(--c-canvas) / <alpha-value>)",
        // #0066cc: Apple's link blue, readable on white and on the grey canvas (contrast 4.5:1 or more, WCAG AA).
        accent: "rgb(var(--c-accent) / <alpha-value>)",
        // Selected pill / tab fill (Schwab-style look, Oct 2026).
        soft: "rgb(var(--c-soft) / <alpha-value>)",
      },
    },
  },
  plugins: [],
} satisfies Config;
