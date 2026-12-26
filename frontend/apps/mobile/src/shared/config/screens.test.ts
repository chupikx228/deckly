import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { ROUTE, type RoutePattern } from './routes';
import { TABS, toStackRouteName } from './screens';

const APP_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'app');

const TAB_PATTERNS: readonly RoutePattern[] = TABS.map((tab) => tab.pattern);

const STACK_PATTERNS: readonly RoutePattern[] = Object.values(ROUTE).filter(
  (pattern) => !TAB_PATTERNS.includes(pattern),
);

describe('toStackRouteName', () => {
  it('points a route whose file is a directory index at that index', () => {
    expect(toStackRouteName(ROUTE.STUDY)).toBe('study/[deckId]/index');
    expect(toStackRouteName(ROUTE.DECK_DETAIL)).toBe('deck/[deckId]/index');
  });

  it('leaves a route that is its own file alone', () => {
    expect(toStackRouteName(ROUTE.GENERATION)).toBe('generation/[jobId]');
    expect(toStackRouteName(ROUTE.SETTINGS)).toBe('settings');
    expect(toStackRouteName(ROUTE.NOT_FOUND)).toBe('+not-found');
  });

  it('does not add an index to a route nested under a directory route', () => {
    expect(toStackRouteName(ROUTE.SESSION_SUMMARY)).toBe('study/[deckId]/summary');
    expect(toStackRouteName(ROUTE.NOTE_EDITOR)).toBe('deck/[deckId]/note/[noteId]');
  });

  it.each(STACK_PATTERNS)('names a route file that exists on disk for %s', (pattern) => {
    expect(existsSync(join(APP_DIR, `${toStackRouteName(pattern)}.tsx`))).toBe(true);
  });
});
