/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#2b2523",
        "ink-soft": "#5d5148",
        parchment: "#f2e5cc",
        "parchment-deep": "#e5d1ae",
        cream: "#fffaf0",
        marigold: "#d99a2b",
        "marigold-light": "#f6d88f",
        brick: "#b23a3a",
        harbor: "#1f5aa6",
        fern: "#2f7d4b",
        plum: "#6d3fa0",
        teal: "#0f766e",
        sky: "#dbe9f7",
        blush: "#f7dfd7",
      },
      fontFamily: {
        display: ["Fraunces", "Georgia", "serif"],
        body: ["Nunito", "system-ui", "sans-serif"],
      },
      boxShadow: {
        story: "4px 4px 0 0 rgba(43, 37, 35, 0.2)",
        "story-lg": "7px 7px 0 0 rgba(43, 37, 35, 0.18)",
        ink: "3px 3px 0 0 #2b2523",
        "ink-sm": "2px 2px 0 0 #2b2523",
        inset: "inset 0 2px 0 rgba(255, 255, 255, 0.5)",
      },
    },
  },
  plugins: [],
};
