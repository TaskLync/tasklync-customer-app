/**
 * Tasklync — chat image layout helpers (pure: no native modules, kept identical in both apps).
 * Preview URL, metadata size parsing and true-aspect bubble frames. See chatImage.ts for the pipeline.
 */

/** Matches the chat-service CHAT_PREVIEW_TRANSFORMATION. */
const PREVIEW_TRANSFORMATION = 'c_limit,w_720,h_720,q_auto:good,f_auto';

/**
 * Lightweight bubble variant of a Cloudinary original (same aspect ratio). Anything else (local file,
 * other host, an already-transformed URL) is returned unchanged.
 */
export function chatPreviewUrl(url: string): string {
  const marker = '/image/upload/';
  const at = url.indexOf(marker);
  if (!url.startsWith('https://res.cloudinary.com/') || at < 0) return url;
  const rest = url.slice(at + marker.length);
  // Untransformed originals continue with the version ("v123/") or the folder; transformations contain "_".
  const firstSegment = rest.split('/')[0] ?? '';
  if (!/^v\d+$/.test(firstSegment) && firstSegment.includes('_')) return url;
  return `${url.slice(0, at + marker.length)}${PREVIEW_TRANSFORMATION}/${rest}`;
}

/** Width / height from message metadata, when present and sane. */
export function readImageDimensions(
  metadata: Record<string, unknown> | null | undefined,
): { width: number; height: number } | null {
  const w = Number(metadata?.width);
  const h = Number(metadata?.height);
  return Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ? { width: w, height: h } : null;
}

export const PREVIEW_MAX_WIDTH = 240;
export const PREVIEW_MAX_HEIGHT = 320;
const PREVIEW_MIN_SIDE = 80; // up to 3:1 panoramas keep their exact ratio at 240pt wide

/**
 * Bubble frame for an image of the given size: the exact aspect ratio, fitted inside 240 x 320.
 * Extreme panoramas / long screenshots would become a sliver, so the frame never goes below 80pt on either
 * side; the image is then shown WHOLE inside it (`letterbox`), never cropped and never stretched.
 */
export function chatPreviewBox(width: number, height: number): { width: number; height: number; letterbox: boolean } {
  const ratio = width / height;
  let w = PREVIEW_MAX_WIDTH;
  let h = w / ratio;
  if (h > PREVIEW_MAX_HEIGHT) {
    h = PREVIEW_MAX_HEIGHT;
    w = h * ratio;
  }
  const letterbox = w < PREVIEW_MIN_SIDE || h < PREVIEW_MIN_SIDE;
  return {
    width: Math.round(Math.max(w, PREVIEW_MIN_SIDE)),
    height: Math.round(Math.max(h, PREVIEW_MIN_SIDE)),
    letterbox,
  };
}

/** Sizes measured on load for messages without metadata (older messages), so remounts never jump. */
export const measuredImageSizes = new Map<string, { width: number; height: number }>();
