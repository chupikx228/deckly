import type { Config } from 'tailwindcss';
import nativewindPreset from 'nativewind/preset';

const withAlpha = (variable: string) => `rgb(var(${variable}) / <alpha-value>)`;

export default {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [nativewindPreset],
  darkMode: 'class',
  theme: {
    extend: {
      colors: {
        background: withAlpha('--color-background'),
        surface: withAlpha('--color-surface'),
        'surface-raised': withAlpha('--color-surface-raised'),
        border: withAlpha('--color-border'),
        foreground: withAlpha('--color-foreground'),
        muted: withAlpha('--color-muted'),
        primary: {
          DEFAULT: withAlpha('--color-primary'),
          soft: withAlpha('--color-primary-soft'),
          foreground: withAlpha('--color-primary-foreground'),
        },
        accent: {
          DEFAULT: withAlpha('--color-accent'),
          soft: withAlpha('--color-accent-soft'),
          strong: withAlpha('--color-accent-strong'),
        },
        neutral: {
          DEFAULT: withAlpha('--color-neutral'),
          tile: withAlpha('--color-neutral-tile'),
        },
        occlusion: withAlpha('--color-occlusion'),
        success: {
          DEFAULT: withAlpha('--color-success'),
          soft: withAlpha('--color-success-soft'),
        },
        warning: withAlpha('--color-warning'),
        danger: withAlpha('--color-danger'),
        rating: {
          again: withAlpha('--color-rating-again'),
          hard: withAlpha('--color-rating-hard'),
          good: withAlpha('--color-rating-good'),
          easy: withAlpha('--color-rating-easy'),
        },
      },
      borderRadius: {
        card: '20px',
        review: '24px',
        sheet: '32px',
      },
      fontSize: {
        display: ['34px', { lineHeight: '38px', letterSpacing: '-0.8px' }],
        title: ['26px', { lineHeight: '32px', letterSpacing: '-0.4px' }],
        metric: ['22px', { lineHeight: '28px', letterSpacing: '-0.2px' }],
        heading: ['20px', { lineHeight: '26px', letterSpacing: '-0.2px' }],
        headline: ['17px', { lineHeight: '22px' }],
        subtitle: ['16px', { lineHeight: '22px' }],
        body: ['16px', { lineHeight: '24px' }],
        input: '16px',
        subheadline: ['15px', { lineHeight: '20px' }],
        label: ['14px', { lineHeight: '20px' }],
        footnote: ['13px', { lineHeight: '18px' }],
        caption: ['12px', { lineHeight: '16px' }],
      },
      spacing: {
        gutter: '16px',
        section: '32px',
      },
    },
  },
  plugins: [],
} satisfies Config;
