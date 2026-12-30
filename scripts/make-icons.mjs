// make-icons.mjs - draws the Frostfire app icons as small PNG files (no dependencies).
// Run: node scripts/make-icons.mjs
// output: public/icons/icon-192.png, icon-512.png, icon-192-maskable.png,
//         icon-512-maskable.png, apple-touch-icon.png (180 x 180)

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';

const OUT = resolve(fileURLToPath(new URL('../public/icons', import.meta.url)));
const TAU = Math.PI * 2;
// 64 colours look the same as 256 for this flat art and keep every PNG small
// (512 x 512 is about 8 KB, 192 x 192 about 3 KB).
const MAX_COLORS = 64;

// regular: rounded square for browsers. apple: full-bleed square (iOS rounds it).
// maskable: full-bleed with the flame inside the central 80% safe circle.
const KINDS = {
  regular: { rounded: 0.225, snow: 0.805, flame: { cx: 0.5, base: 0.80, h: 0.63, w: 0.185, lean: 0.045 } },
  apple: { rounded: 0, snow: 0.82, flame: { cx: 0.5, base: 0.815, h: 0.64, w: 0.19, lean: 0.04 } },
  maskable: { rounded: 0, snow: 0.79, flame: { cx: 0.5, base: 0.765, h: 0.50, w: 0.155, lean: 0.03 } },
};
