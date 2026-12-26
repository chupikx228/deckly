import { cssInterop } from 'nativewind';
import Svg, { Path } from 'react-native-svg';

export const GLYPH = {
  HOME: 'home',
  CREATE: 'create',
  DECKS: 'decks',
  PROGRESS: 'progress',
  HISTORY: 'history',
  NEW_CHAT: 'newChat',
  ADD: 'add',
  SEND: 'send',
  SETTINGS: 'settings',
  MINUS: 'minus',
  CHEVRON_RIGHT: 'chevronRight',
  CHEVRON_EXPAND: 'chevronExpand',
  PHONE: 'phone',
  SEARCH: 'search',
  CHAT: 'chat',
  CLOSE: 'close',
  DOCUMENT: 'document',
  LINK: 'link',
  WAVEFORM: 'waveform',
} as const;

export type GlyphId = (typeof GLYPH)[keyof typeof GLYPH];

export const TAB_ICON_NAME = {
  HOME: GLYPH.HOME,
  CREATE: GLYPH.CREATE,
  DECKS: GLYPH.DECKS,
  PROGRESS: GLYPH.PROGRESS,
} as const;

export type TabIconId = (typeof TAB_ICON_NAME)[keyof typeof TAB_ICON_NAME];

const PATHS: Readonly<Record<GlyphId, readonly string[]>> = {
  [GLYPH.HOME]: ['M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z'],
  [GLYPH.CREATE]: ['M12 3.5l2 5 5 2-5 2-2 5-2-5-5-2 5-2z'],
  [GLYPH.DECKS]: ['M12 3.5 3 8l9 4.5L21 8z', 'm3 12.2 9 4.5 9-4.5', 'm3 16.4 9 4.5 9-4.5'],
  [GLYPH.PROGRESS]: ['M4 20.5h16', 'M5.5 16.5v-4M10 16.5V7.5M14.5 16.5v-6M19 16.5V4.5'],
  [GLYPH.HISTORY]: ['M12 3.2a8.8 8.8 0 1 0 0 17.6 8.8 8.8 0 0 0 0-17.6z', 'M12 7.4V12l3.4 2'],
  [GLYPH.NEW_CHAT]: [
    'M20.8 12.4V19a1.8 1.8 0 0 1-1.8 1.8H5A1.8 1.8 0 0 1 3.2 19V5A1.8 1.8 0 0 1 5 3.2h6.6',
    'M16.1 3.4 20.6 7.9l-8.8 8.8-4.9.4.4-4.9z',
  ],
  [GLYPH.ADD]: ['M12 3.5v17', 'M3.5 12h17'],
  [GLYPH.SEND]: ['M12 20.5V3.5', 'M4.9 10.6 12 3.5l7.1 7.1'],
  [GLYPH.MINUS]: ['M3.5 12h17'],
  [GLYPH.CLOSE]: ['M6 6l12 12', 'M18 6 6 18'],
  [GLYPH.DOCUMENT]: [
    'M14 3.5H6.5a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h11a1 1 0 0 0 1-1V8z',
    'M14 3.5V8h4.5M9 13h6M9 16.5h4',
  ],
  [GLYPH.LINK]: [
    'M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.3l-1 1',
    'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  ],
  [GLYPH.WAVEFORM]: ['M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4'],
  [GLYPH.SEARCH]: ['M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z', 'm16 16 4 4'],
  [GLYPH.CHAT]: ['M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.2A8 8 0 1 1 20 12z'],
  [GLYPH.CHEVRON_RIGHT]: ['m9 5 7 7-7 7'],
  [GLYPH.CHEVRON_EXPAND]: ['m8 9 4-4 4 4', 'M8 15l4 4 4-4'],
  [GLYPH.PHONE]: [
    'M9 2.5h6A2.5 2.5 0 0 1 17.5 5v14a2.5 2.5 0 0 1-2.5 2.5H9A2.5 2.5 0 0 1 6.5 19V5A2.5 2.5 0 0 1 9 2.5z',
    'M10.5 18.5h3',
  ],
  [GLYPH.SETTINGS]: [
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
    'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  ],
};

const DEFAULT_SIZE = 24;
const DEFAULT_STROKE_WIDTH = 1.8;
const DEFAULT_COLOR = '#0B0D12';

export interface VectorIconProps {
  glyph: GlyphId;
  color?: string;
  size?: number;
  strokeWidth?: number;
}

const VectorIconBase = ({
  glyph,
  color = DEFAULT_COLOR,
  size = DEFAULT_SIZE,
  strokeWidth = DEFAULT_STROKE_WIDTH,
}: VectorIconProps) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    {PATHS[glyph].map((d) => (
      <Path
        key={d}
        d={d}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    ))}
  </Svg>
);

export const VectorIcon = cssInterop(VectorIconBase, {
  className: { target: false, nativeStyleToProp: { color: true } },
});

export interface TabIconProps {
  name: TabIconId;
  color: string;
  size?: number;
}

export const TabIcon = ({ name, color, size = DEFAULT_SIZE }: TabIconProps) => (
  <VectorIconBase glyph={name} color={color} size={size} />
);
