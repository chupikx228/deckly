import {
  DOCUMENT_UNIT,
  MEDIA_KIND,
  NOTE_TYPE,
  SOURCE_KIND,
  type GeneratedNote,
  type GenerationRequest,
  type Media,
  type Source,
} from '@deckly/api-contract';

import { createId } from '@/shared/lib';

const CLOZE_YEARS = ['1969', '1789', '1945', '1917', '1492'];

const MOCK_DOCUMENT_ID = 'b1a2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';

const MOCK_IMAGE_EVERY = 3;
const MOCK_ATTRIBUTED_EVERY = 2;

const attributedImage = (subject: string): Media => ({
  mediaId: createId(),
  kind: MEDIA_KIND.IMAGE,
  url: `https://placehold.co/640x480.png?text=${encodeURIComponent(subject)}`,
  alt: `An illustration of ${subject}`,
  width: 640,
  height: 480,
  license: 'CC-BY-SA-3.0',
  attribution: {
    author: 'Mock Contributor',
    title: `Illustration of ${subject}`,
    sourceUrl: 'https://example.org/mock-image',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/3.0/',
  },
});

const publicDomainImage = (subject: string): Media => ({
  mediaId: createId(),
  kind: MEDIA_KIND.IMAGE,
  url: `https://placehold.co/800x600.png?text=${encodeURIComponent(subject)}`,
  alt: `A diagram of ${subject}`,
  width: 800,
  height: 600,
  license: 'CC0-1.0',
});

const occlusionImage = (subject: string, mediaId: string): Media => ({
  mediaId,
  kind: MEDIA_KIND.IMAGE,
  url: `https://placehold.co/900x600.png?text=${encodeURIComponent(subject)}`,
  alt: `A labelled diagram of ${subject}`,
  width: 900,
  height: 600,
  license: 'CC-BY-SA-4.0',
  attribution: {
    author: 'Mock Contributor',
    title: `Diagram of ${subject}`,
    sourceUrl: 'https://example.org/mock-diagram',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  },
});

const MOCK_OCCLUSION_REGIONS = [
  { ordinal: 1, x: 0.08, y: 0.12, width: 0.24, height: 0.18, label: 'First part' },
  { ordinal: 2, x: 0.4, y: 0.34, width: 0.26, height: 0.2, label: 'Second part' },
  { ordinal: 3, x: 0.66, y: 0.62, width: 0.22, height: 0.22, label: 'Third part' },
] as const;

const mockMedia = (subject: string, index: number): Media[] => {
  if (index % MOCK_IMAGE_EVERY !== 0) {
    return [];
  }

  return [
    index % (MOCK_IMAGE_EVERY * MOCK_ATTRIBUTED_EVERY) === 0
      ? attributedImage(subject)
      : publicDomainImage(subject),
  ];
};

const MOCK_SOURCE_VARIANTS: readonly ((topic: string) => Source)[] = [
  (topic) => ({
    kind: SOURCE_KIND.WEB,
    title: `${topic} — reference`,
    url: 'https://example.com/reference',
    retrievedAt: new Date().toISOString(),
  }),
  (topic) => ({
    kind: SOURCE_KIND.DOCUMENT,
    title: `${topic}.pdf`,
    documentId: MOCK_DOCUMENT_ID,
    unit: DOCUMENT_UNIT.PAGE,
    number: 12,
  }),
  (topic) => ({
    kind: SOURCE_KIND.TRANSCRIPT,
    title: `${topic}.m4a`,
    documentId: MOCK_DOCUMENT_ID,
    startMs: 62_480,
    endMs: 121_900,
  }),
];

const mockSources = (topic: string, index: number): Source[] => {
  const variant = MOCK_SOURCE_VARIANTS[index % MOCK_SOURCE_VARIANTS.length];

  return variant === undefined ? [] : [variant(topic)];
};

const basicNote = (topic: string, index: number): GeneratedNote => ({
  clientId: createId(),
  noteType: NOTE_TYPE.BASIC,
  fields: {
    front: `${topic}: key term ${index}`,
    back: `Definition ${index} explaining the term in the context of ${topic}.`,
  },
  media: [],
  sources: mockSources(topic, index),
  tags: [],
});

const reversedNote = (topic: string, index: number): GeneratedNote => ({
  clientId: createId(),
  noteType: NOTE_TYPE.BASIC_REVERSED,
  fields: {
    front: `${topic} term ${index}`,
    back: `Translation ${index}`,
  },
  media: [],
  sources: mockSources(topic, index),
  tags: [],
});

const clozeNote = (topic: string, index: number): GeneratedNote => ({
  clientId: createId(),
  noteType: NOTE_TYPE.CLOZE,
  fields: {
    text: `Fact ${index} about ${topic} is dated {{c1::${
      CLOZE_YEARS[index % CLOZE_YEARS.length] ?? '1969'
    }}}.`,
    extra: `Context for fact ${index}.`,
  },
  media: [],
  sources: mockSources(topic, index),
  tags: [],
});

const occlusionNote = (topic: string, index: number): GeneratedNote => {
  const mediaId = createId();

  return {
    clientId: createId(),
    noteType: NOTE_TYPE.IMAGE_OCCLUSION,
    fields: {
      imageId: mediaId,
      regions: MOCK_OCCLUSION_REGIONS.map((region) => ({ ...region })),
      extra: `Parts of ${topic}, diagram ${index}.`,
    },
    media: [occlusionImage(topic, mediaId)],
    sources: mockSources(topic, index),
    tags: [],
  };
};

const BUILDERS = {
  [NOTE_TYPE.BASIC]: basicNote,
  [NOTE_TYPE.BASIC_REVERSED]: reversedNote,
  [NOTE_TYPE.CLOZE]: clozeNote,
  [NOTE_TYPE.IMAGE_OCCLUSION]: occlusionNote,
} as const;

type SupportedMockType = keyof typeof BUILDERS;

const isSupported = (value: string): value is SupportedMockType => value in BUILDERS;

export const createMockNotes = (request: GenerationRequest, subject: string): GeneratedNote[] => {
  const requested = (request.noteTypes ?? [NOTE_TYPE.BASIC]).filter(isSupported);
  const types = requested.length > 0 ? requested : [NOTE_TYPE.BASIC];

  return Array.from({ length: request.cardCount }, (_unused, index) => {
    const type = types[index % types.length] ?? NOTE_TYPE.BASIC;
    const note = BUILDERS[type](subject, index + 1);

    return request.includeImages === true && note.media.length === 0
      ? { ...note, media: mockMedia(subject, index + 1) }
      : note;
  });
};
