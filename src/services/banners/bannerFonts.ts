import { Platform } from 'react-native';
import * as Font from 'expo-font';
import { Directory, File, Paths } from 'expo-file-system';

import { customFaceName } from '../../utils/bannerDesign';

/**
 * Uploaded banner fonts (Font Library in the admin). Each face is:
 *   1. downloaded once into <documents>/banner-fonts/<variantId>.<ttf|otf>  (a variant id never changes content,
 *      so the file is valid forever and survives app restarts, offline included);
 *   2. registered with expo-font under customFaceName(variantId), the name the resolver hands to <Text>.
 * Banners keep rendering in their built-in fallback face until registration succeeds, and stay on it if it
 * fails: a font problem never hides a banner or blocks the home screen.
 *
 * Native: Font.loadAsync with a file:// URI registers the downloaded file directly (expo-asset passes local
 * files through without copying). Web: the browser loads the https URL itself.
 */

export interface CustomFace {
  variantId: string;
  url: string;
  format: 'ttf' | 'otf';
}

const DIR = 'banner-fonts';
const DOWNLOAD_TIMEOUT_MS = 20_000;
/** After a failure, wait before trying the same face again (bad network, removed file). */
const RETRY_AFTER_MS = 5 * 60 * 1000;

/** Development-only diagnostics; in production a fallback face is the whole story. */
function warnDev(message: string, data: Record<string, unknown>) {
  if (__DEV__) console.warn(message, data);
}

const inFlight = new Map<string, Promise<boolean>>();
const failedAt = new Map<string, number>();

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('Font download timed out')), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

function fontDir(): Directory {
  const dir = new Directory(Paths.document, DIR);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

async function loadNative(face: CustomFace, name: string): Promise<void> {
  const dir = fontDir();
  const file = new File(dir, `${face.variantId}.${face.format}`);
  if (!file.exists || file.size === 0) {
    // Download to a temporary name and move into place, so a half-written file is never registered.
    const part = new File(dir, `${face.variantId}.part`);
    if (part.exists) part.delete();
    try {
      await withTimeout(File.downloadFileAsync(face.url, part, { idempotent: true }), DOWNLOAD_TIMEOUT_MS);
      if (file.exists) file.delete();
      await part.move(file);
    } catch (e) {
      if (part.exists) part.delete();
      throw e;
    }
  }
  try {
    await Font.loadAsync(name, file.uri);
  } catch (e) {
    // A file the OS cannot parse would fail forever: drop it so the next attempt downloads it again.
    if (file.exists) file.delete();
    throw e;
  }
}

/** Resolves true once the face can be used in a style, false if it could not be loaded (use the fallback). */
export function ensureBannerFace(face: CustomFace): Promise<boolean> {
  const name = customFaceName(face.variantId);
  if (Font.isLoaded(name)) return Promise.resolve(true);
  const running = inFlight.get(face.variantId);
  if (running) return running;
  const failed = failedAt.get(face.variantId);
  if (failed && Date.now() - failed < RETRY_AFTER_MS) return Promise.resolve(false);

  const p = (async () => {
    try {
      if (Platform.OS === 'web') await Font.loadAsync(name, { uri: face.url });
      else await loadNative(face, name);
      failedAt.delete(face.variantId);
      return true;
    } catch (e) {
      failedAt.set(face.variantId, Date.now());
      warnDev('[bannerFonts] face unavailable, using fallback', {
        variantId: face.variantId,
        error: e instanceof Error ? e.message : String(e),
      });
      return false;
    } finally {
      inFlight.delete(face.variantId);
    }
  })();
  inFlight.set(face.variantId, p);
  return p;
}

export function isBannerFaceLoaded(variantId: string): boolean {
  return Font.isLoaded(customFaceName(variantId));
}

/**
 * Deletes cached font files no current banner uses. Called only with a freshly fetched feed, so an old
 * cached feed (offline start) never removes files that may still be needed.
 */
export function pruneBannerFonts(keepVariantIds: string[]): void {
  if (Platform.OS === 'web') return;
  try {
    const dir = new Directory(Paths.document, DIR);
    if (!dir.exists) return;
    const keep = new Set(keepVariantIds);
    for (const entry of dir.list()) {
      if (!(entry instanceof File)) continue;
      const id = entry.name.split('.')[0];
      if (!keep.has(id) && !inFlight.has(id)) entry.delete();
    }
  } catch (e) {
    warnDev('[bannerFonts] prune failed', { error: e instanceof Error ? e.message : String(e) });
  }
}
