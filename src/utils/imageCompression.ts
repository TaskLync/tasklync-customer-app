/**
 * Image compression for uploads (dispute evidence, custom-request media, profile photo).
 *
 * `maxWidth` / `maxHeight` describe a BOUNDING BOX: the image is scaled down to fit inside it with its
 * aspect ratio preserved (never enlarged, never stretched). Previously both dimensions were passed straight
 * to the resize action, which forces that exact size and squashed every non-square photo into a square
 * (a 4000x1800 panorama became a distorted 1280x1280).
 *
 * Chat photos use `prepareChatImageForUpload` (utils/chatImage) instead: full resolution up to ~16 MP.
 */

import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export interface CompressionOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number; // 0 to 1
  format?: SaveFormat;
}

export interface CompressedImageResult {
  uri: string;
  width: number;
  height: number;
}

export async function compressImage(uri: string, options: CompressionOptions = {}): Promise<CompressedImageResult> {
  const { maxWidth = 1280, maxHeight = 1280, quality = 0.7, format = SaveFormat.JPEG } = options;

  const context = ImageManipulator.manipulate(uri);
  try {
    let image = await context.renderAsync(); // decodes with EXIF orientation applied
    const scale = Math.min(maxWidth / image.width, maxHeight / image.height, 1);
    if (scale < 1) {
      // One dimension only => the other follows the original aspect ratio.
      context.resize({ width: Math.round(image.width * scale) });
      image = await context.renderAsync();
    }
    const result = await image.saveAsync({ compress: quality, format });
    return { uri: result.uri, width: result.width, height: result.height };
  } catch (error) {
    if (__DEV__) {
      console.warn('[imageCompression] Compression failed, falling back to original URI:', error);
    }
    // Unknown size rather than a made-up one; callers treat width/height as hints only.
    return { uri, width: 0, height: 0 };
  } finally {
    context.release();
  }
}
