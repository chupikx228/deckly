import { z } from 'zod';

import {
  ARTICLE_URL_MAX_LENGTH,
  INSTRUCTIONS_MAX_LENGTH,
  DIFFICULTY,
  DOCUMENT_CONTENT_TYPE,
  DOCUMENT_UNIT,
  ERROR_CODE,
  HEALTH_STATUS,
  JOB_STAGE,
  JOB_STATUS,
  MEDIA_KIND,
  NOTE_TYPE,
  RECORDING_URL_MAX_LENGTH,
  REJECTION_REASON,
  SOURCE_KIND,
} from './enums';

export const noteTypeSchema = z.enum(NOTE_TYPE);
export const difficultySchema = z.enum(DIFFICULTY);
export const jobStatusSchema = z.enum(JOB_STATUS);
export const jobStageSchema = z.enum(JOB_STAGE);
export const errorCodeSchema = z.enum(ERROR_CODE);
export const rejectionReasonSchema = z.enum(REJECTION_REASON);
export const mediaKindSchema = z.enum(MEDIA_KIND);
export const healthStatusSchema = z.enum(HEALTH_STATUS);
export const documentUnitSchema = z.enum(DOCUMENT_UNIT);
export const documentContentTypeSchema = z.enum(DOCUMENT_CONTENT_TYPE);

export const problemSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  code: errorCodeSchema,
  retryAfterSeconds: z.number().int().optional(),
});

export const webSourceSchema = z.object({
  kind: z.literal(SOURCE_KIND.WEB),
  title: z.string(),
  url: z.url(),
  retrievedAt: z.iso.datetime().optional(),
});

export const documentSourceSchema = z.object({
  kind: z.literal(SOURCE_KIND.DOCUMENT),
  title: z.string(),
  documentId: z.uuid(),
  unit: documentUnitSchema,
  number: z.number().int().min(1),
});

export const transcriptSourceSchema = z
  .object({
    kind: z.literal(SOURCE_KIND.TRANSCRIPT),
    title: z.string(),
    documentId: z.uuid(),
    startMs: z.number().int().min(0),
    endMs: z.number().int().min(1),
  })
  .refine((source) => source.endMs > source.startMs, { path: ['endMs'] });

export const sourceSchema = z.discriminatedUnion('kind', [
  webSourceSchema,
  documentSourceSchema,
  transcriptSourceSchema,
]);

const kindedSchema = z.object({ kind: z.string() });

const isSourceShaped = (source: unknown): boolean => kindedSchema.safeParse(source).success;

const isUsableSource = (source: unknown): boolean => {
  const parsed = sourceSchema.safeParse(source);

  return parsed.success && parsed.data.title.trim().length > 0;
};

export const sourceListSchema = z.preprocess(
  (sources) =>
    Array.isArray(sources)
      ? sources.filter((source) => !isSourceShaped(source) || isUsableSource(source))
      : sources,
  z.array(sourceSchema),
);

export const attributionSchema = z.object({
  author: z.string(),
  title: z.string(),
  sourceUrl: z.url(),
  licenseUrl: z.url(),
});

export const mediaSchema = z.object({
  mediaId: z.uuid(),
  kind: mediaKindSchema,
  url: z.url(),
  alt: z.string().optional(),
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  license: z.string(),
  attribution: attributionSchema.optional(),
});

export const generatedNoteSchema = z.object({
  clientId: z.uuid(),
  noteType: noteTypeSchema,
  fields: z.record(z.string(), z.unknown()),
  media: z.array(mediaSchema).default([]),
  sources: sourceListSchema.default([]),
  tags: z.array(z.string()).default([]),
});

export const generatedDeckSchema = z.object({
  title: z.string().max(120),
  description: z.string().max(500).optional(),
  tags: z.array(z.string()).default([]),
});

export const generationResultSchema = z.object({
  deck: generatedDeckSchema,
  notes: z.array(generatedNoteSchema),
});

export const generationJobSchema = z.object({
  jobId: z.uuid(),
  status: jobStatusSchema,
  stage: jobStageSchema.nullable().default(null),
  progress: z.number().min(0).max(1),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  result: generationResultSchema.nullable().default(null),
  error: problemSchema.nullable().default(null),
});

export const quotaSchema = z.object({
  limit: z.number().int().nonnegative(),
  remaining: z.number().int().nonnegative(),
  resetsAt: z.iso.datetime(),
});

export const generationJobCreatedSchema = z.object({
  jobId: z.uuid(),
  status: jobStatusSchema,
  createdAt: z.iso.datetime(),
  quota: quotaSchema.optional(),
});

export const articleUrlRequestSchema = z.object({
  url: z.string().min(1).max(ARTICLE_URL_MAX_LENGTH),
});

export const recordingUrlRequestSchema = z.object({
  url: z.string().min(1).max(RECORDING_URL_MAX_LENGTH),
});

export const documentSchema = z.object({
  documentId: z.uuid(),
  filename: z.string().min(1).max(255),
  sizeBytes: z.number().int().min(1),
  contentType: documentContentTypeSchema,
  uploadedAt: z.iso.datetime(),
  durationSeconds: z.number().positive().optional(),
  sourceUrl: z.url().max(2048).optional(),
});

export const healthSchema = z.object({
  status: healthStatusSchema,
  version: z.string(),
  quota: quotaSchema.optional(),
  capabilities: z
    .object({
      noteTypes: z.array(z.string()),
      sourceKinds: z.array(z.string()),
      maxDocumentBytes: z.number().int().positive(),
      maxRecordingBytes: z.number().int().positive(),
    })
    .optional(),
});

export const generationRequestSchema = z
  .object({
    topic: z.string().min(3).max(200).optional(),
    documentId: z.uuid().optional(),
    language: z.string().min(2),
    cardCount: z.number().int().min(5).max(200),
    difficulty: difficultySchema.optional(),
    noteTypes: z.array(noteTypeSchema).min(1).optional(),
    includeImages: z.boolean().optional(),
    instructions: z.string().max(INSTRUCTIONS_MAX_LENGTH).optional(),
  })
  .refine((request) => (request.topic === undefined) !== (request.documentId === undefined));

export const regenerateNoteRequestSchema = z
  .object({
    topic: z.string().min(3).max(200).optional(),
    documentId: z.uuid().optional(),
    language: z.string().min(2),
    noteType: noteTypeSchema,
    rejectedNote: z.object({
      fields: z.record(z.string(), z.unknown()),
    }),
    reason: rejectionReasonSchema,
  })
  .refine((request) => (request.topic === undefined) !== (request.documentId === undefined));

export type Problem = z.infer<typeof problemSchema>;
export type Quota = z.infer<typeof quotaSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type Attribution = z.infer<typeof attributionSchema>;
export type Media = z.infer<typeof mediaSchema>;
export type GeneratedNote = z.infer<typeof generatedNoteSchema>;
export type GeneratedDeck = z.infer<typeof generatedDeckSchema>;
export type GenerationResult = z.infer<typeof generationResultSchema>;
export type GenerationJob = z.infer<typeof generationJobSchema>;
export type GenerationJobCreated = z.infer<typeof generationJobCreatedSchema>;
export type ArticleUrlRequest = z.input<typeof articleUrlRequestSchema>;
export type RecordingUrlRequest = z.input<typeof recordingUrlRequestSchema>;
export type Document = z.infer<typeof documentSchema>;
export type Health = z.infer<typeof healthSchema>;
export type GenerationRequest = z.input<typeof generationRequestSchema>;
export type RegenerateNoteRequest = z.input<typeof regenerateNoteRequestSchema>;
