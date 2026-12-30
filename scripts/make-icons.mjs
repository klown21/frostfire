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

const ICONS = [
  { file: 'icon-192.png', size: 192, kind: 'regular' },
  { file: 'icon-512.png', size: 512, kind: 'regular' },
  { file: 'icon-192-maskable.png', size: 192, kind: 'maskable' },
  { file: 'icon-512-maskable.png', size: 512, kind: 'maskable' },
  { file: 'apple-touch-icon.png', size: 180, kind: 'apple' },
];

const LAYERS = [
  { k: 1, color: [255, 122, 31], lean: 1, off: 0 },
  { k: 0.66, color: [255, 181, 46], lean: -0.45, off: -0.008 },
  { k: 0.36, color: [255, 240, 168], lean: 0.35, off: 0.004 },
];

/** Half width of one flame layer at height fraction u (0 = base, 1 = tip). */
function flameHalf(u) {
  const v = Math.pow(u, 0.85);
  return Math.sqrt(4 * v * (1 - v)) * (1 - 0.5 * v) * 1.3;
}

/** Colour of the icon at unit position (x, y), y down, as [r, g, b, a]. */
function shade(x, y, kind) {
  const K = KINDS[kind];

  // rounded corner mask (transparent outside) for the regular icons
  if (K.rounded > 0) {
    const r = K.rounded;
    const qx = Math.abs(x - 0.5) - (0.5 - r);
    const qy = Math.abs(y - 0.5) - (0.5 - r);
    const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
    if (d > 0) return [0, 0, 0, 0];
  }

  // night sky gradient
  let r = 10 + (22 - 10) * y;
  let g = 26 + (54 - 26) * y;
  let b = 54 + (94 - 54) * y;

  // warm glow around the fire
  const glow = Math.max(0, 1 - Math.hypot(x - 0.5, y - 0.64) / 0.62);
  const gg = Math.pow(glow, 1.7) * 0.3;
  r += (255 - r) * gg;
  g += (150 - g) * gg;
  b += (60 - b) * gg;

  // snow band with a wavy top edge
  const snowY = K.snow + 0.016 * Math.sin(TAU * x * 2.1 + 0.9) + 0.008 * Math.sin(TAU * x * 5.3 + 0.3);
  if (y > snowY) {
    const t = Math.min(1, (y - snowY) / (1 - K.snow));
    r = 233 + (170 - 233) * t;
    g = 242 + (203 - 242) * t;
    b = 252 + (236 - 252) * t;
  }

  // three nested flame layers
  const F = K.flame;
  const t = (F.base - y) / F.h;
  if (t >= 0 && t <= 1) {
    for (const layer of LAYERS) {
      const u = t / layer.k;
      if (u < 0 || u > 1) continue;
      const hw = F.w * layer.k * flameHalf(u);
      const xc = F.cx + layer.off + F.lean * layer.lean * u * u;
      if (Math.abs(x - xc) <= hw) {
        r = layer.color[0];
        g = layer.color[1];
        b = layer.color[2];
      }
    }
  }
  return [r, g, b, 255];
}

/** Renders the icon with 3x3 supersampling into an RGBA byte array. */
function render(kind, size) {
  const SS = 3;
  const pix = new Uint8ClampedArray(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const c = shade((px + (sx + 0.5) / SS) / size, (py + (sy + 0.5) / SS) / size, kind);
          r += c[0] * c[3];
          g += c[1] * c[3];
          b += c[2] * c[3];
          a += c[3];
        }
      }
      const i = (py * size + px) * 4;
      if (a > 0) {
        pix[i] = Math.round(r / a);
        pix[i + 1] = Math.round(g / a);
        pix[i + 2] = Math.round(b / a);
        pix[i + 3] = Math.round(a / (SS * SS));
      }
    }
  }
  return pix;
}

/** Maps RGBA pixels to an indexed palette to keep the PNG small. */
function quantize(pix, size) {
  const counts = new Map();
  for (let i = 0; i < pix.length; i += 4) {
    const key = (((pix[i] << 24) | (pix[i + 1] << 16) | (pix[i + 2] << 8) | pix[i + 3]) >>> 0);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const top = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_COLORS)
    .map(([k]) => k);
  const pal = top.map((k) => [k >>> 24, (k >>> 16) & 255, (k >>> 8) & 255, k & 255]);
  const lookup = new Map(top.map((k, i) => [k, i]));

  const nearest = (key) => {
    const r = key >>> 24;
    const g = (key >>> 16) & 255;
    const b = (key >>> 8) & 255;
    const a = key & 255;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < pal.length; i++) {
      const p = pal[i];
      const dr = r - p[0];
      const dg = g - p[1];
      const db = b - p[2];
      const da = (a - p[3]) * 2;
      const d = dr * dr + dg * dg + db * db + da * da;
      if (d < bestD) {
        bestD = d;
        best = i;
        if (d === 0) break;
      }
    }
    return best;
  };

  const indices = new Uint8Array(size * size);
  for (let i = 0, p = 0; i < pix.length; i += 4, p++) {
    const key = (((pix[i] << 24) | (pix[i + 1] << 16) | (pix[i + 2] << 8) | pix[i + 3]) >>> 0);
    let idx = lookup.get(key);
    if (idx === undefined) {
      idx = nearest(key);
      lookup.set(key, idx);
    }
    indices[p] = idx;
  }
  return { pal, indices };
}

// ---------------------------------------------------------------- PNG writer

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length);
  return out;
}

function encodeIndexedPng(size, pal, indices) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 3; // colour type: indexed
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const plte = Buffer.alloc(pal.length * 3);
  pal.forEach((p, i) => {
    plte[i * 3] = p[0];
    plte[i * 3 + 1] = p[1];
    plte[i * 3 + 2] = p[2];
  });

  const trns = Buffer.alloc(pal.length);
  pal.forEach((p, i) => {
    trns[i] = p[3];
  });

  const raw = Buffer.alloc((size + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size + 1)] = 0; // filter: none
    Buffer.from(indices.buffer, indices.byteOffset + y * size, size).copy(raw, y * (size + 1) + 1);
  }

  const parts = [
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('PLTE', plte),
    chunk('tRNS', trns),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ];
  return Buffer.concat(parts);
}

// ---------------------------------------------------------------- main

mkdirSync(OUT, { recursive: true });
for (const icon of ICONS) {
  const pix = render(icon.kind, icon.size);
  const { pal, indices } = quantize(pix, icon.size);
  const png = encodeIndexedPng(icon.size, pal, indices);
  writeFileSync(join(OUT, icon.file), png);
  console.log(`${icon.file.padEnd(26)} ${icon.size}x${icon.size}  ${String(png.length).padStart(6)} bytes  ${pal.length} colours`);
}
