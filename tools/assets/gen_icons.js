/* 生成游戏主题图标：favicon / Apple Touch / Web App 图标
 * 设计「裂界之环」：墨蓝底、醒目的金色界环、一道平滑紫色裂隙贯穿中心。
 * 新文件名与旧 favicon 完全分离，避免浏览器继续命中旧图标缓存。 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');
const webPath = (filename) => path.join(PROJECT_ROOT, 'web', filename);

/* ---------- 最小 PNG 编码器（RGBA） ---------- */
const CRC_T = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_T[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
function pngEncode(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8bit RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0; // filter none
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ---------- 设计绘制（64x64 逻辑坐标，4x 超采样抗锯齿） ---------- */
const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
const clamp01 = (v) => Math.max(0, Math.min(1, v));

// 几何：圆角矩形 / 多边形（射线法）/ 线段距离
const inRRect = (x, y, s, r) => {
  if (x < r && y < r) return Math.hypot(x - r, y - r) <= r;
  if (x > s - r && y < r) return Math.hypot(x - (s - r), y - r) <= r;
  if (x < r && y > s - r) return Math.hypot(x - r, y - (s - r)) <= r;
  if (x > s - r && y > s - r) return Math.hypot(x - (s - r), y - (s - r)) <= r;
  return x >= 0 && x <= s && y >= 0 && y <= s;
};
const inPoly = (x, y, pts) => {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
};
const distToSegment = (x, y, x1, y1, x2, y2) => {
  const dx = x2 - x1, dy = y2 - y1;
  const t = clamp01(((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy));
  return Math.hypot(x - (x1 + dx * t), y - (y1 + dy * t));
};

const BG = hex('#20283a');
const GOLD = hex('#c9a25e');
const RIFT = hex('#aa8bd4');
const RING_CX = 32, RING_CY = 32, RING_R = 18.5;
const RIFT_POINTS = [[43, 13.5], [40, 21], [35, 28.5], [29, 35], [24, 42], [20, 50.5]];
const RIFT_SEGS = RIFT_POINTS.slice(0, -1).map((p, i) => [p, RIFT_POINTS[i + 1]]);

const rgba = (rgb, alpha = 1) => [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, alpha];
const minSegDist = (x, y, segs) => Math.min(...segs.map(([[x1, y1], [x2, y2]]) =>
  distToSegment(x, y, x1, y1, x2, y2)));

/* 每像素颜色（0-1 归一化逻辑坐标）。裂隙切开金环，形成一个远看也清楚的主轮廓。 */
function shade(u, v, solidBackground) {
  const x = u * 64, y = v * 64;
  const onTile = inRRect(x - 2, y - 2, 60, 13);
  if (!solidBackground && !onTile) return [0, 0, 0, 0];

  let color = rgba(BG);
  const ringDist = Math.abs(Math.hypot(x - RING_CX, y - RING_CY) - RING_R);
  if (ringDist <= 3.15) color = rgba(GOLD);

  const riftDist = minSegDist(x, y, RIFT_SEGS);
  if (riftDist <= 5.1) color = rgba(BG);
  if (riftDist <= 2.45) color = rgba(RIFT);
  return color;
}

function render(size, solidBackground = false) {
  const SS = 4, buf = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, aa = 0;
      for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
        const u = (px + (sx + 0.5) / SS) / size;
        const v = (py + (sy + 0.5) / SS) / size;
        const [cr, cg, cb, ca] = shade(u, v, solidBackground);
        r += cr * ca; g += cg * ca; b += cb * ca; aa += ca;
      }
      const n = SS * SS;
      const i = (py * size + px) * 4;
      buf[i] = Math.round(255 * (aa ? r / aa : 0));
      buf[i + 1] = Math.round(255 * (aa ? g / aa : 0));
      buf[i + 2] = Math.round(255 * (aa ? b / aa : 0));
      buf[i + 3] = Math.round(255 * aa / n);
    }
  }
  return buf;
}

/* ---------- ICO（PNG 内嵌，16+32+48） ---------- */
function ico(imgs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(imgs.length, 4);
  const dirs = [], blobs = [];
  let off = 6 + 16 * imgs.length;
  for (const { size, buf } of imgs) {
    const d = Buffer.alloc(16);
    d[0] = size >= 256 ? 0 : size; d[1] = size >= 256 ? 0 : size;
    d[2] = 0; d[3] = 0;
    d.writeUInt16LE(1, 4); d.writeUInt16LE(32, 6);
    d.writeUInt32LE(buf.length, 8); d.writeUInt32LE(off, 12);
    dirs.push(d); blobs.push(buf); off += buf.length;
  }
  return Buffer.concat([header, ...dirs, ...blobs]);
}

const out = (n, buf) => fs.writeFileSync(n, buf);
out(webPath('lost-redemption-mark-v3-32.png'), pngEncode(32, 32, render(32)));
out(webPath('lost-redemption-mark-v3-180.png'), pngEncode(180, 180, render(180, true)));
out(webPath('lost-redemption-mark-v3-192.png'), pngEncode(192, 192, render(192, true)));
out(webPath('lost-redemption-mark-v3-512.png'), pngEncode(512, 512, render(512, true)));
out(webPath('lost-redemption-mark-v3.ico'), ico([
  { size: 16, buf: pngEncode(16, 16, render(16)) },
  { size: 32, buf: pngEncode(32, 32, render(32)) },
  { size: 48, buf: pngEncode(48, 48, render(48)) },
]));
fs.writeFileSync(webPath('lost-redemption-mark-v3.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect x="2" y="2" width="60" height="60" rx="13" fill="#20283a"/>
  <circle cx="32" cy="32" r="18.5" fill="none" stroke="#c9a25e" stroke-width="6.3"/>
  <g fill="none" stroke-linejoin="round" stroke-linecap="round">
    <path d="M43 13.5 C40.5 21 37 26 35 28.5 C31.5 32.5 27 37 24 42 C22 45.5 21 48 20 50.5" stroke="#20283a" stroke-width="10.2"/>
    <path d="M43 13.5 C40.5 21 37 26 35 28.5 C31.5 32.5 27 37 24 42 C22 45.5 21 48 20 50.5" stroke="#aa8bd4" stroke-width="4.9"/>
  </g>
</svg>
`);
console.log('done:', [
  'web/lost-redemption-mark-v3.svg', 'web/lost-redemption-mark-v3.ico',
  'web/lost-redemption-mark-v3-32.png', 'web/lost-redemption-mark-v3-180.png',
  'web/lost-redemption-mark-v3-192.png', 'web/lost-redemption-mark-v3-512.png',
].join(', '));
