import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{js,ts,jsx,tsx}", "./components/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#10151b",
        paper: "#f8f5ee",
        accent: "#f26b38",
        tide: "#125d79",
        mint: "#34b892"
      },
      boxShadow: {
        panel: "0 18px 40px rgba(10, 20, 30, 0.14)"
      }
    }
  },
  plugins: []
};

export default config;
