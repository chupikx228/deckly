import { eq } from 'drizzle-orm';
import { Directory, File, Paths } from 'expo-file-system';

import { db, media } from '@/shared/db';
import { isHttpUrl } from '@/shared/lib';

import type { PendingMedia } from './import-deck';

const MEDIA_DIRECTORY = 'media';
const CONCURRENT_DOWNLOADS = 4;
const DOWNLOAD_TIMEOUT_MS = 20_000;
const TOTAL_BUDGET_MS = 60_000;
const EXTENSION = /\.([a-z0-9]{1,5})(?:[?#]|$)/i;
const FALLBACK_EXTENSION = '.img';

export interface MediaDownloadSummary {
  readonly stored: number;
  readonly failed: number;
}

const toFileName = (id: string, remoteUrl: string): string => {
  const extension = EXTENSION.exec(remoteUrl)?.[1];

  return extension === undefined
    ? `${id}${FALLBACK_EXTENSION}`
    : `${id}.${extension.toLowerCase()}`;
};

const ensureDirectory = (): Directory => {
  const directory = new Directory(Paths.document, MEDIA_DIRECTORY);

  directory.create({ intermediates: true, idempotent: true });

  return directory;
};

const withTimeout = async <T>(operation: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const expiry = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('media download timed out'));
    }, DOWNLOAD_TIMEOUT_MS);
  });

  try {
    return await Promise.race([operation, expiry]);
  } finally {
    clearTimeout(timer);
  }
};

const storeOne = async (item: PendingMedia, directory: Directory): Promise<boolean> => {
  if (!isHttpUrl(item.remoteUrl)) {
    return false;
  }

  const target = new File(directory, toFileName(item.id, item.remoteUrl));

  try {
    const downloaded = await withTimeout(
      File.downloadFileAsync(item.remoteUrl, target, { idempotent: true }),
    );

    db.update(media)
      .set({ localUri: downloaded.uri, updatedAt: Date.now() })
      .where(eq(media.id, item.id))
      .run();

    return true;
  } catch {
    return false;
  }
};

export const downloadDeckMedia = async (
  items: readonly PendingMedia[],
): Promise<MediaDownloadSummary> => {
  if (items.length === 0) {
    return { stored: 0, failed: 0 };
  }

  let directory: Directory;

  try {
    directory = ensureDirectory();
  } catch {
    return { stored: 0, failed: items.length };
  }

  const deadline = Date.now() + TOTAL_BUDGET_MS;

  let stored = 0;

  for (let index = 0; index < items.length; index += CONCURRENT_DOWNLOADS) {
    if (Date.now() >= deadline) {
      break;
    }

    const batch = items.slice(index, index + CONCURRENT_DOWNLOADS);
    const outcomes = await Promise.all(batch.map((item) => storeOne(item, directory)));

    stored += outcomes.filter(Boolean).length;
  }

  return { stored, failed: items.length - stored };
};
