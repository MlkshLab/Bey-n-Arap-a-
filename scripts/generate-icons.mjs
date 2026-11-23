import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) {
    c = (c >>> 8) ^ crcTable[(c ^ buf[i]) & 0xff];
  }
  return (c ^ -1) >>> 0;
}

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixel(rgba, width, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= width) return;
  const idx = (y * width + x) * 4;
  if (idx < 0 || idx + 3 >= rgba.length) return;
  const alpha = a / 255;
  const inv = 1 - alpha;
  rgba[idx] = Math.round(r * alpha + rgba[idx] * inv);
  rgba[idx + 1] = Math.round(g * alpha + rgba[idx + 1] * inv);
  rgba[idx + 2] = Math.round(b * alpha + rgba[idx + 2] * inv);
  rgba[idx + 3] = 255;
}

function renderIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;
  const scale = maskable ? 0.72 : 0.88;
  const rOuter = (size / 2) * scale;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const t = (x + y) / (2 * size);
      // Deep teal gradient (#0F766E -> #0B4A46)
      const bgR = Math.round(15 * (1 - t) + 11 * t);
      const bgG = Math.round(118 * (1 - t) + 74 * t);
      const bgB = Math.round(110 * (1 - t) + 70 * t);

      const idx = (y * size + x) * 4;
      rgba[idx] = bgR;
      rgba[idx + 1] = bgG;
      rgba[idx + 2] = bgB;
      rgba[idx + 3] = 255;

      // Geometric Rub el Hizb eight-pointed star outline
      const dx = x - cx;
      const dy = y - cy;
      const halfBox = rOuter * 0.62;
      const rx = Math.abs(dx * Math.cos(Math.PI / 4) + dy * Math.sin(Math.PI / 4));
      const ry = Math.abs(-dx * Math.sin(Math.PI / 4) + dy * Math.cos(Math.PI / 4));

      const distSq1 = Math.max(Math.abs(dx), Math.abs(dy)) - halfBox;
      const distSq2 = Math.max(rx, ry) - halfBox;
      const strokeW = size * 0.026 * scale;

      if (Math.abs(distSq1) < strokeW || Math.abs(distSq2) < strokeW) {
        blendPixel(rgba, size, x, y, 245, 196, 81, 225);
      }

      // Inner dark medallion
      const dist = Math.hypot(dx, dy);
      if (dist < rOuter * 0.54) {
        blendPixel(rgba, size, x, y, 11, 17, 27, 110);
      }

      // Stylized Arabic bowl/noon curve + dot in center
      const archR = rOuter * 0.25;
      const archDist = Math.abs(Math.hypot(dx, dy - rOuter * 0.04) - archR);
      if (archDist < size * 0.032 * scale && dy >= -rOuter * 0.04) {
        blendPixel(rgba, size, x, y, 248, 250, 252, 245);
      }

      // Top jewel dot
      const dotDist = Math.hypot(dx, dy + rOuter * 0.14);
      if (dotDist < size * 0.045 * scale) {
        blendPixel(rgba, size, x, y, 253, 230, 138, 255);
      }

      // Bottom emerald diacritic stroke (kasra/fatha motif)
      if (Math.abs(dx) < rOuter * 0.22 && Math.abs(dy - rOuter * 0.36) < size * 0.022 * scale) {
        blendPixel(rgba, size, x, y, 52, 211, 153, 250);
      }
    }
  }
  return encodePNG(size, size, rgba);
}

fs.mkdirSync(path.resolve('public'), { recursive: true });
fs.writeFileSync('public/pwa-192x192.png', renderIcon(192, false));
fs.writeFileSync('public/pwa-512x512.png', renderIcon(512, false));
fs.writeFileSync('public/pwa-maskable-512x512.png', renderIcon(512, true));
fs.writeFileSync('public/apple-touch-icon.png', renderIcon(180, false));
console.log('Generated PWA PNG icons in public/');
