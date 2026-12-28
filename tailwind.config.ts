import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        canvas: '#F5F5F2',
        surface: '#FFFFFF',
        ink: {
          DEFAULT: '#111110',
          muted: '#595954',
          subtle: '#7B7B75',
        },
        line: '#E2E2DC',
        brand: {
          DEFAULT: '#0F7B4F',
          dark: '#0A5E3B',
          soft: '#EAF6F0',
        },
        maps: '#1A73E8',
        waze: '#33CCFF',
      },
      fontFamily: {
        sans: [
          'system-ui',
          '-apple-system',
          'BlinkMacSystemFont',
          '"Segoe UI"',
          'Roboto',
          '"Helvetica Neue"',
          'Arial',
          'sans-serif',
        ],
      },
    },
  },
  plugins: [],
};

export default config;
