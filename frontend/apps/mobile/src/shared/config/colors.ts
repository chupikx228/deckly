export const TAB_BAR_TINT = {
  light: {
    active: '#5B4BF7',
    inactive: '#686A6E',
    activeSoft: 'rgba(91, 75, 247, 0.12)',
  },
  dark: {
    active: '#8A84FF',
    inactive: '#939AAA',
    activeSoft: 'rgba(138, 132, 255, 0.18)',
  },
} as const;

export const PROGRESS_GLOW = {
  light: '#5B4BF7',
  dark: '#8A84FF',
} as const;

export const PULL_RING_TRACK = {
  light: '#E6E7E9',
  dark: '#2B2F3A',
} as const;

export const ERROR_GLOW_BASE = {
  light: '#7F1D1D',
  dark: '#5B1414',
} as const;

export const ERROR_GLOW_BLOBS = ['#DC2626', '#C2410C', '#FF8A4C'] as const;

export const STREAK_FLAME = {
  from: '#FFC46B',
  to: '#FF8A4C',
} as const;

export const STREAK_DORMANT = {
  light: '#D6D8DC',
  dark: '#343842',
} as const;

export const STREAK_FLOOD = {
  light: '#C2410C',
  dark: '#7C2D12',
} as const;

export const STREAK_TRACK = {
  light: 'rgba(11, 13, 18, 0.08)',
  dark: 'rgba(255, 255, 255, 0.12)',
} as const;

export const STREAK_FLOOD_TRACK = 'rgba(255, 255, 255, 0.22)';

export const STREAK_TEXT = {
  light: { strong: '#FF8A4C', muted: '#686A6E' },
  dark: { strong: '#FF8A4C', muted: '#939AAA' },
} as const;

export const STREAK_FLOOD_TEXT = {
  strong: '#FFFFFF',
  muted: 'rgba(255, 255, 255, 0.72)',
} as const;

export const SCREEN_FADE = {
  light: '#F4F5F7',
  dark: '#0C0D12',
} as const;

export const SCREEN_FADE_HEIGHT = 190;

export const SCREEN_FADE_OPACITY = 0.85;

export const GLASS_FADE_TAIL = 30;

export const GLASS_FADE_SCRIM = {
  light: 'rgba(244, 245, 247, 0)',
  dark: 'rgba(12, 13, 18, 0.85)',
} as const;

export const GLASS_TINT = {
  light: 'rgba(255, 255, 255, 0.78)',
  dark: 'rgba(34, 36, 48, 0.5)',
} as const;

export const GLASS_OPAQUE = {
  light: '#FFFFFF',
  dark: '#16181F',
} as const;

export const GLASS_SHADOW = {
  color: '#14162D',
  offset: { width: 0, height: 8 },
  radius: 12,
  opacity: 0.12,
} as const;

export const TAB_BAR_LAYOUT = {
  INSET: 44,
  BOTTOM: 24,
  HEIGHT: 64,
  RADIUS: 32,
  PADDING: 6,
  GAP: 2,
  ITEM_RADIUS: 26,
  BADGE_SIZE: 9,
  BADGE_TOP: 7,
  BADGE_OFFSET: 9,
} as const;

export const TAB_BAR_CLEARANCE = TAB_BAR_LAYOUT.BOTTOM + TAB_BAR_LAYOUT.HEIGHT + 12;

export const SCREEN_TOP_GAP = {
  CHAT: 6,
  CHAT_EMPTY: 38,
  PROGRESS: 7,
  SETTINGS: 24,
  NOTE_TYPES: 20,
  STUDY: 33,
} as const;

export const DECK_ACCENTS = {
  light: [
    { strip: '#EFEDFE', title: '#4B3CE6' },
    { strip: '#E4F7F4', title: '#0E8577' },
    { strip: '#FFF2E0', title: '#A75B09' },
    { strip: '#FFE9EC', title: '#C32644' },
    { strip: '#EEF8DC', title: '#4C7A10' },
    { strip: '#E6F1FF', title: '#1A64BE' },
  ],
  dark: [
    { strip: 'rgba(138, 132, 255, 0.16)', title: '#B7B2FF' },
    { strip: 'rgba(79, 209, 197, 0.14)', title: '#7FE3D8' },
    { strip: 'rgba(255, 180, 84, 0.14)', title: '#FFCB85' },
    { strip: 'rgba(255, 122, 144, 0.14)', title: '#FFA3B3' },
    { strip: 'rgba(163, 230, 53, 0.12)', title: '#C6EF7E' },
    { strip: 'rgba(107, 184, 255, 0.14)', title: '#9CCFFF' },
  ],
} as const;

export const DECK_STACK = {
  STRIP_HEIGHT: 32,
  FACE_HEIGHT: 60,
  EDGE_HEIGHT: 5,
  EDGE_INSET: 9,
  EDGE_RADIUS: 12,
  EDGE_RADIUS_STEP: 2,
  SECOND_EDGE_FROM: 40,
  THIRD_EDGE_FROM: 80,
} as const;
