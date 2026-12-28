/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class', 
  theme: {
    extend: {
      opacity: {
        12: '0.12',
        14: '0.14',
        16: '0.16',
        18: '0.18',
        32: '0.32',
        42: '0.42',
        48: '0.48',
        52: '0.52',
        92: '0.92',
        96: '0.96',
      },
    },
  },
  plugins: [],
}