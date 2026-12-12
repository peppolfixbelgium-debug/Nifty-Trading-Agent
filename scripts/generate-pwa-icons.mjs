// Generates the PWA PNG icons from the candlestick-N mark at build time.
// The repository is pushed as UTF-8 text only, so binary icons cannot be
// committed through that path; instead this dependency-free script draws the
// same mark as public/logo.svg and encodes real PNGs (192/512 any + maskable,
// 180 apple-touch) into public/icons/ before Vite copies public/ into dist/.
// Chrome installability requires PNG icons of at least 144px; we ship 192+512.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i++) crc = CRC_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

export function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

const lerp = (a, b, t) => a + (b - a) * t;
const mix = (c1, c2, t) => c1.map((v, i) => lerp(v, c2[i], t));
const BG_A = [13, 22, 38]; // #0d1626 midnight
const BG_B = [10, 46, 42]; // #0a2e2a deep teal
const MARK_A = [45, 212, 191]; // #2dd4bf
const MARK_B = [52, 211, 153]; // #34d399
const MARK_C = [16, 185, 129]; // #10b981
const WICK_L = [94, 234, 212];
const WICK_R = [110, 231, 183];

function markColour(x, y) {
  const t = Math.min(1, Math.max(0, (x / 64 + (1 - y / 64)) / 2));
  return t < 0.55 ? mix(MARK_A, MARK_B, t / 0.55) : mix(MARK_B, MARK_C, (t - 0.55) / 0.45);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.min(1, Math.max(0, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function inRoundedRect(x, y, rx, ry, w, h, r) {
  if (x < rx || x > rx + w || y < ry || y > ry + h) return false;
  const cx = Math.min(Math.max(x, rx + r), rx + w - r);
  const cy = Math.min(Math.max(y, ry + r), ry + h - r);
  return Math.hypot(x - cx, y - cy) <= r || (x >= rx + r && x <= rx + w - r) || (y >= ry + r && y <= ry + h - r);
}

// One sample in 64x64 logo coordinates. maskable: full-bleed background and
// the mark scaled into the central safe zone so platform masks never crop it.
function sample(x, y, maskable) {
  if (maskable) {
    x = 32 + (x - 32) / 0.78;
    y = 32 + (y - 32) / 0.78;
  }
  const insideBg = maskable ? true : inRoundedRect(x, y, 1, 1, 62, 62, 14);
  if (!insideBg) return [0, 0, 0, 0];
  let colour = mix(BG_A, BG_B, Math.min(1, Math.max(0, (x + y) / 128)));
  // Wicks
  if (distToSegment(x, y, 17, 13, 17, 19) <= 1.5 || distToSegment(x, y, 17, 45, 17, 51) <= 1.5) colour = WICK_L;
  if (distToSegment(x, y, 47, 13, 47, 19) <= 1.5 || distToSegment(x, y, 47, 45, 47, 51) <= 1.5) colour = WICK_R;
  // Candle bodies (the uprights of the N)
  if (inRoundedRect(x, y, 12.5, 19, 9, 26, 2.5) || inRoundedRect(x, y, 42.5, 19, 9, 26, 2.5)) colour = markColour(x, y);
  // Pulse diagonal
  if (distToSegment(x, y, 17, 20, 47, 44) <= 3.25) colour = markColour(x, y);
  // Rising dot
  if (Math.hypot(x - 47, y - 14.5) <= 3.2) colour = MARK_B;
  return [...colour, 255];
}

export function drawIconPng(size, { maskable = false } = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  const SS = 3; // 3x3 supersampling for clean edges
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const x = ((px + (sx + 0.5) / SS) / size) * 64;
        const y = ((py + (sy + 0.5) / SS) / size) * 64;
        const [sr, sg, sb, sa] = sample(x, y, maskable);
        r += sr * (sa / 255); g += sg * (sa / 255); b += sb * (sa / 255); a += sa;
      }
      const n = SS * SS, alpha = a / n, premult = alpha > 0 ? 255 / alpha : 0;
      const i = (py * size + px) * 4;
      rgba[i] = Math.round((r / n) * premult);
      rgba[i + 1] = Math.round((g / n) * premult);
      rgba[i + 2] = Math.round((b / n) * premult);
      rgba[i + 3] = Math.round(alpha);
    }
  }
  return encodePng(size, rgba);
}

export const ICON_FILES = [
  { file: "icon-192.png", size: 192, maskable: false },
  { file: "icon-512.png", size: 512, maskable: false },
  { file: "maskable-192.png", size: 192, maskable: true },
  { file: "maskable-512.png", size: 512, maskable: true },
  { file: "apple-touch-icon.png", size: 180, maskable: true }
];

export function generateIcons(outDir) {
  mkdirSync(outDir, { recursive: true });
  for (const icon of ICON_FILES) writeFileSync(join(outDir, icon.file), drawIconPng(icon.size, icon));
  return ICON_FILES.map(icon => icon.file);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const outDir = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");
  const written = generateIcons(outDir);
  console.log(`PWA icons generated: ${written.join(", ")} -> ${outDir}`);
}
