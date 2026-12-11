/** @type {import('tailwindcss').Config} */
import daisyui from "daisyui";

export default {
  content: ["./src/**/*.{html,js}"],
  theme: {
    extend: {
      screens: {
        touch: { raw: "(pointer: coarse)" },
        short: { raw: "(orientation: landscape) and (max-height: 500px)" },
      },
    },
  },
  plugins: [daisyui],
  daisyui: {
    themes: ["dark"],
  },
};


