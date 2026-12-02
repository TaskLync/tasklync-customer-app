import { describe, test } from 'node:test';
import assert from 'node:assert';

import { chatPreviewBox, chatPreviewUrl, readImageDimensions } from '../../src/utils/chatImageLayout';

const ORIGINAL = 'https://res.cloudinary.com/tasklync/image/upload/v1712/tasklync/chat/room1/chat_abc.jpg';

describe('chatPreviewUrl (bubble variant, same aspect ratio)', () => {
  test('inserts the aspect-preserving c_limit preview transformation into an original', () => {
    assert.strictEqual(
      chatPreviewUrl(ORIGINAL),
      'https://res.cloudinary.com/tasklync/image/upload/c_limit,w_720,h_720,q_auto:good,f_auto/v1712/tasklync/chat/room1/chat_abc.jpg',
    );
  });

  test('leaves transformed, local and foreign urls untouched', () => {
    const transformed = chatPreviewUrl(ORIGINAL);
    assert.strictEqual(chatPreviewUrl(transformed), transformed);
    assert.strictEqual(chatPreviewUrl('file:///data/photo.jpg'), 'file:///data/photo.jpg');
    assert.strictEqual(chatPreviewUrl('https://example.com/image/upload/x.jpg'), 'https://example.com/image/upload/x.jpg');
  });
});

describe('chatPreviewBox keeps the original aspect ratio (never crop / stretch)', () => {
  const cases: [string, number, number][] = [
    ['16:6 landscape', 1600, 600],
    ['4:3 landscape', 4000, 3000],
    ['9:16 portrait', 1080, 1920],
    ['1:1 square', 2048, 2048],
  ];
  for (const [label, w, h] of cases) {
    test(label, () => {
      const box = chatPreviewBox(w, h);
      assert.strictEqual(box.letterbox, false);
      assert.ok(Math.abs(box.width / box.height - w / h) < 0.05, `${label}: ${box.width}x${box.height}`);
      assert.ok(box.width <= 240 && box.height <= 320);
    });
  }

  test('long screenshot is shown whole in a minimum-width letterbox', () => {
    assert.deepStrictEqual(chatPreviewBox(1080, 8000), { width: 80, height: 320, letterbox: true });
  });
});

describe('readImageDimensions', () => {
  test('accepts positive numbers only', () => {
    assert.deepStrictEqual(readImageDimensions({ width: 4000, height: 1500 }), { width: 4000, height: 1500 });
    assert.strictEqual(readImageDimensions({ width: 0, height: 10 }), null);
    assert.strictEqual(readImageDimensions(undefined), null);
  });
});
