/**
 * Generates assets/images/notification-icon.png — the Android notification small icon source.
 *
 * Android renders the small icon from its ALPHA channel only (tinted white in the status bar, and
 * placed inside a brand-colored circle in the notification shade on Android 12+), on a 24x24dp canvas.
 * The adaptive-icon foreground cannot be reused for this: it keeps the mark inside the 66% launcher
 * safe zone, so the TL ended up only ~10dp wide in the status bar and tiny inside the shade's circle.
 *
 * This script crops the official white TL mark out of splash-icon.png (highest-resolution copy of the
 * mark in the repo) WITHOUT resampling, forces it to pure white, and centers it on a square transparent
 * canvas so the mark spans 20dp of the 24dp canvas (2dp Material keyline padding each side).
 * expo-notifications' config plugin then downsamples it to drawable-{m..xxxh}dpi/notification_icon.png.
 *
 * Usage: node scripts/generate-notification-icon.js
 */
const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const ROOT = path.resolve(__dirname, '..');
const SOURCE = path.join(ROOT, 'assets/images/splash-icon.png');
const OUTPUT = path.join(ROOT, 'assets/images/notification-icon.png');

/** Fraction of the canvas width the mark spans: 20dp live area / 24dp icon. */
const MARK_WIDTH_RATIO = 20 / 24;

const src = PNG.sync.read(fs.readFileSync(SOURCE));

// Bounding box of every non-transparent pixel (alpha > 0 keeps the anti-aliased edges).
let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
for (let y = 0; y < src.height; y++) {
  for (let x = 0; x < src.width; x++) {
    if (src.data[(y * src.width + x) * 4 + 3] > 0) {
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
    }
  }
}
if (x1 < 0) throw new Error(`No visible pixels in ${SOURCE}`);

const markW = x1 - x0 + 1;
const markH = y1 - y0 + 1;
const size = Math.round(markW / MARK_WIDTH_RATIO);
const offX = Math.floor((size - markW) / 2);
const offY = Math.floor((size - markH) / 2);

const out = new PNG({ width: size, height: size }); // zero-filled = fully transparent
for (let y = 0; y < markH; y++) {
  for (let x = 0; x < markW; x++) {
    const a = src.data[((y0 + y) * src.width + (x0 + x)) * 4 + 3];
    if (a === 0) continue;
    const o = ((offY + y) * size + (offX + x)) * 4;
    out.data[o] = 255;
    out.data[o + 1] = 255;
    out.data[o + 2] = 255;
    out.data[o + 3] = a;
  }
}

fs.writeFileSync(OUTPUT, PNG.sync.write(out));
console.log(
  `Wrote ${path.relative(ROOT, OUTPUT)}: ${size}x${size}, mark ${markW}x${markH} ` +
    `(${((markW / size) * 24).toFixed(1)}dp x ${((markH / size) * 24).toFixed(1)}dp of 24dp)`
);
