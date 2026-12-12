// يولد أيقونات PNG لتطبيق PWA دون مكتبات خارجية.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'public', 'icons');
mkdirSync(outDir, { recursive: true });

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crcBuffer = Buffer.alloc(4);
  crcBuffer.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crcBuffer]);
}

function encodePng(size, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function mix(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function draw(size, maskable) {
  const pad = maskable ? 0 : size * 0.06;
  const radius = maskable ? size * 0.5 : size * 0.24;
  const center = size / 2;
  const ringOuter = size * 0.3;
  const ringInner = size * 0.245;
  const samples = 3;
  const rgba = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const px = x + (sx + 0.5) / samples;
          const py = y + (sy + 0.5) / samples;
          let sr = 7;
          let sg = 11;
          let sb = 24;
          let sa = 255;

          // زوايا مستديرة للأيقونة العادية
          if (!maskable) {
            const cx = Math.min(Math.max(px, pad + radius), size - pad - radius);
            const cy = Math.min(Math.max(py, pad + radius), size - pad - radius);
            const dx = px - cx;
            const dy = py - cy;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist > radius) {
              sa = 0;
            } else if (dist > radius - 1.5) {
              sa = Math.round(255 * (radius - dist) / 1.5);
            }
          }

          if (sa > 0) {
            // تدرج عمودي
            const t = py / size;
            const base = mix([9, 15, 33], [6, 9, 20], t);
            sr = base[0];
            sg = base[1];
            sb = base[2];

            // هالة فيروزية
            const gx = px - size * 0.72;
            const gy = py - size * 0.25;
            const glow = Math.max(0, 1 - Math.sqrt(gx * gx + gy * gy) / (size * 0.55));
            const c1 = mix([sr, sg, sb], [34, 211, 238], glow * 0.45);
            sr = c1[0];
            sg = c1[1];
            sb = c1[2];

            // هالة بنفسجية
            const vx = px - size * 0.25;
            const vy = py - size * 0.78;
            const glow2 = Math.max(0, 1 - Math.sqrt(vx * vx + vy * vy) / (size * 0.5));
            const c2 = mix([sr, sg, sb], [167, 139, 250], glow2 * 0.4);
            sr = c2[0];
            sg = c2[1];
            sb = c2[2];

            // حلقة الساعة
            const dx = px - center;
            const dy = py - center;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const angle = Math.atan2(dy, dx);
            if (dist <= ringOuter && dist >= ringInner) {
              const ringMix = (Math.sin(angle) + 1) / 2;
              const ring = mix([34, 211, 238], [167, 139, 250], ringMix);
              sr = ring[0];
              sg = ring[1];
              sb = ring[2];
            }

            // عقارب الساعة
            const handW = size * 0.022;
            const inHands = dist < size * 0.2;
            if (inHands) {
              const upHand = Math.abs(dx) < handW && dy <= 0 && dy > -size * 0.2;
              const rightHand = Math.abs(dy) < handW && dx >= 0 && dx < size * 0.16;
              if (upHand || rightHand) {
                sr = 246;
                sg = 250;
                sb = 255;
              }
            }

            // نقطة المركز الذهبية
            if (dist < size * 0.035) {
              sr = 251;
              sg = 191;
              sb = 36;
            }
          }

          const alpha = sa / 255;
          r += sr * alpha;
          g += sg * alpha;
          b += sb * alpha;
          a += sa;
        }
      }
      const total = samples * samples;
      const i = (y * size + x) * 4;
      rgba[i] = Math.round(r / total);
      rgba[i + 1] = Math.round(g / total);
      rgba[i + 2] = Math.round(b / total);
      rgba[i + 3] = Math.round(a / total);
    }
  }
  return encodePng(size, rgba);
}

const targets = [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['maskable-512.png', 512, true],
];

for (const [name, size, maskable] of targets) {
  writeFileSync(join(outDir, name), draw(size, maskable));
  console.log(`created ${name} (${size}x${size})`);
}
