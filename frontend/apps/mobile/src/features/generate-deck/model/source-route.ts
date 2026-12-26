import type { DocumentUpload } from '@/shared/api';

export type SubmitRoute =
  | { readonly kind: 'topic'; readonly topic: string }
  | { readonly kind: 'document'; readonly file: DocumentUpload }
  | { readonly kind: 'recording'; readonly file: DocumentUpload }
  | { readonly kind: 'article'; readonly url: string }
  | { readonly kind: 'recordingUrl'; readonly url: string };
