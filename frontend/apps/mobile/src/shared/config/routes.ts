export const ROUTE = {
  HOME: '/',
  DECKS: '/decks',
  PROFILE: '/profile',
  DECK_DETAIL: '/deck/[deckId]',
  NOTE_EDITOR: '/deck/[deckId]/note/[noteId]',
  GENERATION: '/generation/[jobId]',
  STUDY: '/study/[deckId]',
  SESSION_SUMMARY: '/study/[deckId]/summary',
  STREAK: '/study/[deckId]/streak',
  SETTINGS: '/settings',
  NOTE_TYPES: '/types/[threadId]',
  NOT_FOUND: '/+not-found',
} as const;

export type RoutePattern = (typeof ROUTE)[keyof typeof ROUTE];

export const NEW_NOTE_ID = 'new';

export const RETRY_FLAG = '1';

export type CreateThreadHref = `/?threadId=${string}`;
export type DeckDetailHref = `/deck/${string}`;
export type NoteEditorHref = `/deck/${string}/note/${string}`;
export type GenerationHref = `/generation/${string}`;
export type StudyHref = `/study/${string}`;
export type StudyRetryHref = `/study/${string}?retry=${string}`;
export type SessionSummaryHref = `/study/${string}/summary`;
export type StreakHref = `/study/${string}/streak`;
export type NoteTypesHref = `/types/${string}`;
export type DeckLanguageHref = `/language/${string}`;

export const routes = {
  home: (): typeof ROUTE.HOME => ROUTE.HOME,
  createWithThread: (threadId: string): CreateThreadHref => `/?threadId=${threadId}`,
  decks: (): typeof ROUTE.DECKS => ROUTE.DECKS,
  profile: (): typeof ROUTE.PROFILE => ROUTE.PROFILE,
  settings: (): typeof ROUTE.SETTINGS => ROUTE.SETTINGS,
  deckDetail: (deckId: string): DeckDetailHref => `/deck/${deckId}`,
  noteEditor: (deckId: string, noteId: string): NoteEditorHref => `/deck/${deckId}/note/${noteId}`,
  newNote: (deckId: string): NoteEditorHref => `/deck/${deckId}/note/${NEW_NOTE_ID}`,
  generation: (jobId: string): GenerationHref => `/generation/${jobId}`,
  study: (deckId: string): StudyHref => `/study/${deckId}`,
  studyRetry: (deckId: string): StudyRetryHref => `/study/${deckId}?retry=${RETRY_FLAG}`,
  sessionSummary: (deckId: string): SessionSummaryHref => `/study/${deckId}/summary`,
  streak: (deckId: string): StreakHref => `/study/${deckId}/streak`,
  noteTypes: (threadId: string): NoteTypesHref => `/types/${threadId}`,
  deckLanguage: (threadId: string): DeckLanguageHref => `/language/${threadId}`,
} as const;

export const ROUTE_PARAM = {
  DECK_ID: 'deckId',
  NOTE_ID: 'noteId',
  JOB_ID: 'jobId',
  THREAD_ID: 'threadId',
  RETRY: 'retry',
} as const;

export type RouteParamName = (typeof ROUTE_PARAM)[keyof typeof ROUTE_PARAM];
