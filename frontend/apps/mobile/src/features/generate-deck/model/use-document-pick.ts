import {
  GENERATABLE_DOCUMENT_TYPES,
  GENERATABLE_RECORDING_TYPES,
  type DocumentContentType,
} from '@deckly/api-contract';
import * as DocumentPicker from 'expo-document-picker';
import { useCallback, useState } from 'react';

import type { DocumentUpload } from '@/shared/api';
import { GENERATION_SOURCE, type GenerationSource } from '@/shared/config';

export const pickableTypes = (source: GenerationSource): readonly DocumentContentType[] =>
  source === GENERATION_SOURCE.RECORDING ? GENERATABLE_RECORDING_TYPES : GENERATABLE_DOCUMENT_TYPES;

export const pickDocument = async (
  allowed: readonly DocumentContentType[],
): Promise<DocumentUpload | null> => {
  const result = await DocumentPicker.getDocumentAsync({
    type: [...allowed],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled) {
    return null;
  }

  const [asset] = result.assets;

  if (asset === undefined) {
    return null;
  }

  return {
    uri: asset.uri,
    name: asset.name,
    mimeType: asset.mimeType ?? '',
    sizeBytes: asset.size ?? 0,
  };
};

export interface DocumentPick {
  readonly file: DocumentUpload | null;
  readonly pickFile: (allowed: readonly DocumentContentType[]) => void;
  readonly clearFile: () => void;
}

export const useDocumentPick = (): DocumentPick => {
  const [file, setFile] = useState<DocumentUpload | null>(null);

  const pickFile = useCallback((allowed: readonly DocumentContentType[]) => {
    void (async () => {
      const picked = await pickDocument(allowed);

      if (picked !== null) {
        setFile(picked);
      }
    })();
  }, []);

  const clearFile = useCallback(() => {
    setFile(null);
  }, []);

  return { file, pickFile, clearFile };
};
