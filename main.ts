// News-image 3 December 2026, v2: a dense illustrated front page of the day's world
// news, drawn from scratch by this program and written to /output/entry.png.
//
// The picture is built pixel by pixel in memory: a small PNG writer (own CRC32,
// zlib from the standard library), a 5x7 bitmap face drawn at several sizes, and
// a newspaper layout with six region blocks holding thirty sourced stories from
// Thursday 3 December 2026. No network, no files read, no clock, no randomness:
// every run writes the same bytes.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

const W = 1024;
const H = 1024;

// ---- colours (paper, ink, accents) ----
const PAPER: RGB = [247, 242, 231];
const INK: RGB = [28, 36, 64];
const NAVY: RGB = [22, 33, 62];
const RED: RGB = [179, 39, 30];
const GOLD: RGB = [201, 150, 46];
const FAINT: RGB = [107, 107, 102];
const HAIR: RGB = [203, 196, 178];
const WHITE: RGB = [255, 255, 255];

type RGB = [number, number, number];

// ---- CRC32 (table built once, polynomial 0xedb88320) ----
const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table.push(c >>> 0);
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---- PNG writer: 8-bit RGB, filter 0, one IDAT ----
function pngChunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 0);
  return Buffer.concat([head, data, tail]);
}

function encodePng(pixels: Uint8Array, width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    const at = y * (1 + width * 3);
    raw[at] = 0; // filter: none
    raw.set(pixels.subarray(y * width * 3, (y + 1) * width * 3), at + 1);
  }
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw, { level: 9 })), pngChunk('IEND', Buffer.alloc(0))]);
}

// ---- framebuffer and drawing primitives ----
const px = new Uint8Array(W * H * 3);
for (let i = 0; i < W * H; i++) {
  px[i * 3] = PAPER[0];
  px[i * 3 + 1] = PAPER[1];
  px[i * 3 + 2] = PAPER[2];
}

function dot(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = c[0];
  px[i + 1] = c[1];
  px[i + 2] = c[2];
}

function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  for (let yy = Math.max(0, y); yy < Math.min(H, y + h); yy++) {
    for (let xx = Math.max(0, x); xx < Math.min(W, x + w); xx++) dot(xx, yy, c);
  }
}

function hline(x0: number, x1: number, y: number, c: RGB): void {
  for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) dot(x, y, c);
}

function vline(x: number, y0: number, y1: number, c: RGB): void {
  for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) dot(x, y, c);
}

function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    dot(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

function circle(cx: number, cy: number, r: number, c: RGB): void {
  let x = 0;
  let y = r;
  let d = 3 - 2 * r;
  const plot = (pxx: number, pyy: number): void => {
    dot(cx + pxx, cy + pyy, c);
    dot(cx - pxx, cy + pyy, c);
    dot(cx + pxx, cy - pyy, c);
    dot(cx - pxx, cy - pyy, c);
    dot(cx + pyy, cy + pxx, c);
    dot(cx - pyy, cy + pxx, c);
    dot(cx + pyy, cy - pxx, c);
    dot(cx - pyy, cy - pxx, c);
  };
  while (y >= x) {
    plot(x, y);
    x++;
    if (d > 0) {
      y--;
      d += 4 * (x - y) + 10;
    } else {
      d += 4 * x + 6;
    }
  }
}

function disc(cx: number, cy: number, r: number, c: RGB): void {
  for (let y = -r; y <= r; y++) {
    const half = Math.floor(Math.sqrt(r * r - y * y));
    for (let x = -half; x <= half; x++) dot(cx + x, cy + y, c);
  }
}

// ---- 5x7 bitmap face: each glyph is 7 rows of 5 cells ('#' = ink) ----
const FONT: Record<string, string[]> = {
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.####', '#....', '#....', '#....', '#....', '#....', '.####'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.###.'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '##.##', '#...#'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  '0': ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  '1': ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  '2': ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  '3': ['####.', '....#', '....#', '.###.', '....#', '....#', '####.'],
  '4': ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  '5': ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  '6': ['.###.', '#....', '#....', '####.', '#...#', '#...#', '.###.'],
  '7': ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  '8': ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  '9': ['.###.', '#...#', '#...#', '.####', '....#', '....#', '.###.'],
  ' ': ['.....', '.....', '.....', '.....', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  ',': ['.....', '.....', '.....', '.....', '.##..', '.##..', '.#...'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  ';': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.#...'],
  "'": ['..#..', '..#..', '.#...', '.....', '.....', '.....', '.....'],
  '"': ['.#.#.', '.#.#.', '.....', '.....', '.....', '.....', '.....'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '/': ['....#', '....#', '...#.', '..#..', '.#...', '#....', '#....'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  '%': ['#...#', '#..#.', '...#.', '..#..', '.#...', '#..#.', '#...#'],
  $: ['..#..', '.####', '#.#.#', '.###.', '..#.#', '####.', '..#..'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
};

function glyph(ch: string): string[] {
  return FONT[ch] ?? FONT['?']!;
}

function textWidth(text: string, scale: number): number {
  return text.length * 6 * scale - scale;
}

function drawText(x: number, y: number, text: string, scale: number, c: RGB): void {
  let cx = x;
  for (const ch of text) {
    const g = glyph(ch);
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r]![col] === '#') rect(cx + col * scale, y + r * scale, scale, scale, c);
      }
    }
    cx += 6 * scale;
  }
}

function drawTextCentered(cx: number, y: number, text: string, scale: number, c: RGB): void {
  drawText(cx - Math.floor(textWidth(text, scale) / 2), y, text, scale, c);
}

// Greedy word wrap into lines no wider than maxW pixels.
function wrap(text: string, maxW: number, scale: number): string[] {
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur === '' ? w : `${cur} ${w}`;
    if (textWidth(next, scale) <= maxW) {
      cur = next;
    } else {
      if (cur !== '') lines.push(cur);
      cur = w;
    }
  }
  if (cur !== '') lines.push(cur);
  return lines;
}

// ---- tiny pictograms, drawn in an 18x18 cell at (x, y) ----
function icon(kind: string, x: number, y: number, c: RGB): void {
  const cx = x + 9;
  const cy = y + 9;
  if (kind === 'burst') {
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      line(cx, cy, Math.round(cx + 8 * Math.cos(a)), Math.round(cy + 8 * Math.sin(a)), c);
    }
    disc(cx, cy, 2, c);
  } else if (kind === 'wave') {
    for (const yy of [y + 4, y + 9, y + 14]) {
      line(x + 1, yy, x + 6, yy - 2, c);
      line(x + 6, yy - 2, x + 11, yy, c);
      line(x + 11, yy, x + 16, yy - 2, c);
    }
  } else if (kind === 'chip') {
    rect(x + 4, y + 4, 10, 10, c);
    rect(x + 7, y + 7, 4, 4, PAPER);
    hline(x + 1, x + 3, y + 7, c);
    hline(x + 1, x + 3, y + 11, c);
    hline(x + 15, x + 17, y + 7, c);
    hline(x + 15, x + 17, y + 11, c);
    vline(x + 7, y + 1, y + 3, c);
    vline(x + 11, y + 1, y + 3, c);
    vline(x + 7, y + 15, y + 17, c);
    vline(x + 11, y + 15, y + 17, c);
  } else if (kind === 'coin') {
    circle(cx, cy, 8, c);
    drawText(cx - 3, cy - 3, '$', 1, c);
  } else if (kind === 'doc') {
    rect(x + 4, y + 2, 10, 14, c);
    hline(x + 6, x + 12, y + 6, PAPER);
    hline(x + 6, x + 12, y + 9, PAPER);
    hline(x + 6, x + 10, y + 12, PAPER);
  } else if (kind === 'flame') {
    line(cx, y + 1, cx - 5, y + 12, c);
    line(cx, y + 1, cx + 5, y + 12, c);
    line(cx - 5, y + 12, cx + 5, y + 12, c);
    disc(cx, y + 13, 2, c);
  } else if (kind === 'chart') {
    rect(x + 2, y + 11, 4, 6, c);
    rect(x + 7, y + 7, 4, 10, c);
    rect(x + 12, y + 3, 4, 14, c);
  } else {
    // globe (default): ring, meridian, equator
    circle(cx, cy, 8, c);
    vline(cx, cy - 8, cy + 8, c);
    hline(cx - 8, cx + 8, cy, c);
  }
}

// ---- the day's stories: 30, grouped by region ----
type Story = { head: string; src: string; icon: string };
type Region = { name: string; color: RGB; stories: Story[] };

const REGIONS: Region[] = [
  {
    name: 'EUROPE + UKRAINE',
    color: [31, 78, 121],
    stories: [
      { head: 'KYIV MALL STRIKE: 6 DEAD, 53 HURT', src: 'REUTERS', icon: 'burst' },
      { head: 'GERMANY SUMMONS RUSSIAN ENVOY', src: 'REUTERS', icon: 'globe' },
      { head: 'EU TIGHTENS VISAS FOR RUSSIANS', src: 'EU', icon: 'doc' },
      { head: 'RUSSIA SUMMONS UK, FRENCH ENVOYS', src: 'REUTERS', icon: 'globe' },
      { head: 'DENMARK-FRANCE INK NUCLEAR PACT', src: 'AFP', icon: 'globe' },
      { head: 'RUBIO: WAR MAY SPREAD TO NATO', src: 'AP', icon: 'burst' },
    ],
  },
  {
    name: 'MIDDLE EAST',
    color: [138, 90, 0],
    stories: [
      { head: 'TANKER HITS MINE IN HORMUZ', src: 'REUTERS', icon: 'wave' },
      { head: 'US CUTS UBL DOLLAR ACCESS', src: 'REUTERS', icon: 'coin' },
      { head: 'HOUTHI DEBRIS HITS RIYADH', src: 'AP', icon: 'burst' },
      { head: 'STORMS FLOOD 20,000 GAZA TENTS', src: 'REUTERS', icon: 'wave' },
      { head: 'EISENKOT COMEBACK VS NETANYAHU', src: 'AP', icon: 'doc' },
    ],
  },
  {
    name: 'ASIA-PACIFIC',
    color: [46, 107, 52],
    stories: [
      { head: 'JAPAN SCRAMBLES ON CHINA JETS', src: 'REUTERS', icon: 'burst' },
      { head: 'KIM ENDS STATE VISIT TO CHINA', src: 'XINHUA', icon: 'globe' },
      { head: 'NVIDIA CHIEF GRILLED BY SENATE', src: 'CNBC', icon: 'chip' },
      { head: 'CHINA UNVEILS STEALTH JET', src: 'SCMP', icon: 'burst' },
      { head: 'NEPAL DECLARES 4,000 FLOOD DEAD', src: 'AP', icon: 'wave' },
      { head: 'WEST PAPUA UNREST: 37+ DEAD', src: 'AP', icon: 'burst' },
    ],
  },
  {
    name: 'AMERICAS',
    color: [122, 46, 109],
    stories: [
      { head: 'COURT DOUBTS AR-15 BAN', src: 'AP', icon: 'doc' },
      { head: 'SENATE VOTES EPSTEIN FILES OUT', src: 'AP', icon: 'doc' },
      { head: 'TRUMP DEFINES ULTRA-PROCESSED FOOD', src: 'AP', icon: 'doc' },
      { head: 'NSA URGES POST-QUANTUM SWITCH', src: 'AP', icon: 'chip' },
      { head: 'CANADA MISSES 2030 CLIMATE GOAL', src: 'AP', icon: 'flame' },
    ],
  },
  {
    name: 'AFRICA',
    color: [179, 84, 30],
    stories: [
      { head: 'UAE LEAVES SUDAN PEACE GROUP', src: 'AP', icon: 'globe' },
      { head: 'UN WARNS FAMINE IN SUDAN REGION', src: 'UN', icon: 'flame' },
      { head: 'DRONE HITS UN HOUSE IN DARFUR', src: 'AP', icon: 'burst' },
      { head: "GAMBIA'S BARROW SEEKS 3RD TERM", src: 'AP', icon: 'doc' },
    ],
  },
  {
    name: 'MARKETS + CLIMATE',
    color: [55, 71, 79],
    stories: [
      { head: 'BITCOIN CRASHES 10% TO $52,000', src: 'COINDESK', icon: 'coin' },
      { head: 'CYBER STOCKS SOAR; NVIDIA -3%', src: 'AP', icon: 'chart' },
      { head: 'NOVEMBER HOTTEST EVER: +2.05C', src: 'COPERNICUS', icon: 'flame' },
      { head: 'EUROPA CLIPPER FLIES BY EARTH', src: 'NASA', icon: 'globe' },
    ],
  },
];

// ---- layout ----
const MARGIN = 24;
const GAP = 16;
const BLOCK_W = 314;
const BLOCK_H = 392;
const ROW_Y = [134, 542];
const COL_X = [24, 354, 684];

function drawMasthead(): void {
  rect(0, 0, W, 116, NAVY);
  // small globe, left
  circle(70, 58, 34, GOLD);
  vline(70, 24, 92, GOLD);
  hline(36, 104, 58, GOLD);
  line(46, 34, 94, 82, GOLD);
  line(94, 34, 46, 82, GOLD);
  // small starburst, right
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    line(954, 58, Math.round(954 + 26 * Math.cos(a)), Math.round(58 + 26 * Math.sin(a)), GOLD);
  }
  disc(954, 58, 5, GOLD);
  drawTextCentered(512, 22, 'THURSDAY 3 DECEMBER 2026', 5, WHITE);
  drawTextCentered(512, 74, 'THE WORLD IN ONE DAY - 30 STORIES, 6 CONTINENTS', 2, GOLD);
  rect(0, 116, W, 5, RED);
}

function drawBlock(bx: number, by: number, region: Region): void {
  rect(bx, by, BLOCK_W, 32, region.color);
  drawText(bx + 12, by + 9, region.name, 2, WHITE);
  const count = `${region.stories.length} STORIES`;
  drawText(bx + BLOCK_W - 12 - textWidth(count, 1), by + 12, count, 1, WHITE);
  // Centre the stories vertically inside the block: measure each story's
  // height first (headline lines + source line), then lay them out from a
  // centred start so no block ends in dead space.
  const laid = region.stories.map((s) => {
    const lines = wrap(s.head, BLOCK_W - 38 - 14, 2).slice(0, 3);
    return { story: s, lines, height: lines.length * 16 + 12 };
  });
  const contentH = BLOCK_H - 32 - 12;
  const totalH = laid.reduce((sum, l) => sum + l.height, 0) + (laid.length - 1) * 14;
  let sy = by + 32 + 6 + Math.max(0, Math.floor((contentH - totalH) / 2));
  laid.forEach((l, i) => {
    icon(l.story.icon, bx + 10, sy + 2, region.color);
    l.lines.forEach((ln, li) => drawText(bx + 38, sy + li * 16, ln, 2, INK));
    drawText(bx + 38, sy + l.lines.length * 16 + 2, l.story.src, 1, RED);
    if (i < laid.length - 1) hline(bx + 12, bx + BLOCK_W - 12, sy + l.height + 3, HAIR);
    sy += l.height + 14;
  });
}

function drawFooter(): void {
  rect(0, 948, W, 64, NAVY);
  drawTextCentered(512, 962, '30 STORIES FROM 6 CONTINENTS - ALL 3 DECEMBER 2026', 2, WHITE);
  drawTextCentered(512, 990, 'SOURCES: REUTERS / AP / BBC / AFP / XINHUA / CNBC / SCMP / COINDESK / COPERNICUS / NASA / UN', 1, GOLD);
}

// ---- build and write ----
drawMasthead();
REGIONS.forEach((r, i) => {
  const row = Math.floor(i / 3);
  const col = i % 3;
  drawBlock(COL_X[col]!, ROW_Y[row]!, r);
});
drawFooter();

const png = encodePng(px, W, H);
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'entry.png'), png);
console.log(`wrote entry.png ${png.length} bytes, ${W}x${H}`);
