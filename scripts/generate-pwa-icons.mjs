import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Precompute IEEE 802.3 CRC32 table for valid PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePngRgba(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter None
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sdRoundedBox(px, py, cx, cy, hx, hy, r) {
  const dx = Math.abs(px - cx) - hx + r;
  const dy = Math.abs(py - cy) - hy + r;
  const out = Math.hypot(Math.max(dx, 0), Math.max(dy, 0));
  const inside = Math.min(Math.max(dx, dy), 0);
  return out + inside - r;
}

function sdCircle(px, py, cx, cy, r) {
  return Math.hypot(px - cx, py - cy) - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function sdPin(px, py, cx, cy, scale) {
  // Teardrop pin: circle head + tapered lower cone
  const headY = cy - 0.03 * scale;
  const tipY = cy + 0.115 * scale;
  const headR = 0.072 * scale;
  const dHead = sdCircle(px, py, cx, headY, headR);

  // Lower triangle/cone blended cleanly from circle equator to tip
  if (py > headY && py <= tipY) {
    const t = (py - headY) / (tipY - headY);
    const halfW = headR * (1 - t) * 0.96;
    const dCone = Math.abs(px - cx) - halfW;
    return Math.min(dHead, Math.max(dCone, py - tipY));
  }
  return dHead;
}

function sampleColor(u, v, { maskable }) {
  // Base background #0b0d10
  let r = 11;
  let g = 13;
  let b = 16;

  // Apply safe-zone scaling for maskable icons so nothing clips under Android adaptive masks
  const s = maskable ? 0.8 : 1.0;
  const x = (u - 0.5) / s + 0.5;
  const y = (v - 0.5) / s + 0.5;

  // Outer elevated card for non-maskable icons
  if (!maskable) {
    const cardDist = sdRoundedBox(u, v, 0.5, 0.5, 0.42, 0.42, 0.16);
    if (cardDist <= 0) {
      r = 20;
      g = 24;
      b = 31;
      if (cardDist > -0.016) {
        r = 45;
        g = 56;
        b = 72;
      }
    }
  }

  // Camera top hump
  const humpDist = sdRoundedBox(x, y, 0.5, 0.31, 0.14, 0.06, 0.035);
  // Camera main body
  const bodyDist = sdRoundedBox(x, y, 0.5, 0.55, 0.31, 0.22, 0.065);
  const camDist = Math.min(bodyDist, humpDist);

  if (camDist <= 0) {
    r = 30;
    g = 38;
    b = 49;
    if (camDist > -0.018) {
      r = 71;
      g = 85;
      b = 105;
    }
  }

  // Shutter / status LED on upper-right of camera body
  if (sdCircle(x, y, 0.71, 0.415, 0.022) <= 0) {
    r = 16;
    g = 185;
    b = 129;
  }

  // Outer emerald lens ring
  const lensDist = sdCircle(x, y, 0.5, 0.56, 0.165);
  if (lensDist <= 0) {
    if (lensDist > -0.024) {
      // Emerald ring #10b981
      r = 16;
      g = 185;
      b = 129;
    } else {
      // Deep lens glass #0b0d10
      r = 11;
      g = 13;
      b = 16;
    }
  }

  // Subtle inner lens glint arc
  const arcDist = Math.abs(sdSegment(x, y, 0.42, 0.48, 0.45, 0.45)) - 0.008;
  if (arcDist <= 0 && lensDist < -0.03) {
    r = 45;
    g = 62;
    b = 80;
  }

  // Red GPS pin centered in lens
  const pinDist = sdPin(x, y, 0.5, 0.555, 1.0);
  if (pinDist <= 0) {
    r = 239;
    g = 68;
    b = 68;
    if (sdCircle(x, y, 0.5, 0.525, 0.028) <= 0) {
      r = 127;
      g = 29;
      b = 29;
    }
  }

  return [r, g, b, 255];
}

function generateIconBuffer(size, options) {
  const rgba = Buffer.alloc(size * size * 4);
  const offsets = [0.25, 0.75];

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;

      for (const oy of offsets) {
        for (const ox of offsets) {
          const [cr, cg, cb, ca] = sampleColor((px + ox) / size, (py + oy) / size, options);
          sr += cr;
          sg += cg;
          sb += cb;
          sa += ca;
        }
      }

      const idx = (py * size + px) * 4;
      rgba[idx] = Math.round(sr / 4);
      rgba[idx + 1] = Math.round(sg / 4);
      rgba[idx + 2] = Math.round(sb / 4);
      rgba[idx + 3] = Math.round(sa / 4);
    }
  }

  return encodePngRgba(size, size, rgba);
}

const publicDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(publicDir, { recursive: true });

const targets = [
  { file: 'pwa-192x192.png', size: 192, maskable: false },
  { file: 'pwa-512x512.png', size: 512, maskable: false },
  { file: 'pwa-maskable-512x512.png', size: 512, maskable: true },
  { file: 'apple-touch-icon.png', size: 180, maskable: true },
];

for (const t of targets) {
  const png = generateIconBuffer(t.size, { maskable: t.maskable });
  const outPath = path.join(publicDir, t.file);
  fs.writeFileSync(outPath, png);
  console.log(`Generated ${t.file} (${png.length} bytes)`);
}
