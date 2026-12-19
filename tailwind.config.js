/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        paper: '#F6F4EE',
        card: '#FBFAF6',
        ink: '#222624',
        muted: '#6B6F6A',
        line: '#DEDBD0',
        accent: '#B04125',
        wash: '#E3E8E2',
      },
      fontFamily: {
        sans: ['SpaceGrotesk_400Regular'],
        sansmed: ['SpaceGrotesk_500Medium'],
        sansbold: ['SpaceGrotesk_700Bold'],
        mono: ['SpaceMono_400Regular'],
      },
    },
  },
};
