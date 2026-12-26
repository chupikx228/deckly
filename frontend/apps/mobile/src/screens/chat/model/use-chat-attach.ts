import type { Document } from '@deckly/api-contract';
import { useCallback, useMemo, useState } from 'react';

import { appendChatMessage, createChatThread } from '@/features/chat-thread';
import {
  pickDocument,
  pickableTypes,
  useSourceDocument,
  type SubmitRoute,
} from '@/features/generate-deck';
import { GENERATION_SOURCE, type GenerationSource } from '@/shared/config';
import { CHAT_MESSAGE_KIND, CHAT_NOTICE, CHAT_THREAD_STATUS } from '@/shared/db';

import { createDefaultDraft, fileThreadTitle } from './chat-defaults';
import { appendInstruction } from './chat-instructions';

type AttachableKind = Exclude<SubmitRoute['kind'], 'topic'>;

const ROUTE_SOURCE = {
  document: GENERATION_SOURCE.DOCUMENT,
  recording: GENERATION_SOURCE.RECORDING,
  article: GENERATION_SOURCE.ARTICLE,
  recordingUrl: GENERATION_SOURCE.RECORDING,
} as const satisfies Record<AttachableKind, GenerationSource>;

export interface StagedAttachment {
  readonly document: Document;
  readonly sourceKind: GenerationSource;
}

export interface ChatAttach {
  readonly isPending: boolean;
  readonly isUploading: boolean;
  readonly uploadPercent: number;
  readonly error: Error | null;
  readonly staged: StagedAttachment | null;
  readonly attachFile: (source: GenerationSource) => void;
  readonly attachRoute: (route: SubmitRoute) => void;
  readonly clearStaged: () => void;
  readonly commitStaged: (text: string) => boolean;
  readonly reset: () => void;
}

const createAttachmentThread = (staged: StagedAttachment, note: string): string => {
  const { document, sourceKind } = staged;
  const threadId = createChatThread({
    title: fileThreadTitle(document.filename),
    draft: {
      ...createDefaultDraft(),
      sourceKind,
      documentId: document.documentId,
      instructions: appendInstruction(null, note),
    },
    status: CHAT_THREAD_STATUS.AWAITING_CONFIRMATION,
  });

  appendChatMessage(threadId, {
    kind: CHAT_MESSAGE_KIND.ATTACHMENT,
    sourceKind,
    documentId: document.documentId,
    filename: document.filename,
  });

  if (note.length > 0) {
    appendChatMessage(threadId, { kind: CHAT_MESSAGE_KIND.USER_TEXT, text: note });
  }

  appendChatMessage(threadId, {
    kind: CHAT_MESSAGE_KIND.ASSISTANT_NOTICE,
    notice: CHAT_NOTICE.PLAN_INTRO,
  });
  appendChatMessage(threadId, { kind: CHAT_MESSAGE_KIND.PLAN });

  return threadId;
};

export const useChatAttach = (onThreadCreated: (threadId: string) => void): ChatAttach => {
  const source = useSourceDocument();
  const [staged, setStaged] = useState<StagedAttachment | null>(null);

  const commitStaged = useCallback(
    (text: string): boolean => {
      if (staged === null) {
        return false;
      }

      const threadId = createAttachmentThread(staged, text.trim());

      setStaged(null);
      onThreadCreated(threadId);
      return true;
    },
    [onThreadCreated, staged],
  );

  const clearStaged = useCallback(() => {
    setStaged(null);
  }, []);

  const { resolve, reset } = source;

  const attachRoute = useCallback(
    (route: SubmitRoute) => {
      if (route.kind === 'topic') {
        return;
      }

      const sourceKind = ROUTE_SOURCE[route.kind];

      reset();
      resolve(route, (document) => {
        setStaged({ document, sourceKind });
      });
    },
    [reset, resolve],
  );

  const attachFile = useCallback(
    (sourceKind: GenerationSource) => {
      reset();

      void (async () => {
        const picked = await pickDocument(pickableTypes(sourceKind));

        if (picked === null) {
          return;
        }

        attachRoute(
          sourceKind === GENERATION_SOURCE.RECORDING
            ? { kind: 'recording', file: picked }
            : { kind: 'document', file: picked },
        );
      })();
    },
    [attachRoute, reset],
  );

  return useMemo(
    () => ({
      isPending: source.isPending,
      isUploading: source.isUploading,
      uploadPercent: source.uploadPercent,
      error: source.error,
      staged,
      attachFile,
      attachRoute,
      clearStaged,
      commitStaged,
      reset,
    }),
    [
      attachFile,
      attachRoute,
      clearStaged,
      commitStaged,
      reset,
      staged,
      source.error,
      source.isPending,
      source.isUploading,
      source.uploadPercent,
    ],
  );
};
