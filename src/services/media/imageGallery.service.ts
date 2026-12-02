/**
 * Tasklync — Save a remote image to the device Gallery / Photos
 *
 * Only ever runs from an explicit user action (the Download button in the image viewer).
 *
 * Flow
 * 1. Permission: WRITE-ONLY photo access (iOS "Add Photos Only", Android MediaStore insert). Requested only
 *    when not yet granted; the worker's existing photos are never read.
 * 2. Download the ORIGINAL file (the message's `mediaUrl`, never the thumbnail) into the app cache. The cache
 *    file is named after the remote asset, so saving the same photo twice reuses the bytes already downloaded.
 * 3. Insert it into the media library with `Asset.create` (expo-media-library SDK 57 API).
 *
 * Failures are returned as a typed result (never thrown) so the UI can show a precise message.
 */

import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

type MediaLibraryModule = typeof import('expo-media-library');

/**
 * expo-media-library is loaded LAZILY, on the first Download tap, never at import time:
 * - it has no web implementation (importing it on web throws "Cannot find native module");
 * - an installed native build made before the module was added does not contain it either.
 * Either way the chat and the viewer keep working; only saving reports "unavailable".
 */
let mediaLibrary: MediaLibraryModule | null | undefined;
function loadMediaLibrary(): MediaLibraryModule | null {
  if (mediaLibrary !== undefined) return mediaLibrary;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mediaLibrary = require('expo-media-library') as MediaLibraryModule;
  } catch {
    mediaLibrary = null;
  }
  return mediaLibrary;
}

export type SaveImageFailure =
  | 'permission-denied'
  | 'permission-blocked'
  | 'network'
  | 'invalid-url'
  | 'unsupported'
  | 'unavailable'
  | 'unknown';

export type SaveImageResult = { ok: true } | { ok: false; reason: SaveImageFailure; message: string };

const SUPPORTED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'gif'];
const CACHE_FOLDER = 'chat-media';

const FAILURE_COPY: Record<SaveImageFailure, string> = {
  'permission-denied': 'Allow photo access to save images to your gallery.',
  'permission-blocked': 'Photo access is turned off for Tasklync. Enable it in Settings to save images.',
  network: "Couldn't download the photo. Check your connection and try again.",
  'invalid-url': 'This photo is no longer available.',
  unsupported: "This photo format can't be saved to your gallery.",
  unavailable:
    Platform.OS === 'web'
      ? 'Saving photos is available in the Tasklync mobile app.'
      : 'Saving photos needs the latest version of the app. Please update Tasklync.',
  unknown: "Couldn't save the photo. Please try again.",
};

const fail = (reason: SaveImageFailure): SaveImageResult => ({ ok: false, reason, message: FAILURE_COPY[reason] });

/** Stable, filesystem-safe cache name derived from the remote URL (keeps the original extension). */
export function cacheFileNameFor(url: string): string | null {
  let pathname: string;
  try {
    pathname = new URL(url).pathname;
  } catch {
    return null;
  }
  const last = decodeURIComponent(pathname.split('/').filter(Boolean).pop() ?? '');
  const match = last.match(/^(.+?)\.([A-Za-z0-9]+)$/);
  const base = (match?.[1] ?? last).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80) || 'photo';
  const ext = (match?.[2] ?? 'jpg').toLowerCase();
  if (!SUPPORTED_EXTENSIONS.includes(ext)) return null;
  return `tasklync_${base}.${ext === 'jpeg' ? 'jpg' : ext}`;
}

async function ensureWritePermission(MediaLibrary: MediaLibraryModule): Promise<SaveImageFailure | null> {
  const current = await MediaLibrary.getPermissionsAsync(true, ['photo']);
  if (current.granted) return null;
  if (!current.canAskAgain) return 'permission-blocked';
  const requested = await MediaLibrary.requestPermissionsAsync(true, ['photo']);
  if (requested.granted) return null;
  return requested.canAskAgain ? 'permission-denied' : 'permission-blocked';
}

/** True when this runtime can save to the gallery (native build that includes expo-media-library). */
export function isGallerySaveAvailable(): boolean {
  return Platform.OS !== 'web' && loadMediaLibrary() !== null;
}

export async function saveRemoteImageToGallery(url: string | null | undefined): Promise<SaveImageResult> {
  if (Platform.OS === 'web') return fail('unavailable');
  if (!url || !/^https:\/\//i.test(url)) return fail('invalid-url');

  const fileName = cacheFileNameFor(url);
  if (!fileName) return fail('unsupported');

  const MediaLibrary = loadMediaLibrary();
  if (!MediaLibrary) return fail('unavailable');

  try {
    const permissionProblem = await ensureWritePermission(MediaLibrary);
    if (permissionProblem) return fail(permissionProblem);
  } catch {
    return fail('unknown');
  }

  let localUri: string;
  try {
    const folder = new Directory(Paths.cache, CACHE_FOLDER);
    folder.create({ idempotent: true, intermediates: true });
    const target = new File(folder, fileName);
    if (target.exists && (target.size ?? 0) > 0) {
      localUri = target.uri; // already downloaded in this install: no second network fetch
    } else {
      const downloaded = await File.downloadFileAsync(url, target, { idempotent: true });
      localUri = downloaded.uri;
    }
  } catch (err: any) {
    const text = String(err?.message ?? err ?? '');
    // Non-2xx (expired / purged asset) vs. transport failure.
    return fail(/40[34]|410|UnableToDownload.*4\d\d/i.test(text) ? 'invalid-url' : 'network');
  }

  try {
    await MediaLibrary.Asset.create(localUri);
    return { ok: true };
  } catch {
    return fail('unknown');
  }
}
