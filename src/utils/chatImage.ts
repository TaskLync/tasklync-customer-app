/**
 * Tasklync — chat image pipeline helpers (kept identical in the Customer and Worker apps).
 *
 * Standard
 * - Send: never crop, never distort. One high-quality JPEG encode (0.9). Downscale ONLY images above
 *   ~16 MP, by pixel count (not by edge), so long screenshots keep their full width. Stays under the
 *   chat-service 10 MB upload limit.
 * - Preview (bubble): the true aspect ratio, from message metadata (width/height) or measured on load;
 *   a lightweight aspect-preserving Cloudinary variant (c_limit: never crops, never enlarges).
 * - Viewer / download: always the ORIGINAL `mediaUrl`.
 */

import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { File } from 'expo-file-system';

/** ~16 MP (4900 x 3265): full detail for phone photos, safe decode memory (~64 MB) for the viewer. */
export const CHAT_IMAGE_MAX_PIXELS = 16_000_000;
const MAX_UPLOAD_BYTES = 9.5 * 1024 * 1024; // chat-service CHAT_MEDIA_MAX_SIZE_MB = 10
const HIGH_QUALITY = 0.9;
const FALLBACK_QUALITY = 0.8;

export interface PreparedChatImage {
  uri: string;
  width: number;
  height: number;
}

function fileSize(uri: string): number {
  try {
    return new File(uri).size ?? 0;
  } catch {
    return 0;
  }
}

/**
 * Prepares a picked / captured photo for upload without changing its composition:
 * EXIF orientation is baked into the pixels, the aspect ratio is preserved exactly, and the image is
 * only downscaled when it exceeds CHAT_IMAGE_MAX_PIXELS.
 */
export async function prepareChatImageForUpload(uri: string): Promise<PreparedChatImage> {
  const context = ImageManipulator.manipulate(uri);
  try {
    let image = await context.renderAsync();
    const pixels = image.width * image.height;
    if (pixels > CHAT_IMAGE_MAX_PIXELS) {
      const scale = Math.sqrt(CHAT_IMAGE_MAX_PIXELS / pixels);
      context.resize({ width: Math.round(image.width * scale) }); // width only => height keeps the ratio
      image = await context.renderAsync();
    }
    let saved = await image.saveAsync({ compress: HIGH_QUALITY, format: SaveFormat.JPEG });
    if (fileSize(saved.uri) > MAX_UPLOAD_BYTES) {
      saved = await image.saveAsync({ compress: FALLBACK_QUALITY, format: SaveFormat.JPEG });
    }
    return { uri: saved.uri, width: saved.width, height: saved.height };
  } finally {
    context.release();
  }
}

export {
  chatPreviewUrl,
  readImageDimensions,
  chatPreviewBox,
  measuredImageSizes,
  PREVIEW_MAX_WIDTH,
  PREVIEW_MAX_HEIGHT,
} from './chatImageLayout';
