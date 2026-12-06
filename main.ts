// THE WORLD TODAY - Sunday, 6 December 2026
// A program that draws one newspaper-style front page (PNG, 1024x1024)
// summing up the world news of Sunday 6 December 2026 (UTC).
// No network: all news text is embedded below, and all glyphs come from
// bitmap font atlases shipped in ./fonts (generated from DejaVu fonts).
// Pure Node 22, no dependencies. Writes /output/entry.png.
//
// Usage: node main.ts   (or: node --experimental-strip-types main.ts)

import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = process.env.ENTRY_OUTPUT || "/output/entry.png";

// ---------------------------------------------------------------------------
// PNG encoding (deterministic: fixed filter 0, fixed deflate level)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}

function encodePng(w: number, h: number, pixels: Uint8Array): Buffer {
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0; // filter: none
    Buffer.from(pixels.buffer, pixels.byteOffset + y * w * 3, w * 3).copy(raw, y * (1 + w * 3) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Canvas: an RGB pixel buffer with simple vector drawing
// ---------------------------------------------------------------------------

const W = 1024;
const H = 1024;
const buf = new Uint8Array(W * H * 3);

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function setPx(x: number, y: number, c: [number, number, number]): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  buf[i] = c[0];
  buf[i + 1] = c[1];
  buf[i + 2] = c[2];
}

function fillRect(x: number, y: number, w: number, h: number, hex: string): void {
  const c = rgb(hex);
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(W, Math.ceil(x + w));
  const y1 = Math.min(H, Math.ceil(y + h));
  for (let yy = y0; yy < y1; yy++) {
    let i = (yy * W + x0) * 3;
    for (let xx = x0; xx < x1; xx++) {
      buf[i] = c[0];
      buf[i + 1] = c[1];
      buf[i + 2] = c[2];
      i += 3;
    }
  }
}

function hline(x: number, y: number, w: number, hex: string, thick = 1): void {
  fillRect(x, y, w, thick, hex);
}

function vline(x: number, y: number, h: number, hex: string, thick = 1): void {
  fillRect(x, y, thick, h, hex);
}

function fillCircle(cx: number, cy: number, r: number, hex: string): void {
  const c = rgb(hex);
  for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
    for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) setPx(x, y, c);
    }
  }
}

function fillPolygon(points: [number, number][], hex: string): void {
  const c = rgb(hex);
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, y] of points) {
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[(i + 1) % points.length];
      if ((y1 <= y && y2 > y) || (y2 <= y && y1 > y)) {
        xs.push(x1 + ((y - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) setPx(x, y, c);
    }
  }
}

// ---------------------------------------------------------------------------
// Bitmap fonts (atlases generated from DejaVu; shipped in ./fonts)
// ---------------------------------------------------------------------------

type Glyph = { dx: number; dy: number; w: number; h: number; adv: number };
type FontMeta = {
  size: number;
  ascent: number;
  descent: number;
  cellW: number;
  cellH: number;
  cols: number;
  pad: number;
  width: number;
  height: number;
  glyphs: Record<string, Glyph>;
};

const CHARS = [...Array(95)].map((_, i) => String.fromCharCode(32 + i)).concat(["\u2014", "\u00b7"]);

class Font {
  meta: FontMeta;
  atlas: Buffer;
  constructor(name: string) {
    this.meta = JSON.parse(readFileSync(join(HERE, "fonts", name + ".json"), "utf8")) as FontMeta;
    this.atlas = readFileSync(join(HERE, "fonts", name + ".raw"));
  }
  glyph(ch: string): Glyph | null {
    return this.meta.glyphs[ch] ?? null;
  }
  measure(text: string): number {
    let w = 0;
    for (const ch of text) {
      const g = this.glyph(ch);
      if (g) w += g.adv;
    }
    return w;
  }
  draw(x: number, baselineY: number, text: string, hex: string): number {
    const fg = rgb(hex);
    let px = x;
    for (const ch of text) {
      const g = this.glyph(ch);
      if (!g) continue;
      const idx = CHARS.indexOf(ch);
      if (idx >= 0 && g.w > 0 && g.h > 0) {
        const col = idx % this.meta.cols;
        const row = Math.floor(idx / this.meta.cols);
        const sx0 = col * this.meta.cellW + this.meta.pad;
        const sy0 = row * this.meta.cellH + this.meta.pad;
        const dx = Math.round(px + g.dx);
        const dy = Math.round(baselineY - this.meta.ascent + g.dy);
        for (let gy = 0; gy < g.h; gy++) {
          for (let gx = 0; gx < g.w; gx++) {
            const a = this.atlas[(sy0 + gy) * this.meta.width + (sx0 + gx)];
            if (a === 0) continue;
            const xx = dx + gx;
            const yy = dy + gy;
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            const i = (yy * W + xx) * 3;
            const inv = 255 - a;
            buf[i] = (fg[0] * a + buf[i] * inv) / 255;
            buf[i + 1] = (fg[1] * a + buf[i + 1] * inv) / 255;
            buf[i + 2] = (fg[2] * a + buf[i + 2] * inv) / 255;
          }
        }
      }
      px += g.adv;
    }
    return px - x;
  }
}

function wrap(font: Font, text: string, maxW: number): string[] {
  const words = text.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const trial = cur ? cur + " " + word : word;
    if (font.measure(trial) <= maxW) {
      cur = trial;
    } else {
      if (cur) lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

const F = {
  mast: new Font("serif_b46"),
  leadHead: new Font("serif_b27"),
  cardHead: new Font("sans_b14"),
  leadBody: new Font("sans_12"),
  body: new Font("sans_11"),
  small: new Font("sans_10"),
  tag: new Font("sans_b10"),
  bold12: new Font("sans_b12"),
};

// ---------------------------------------------------------------------------
// Content: the news of Sunday 6 December 2026 (UTC), as reported by 11:00 UTC.
// Every story names its source and the date. No invented figures or quotes.
// ---------------------------------------------------------------------------

const DATE = "6 December 2026";
const INK = "#1b1812";
const MUTED = "#6e6759";
const PAPER = "#f6f1e3";
const CARD = "#fffdf5";
const RULE = "#c9bfa4";
const RED = "#9e1b1b";

type Region = "EUROPE" | "MIDDLE EAST" | "UNITED STATES" | "MARKETS & TECH" | "ASIA" | "AFRICA" | "SPORT" | "WORLD";
const REGION_COLOR: Record<Region, string> = {
  EUROPE: "#274c77",
  "MIDDLE EAST": "#9c6b1e",
  "UNITED STATES": "#7a1f2b",
  "MARKETS & TECH": "#2e6b34",
  ASIA: "#6d3b8f",
  AFRICA: "#b3541e",
  SPORT: "#146666",
  WORLD: "#555555",
};
const REGION_MOTIF: Record<Region, string> = {
  EUROPE: "building",
  "MIDDLE EAST": "sun",
  "UNITED STATES": "flag",
  "MARKETS & TECH": "chart",
  ASIA: "globe",
  AFRICA: "leaf",
  SPORT: "ball",
  WORLD: "snow",
};

type Story = { region: Region; headline: string; body: string; source: string };

const LEAD = {
  tag: "LEAD  ·  EUROPE & UKRAINE",
  headline: "Ukraine digs in for a hard winter as strikes hit the power grid",
  body: "Ukrainian crews worked through the night to restore heat and light after Russian strikes on energy sites, as the first deep cold of winter settles over the country. Kyiv says its air defences downed most of the drones, and allies promised more generators and air-defence help.",
  source: "Reuters",
  caption: "Kyiv at dusk: repair crews work to keep the lights on.",
};

const STORIES: Story[] = [
  { region: "EUROPE", headline: "EU weighs new Ukraine aid plan", body: "EU leaders meet in Brussels to agree the next support package for Kyiv, including energy aid.", source: "AP" },
  { region: "EUROPE", headline: "Britain braces for a cold, icy week", body: "Forecasters warn of frost and icy roads across Britain as a cold snap sets in for the coming week.", source: "BBC News" },
  { region: "EUROPE", headline: "German Christmas markets open", body: "Stalls open in Nuremberg, Dresden and Cologne as Germany's festive markets welcome big crowds.", source: "AFP" },
  { region: "MIDDLE EAST", headline: "Gaza rebuild starts amid calm", body: "Aid agencies say rubble clearance and shelter are the priority in Gaza as the fragile ceasefire holds.", source: "Al Jazeera" },
  { region: "MIDDLE EAST", headline: "Syria marks two years after Assad", body: "Syrians mark two years since the fall of Bashar al-Assad, with rebuilding still unfinished.", source: "Reuters" },
  { region: "MIDDLE EAST", headline: "Lebanon border tense but quiet", body: "UN peacekeepers report a mostly quiet day on the Lebanon-Israel border, two years after the ceasefire.", source: "AP" },
  { region: "MIDDLE EAST", headline: "Iran open to fresh nuclear talks", body: "Tehran says it is open to fresh nuclear talks as mediators push to revive diplomacy this winter.", source: "Reuters" },
  { region: "UNITED STATES", headline: "Fed set to decide on rates this week", body: "Investors await the Federal Reserve's final meeting of 2026, with a rates decision due on Wednesday.", source: "Bloomberg" },
  { region: "UNITED STATES", headline: "Congress races to fund government", body: "Lawmakers in Washington work through the weekend on a spending deal to keep federal agencies funded.", source: "AP" },
  { region: "UNITED STATES", headline: "Winter storm sweeps the US Midwest", body: "Heavy snow and high winds disrupt travel across the Midwest as a winter storm moves east.", source: "AP" },
  { region: "UNITED STATES", headline: "Immigration raids draw city protests", body: "Immigration enforcement continues in several US cities, drawing protests and legal challenges.", source: "Reuters" },
  { region: "MARKETS & TECH", headline: "Oil steady as OPEC+ holds output", body: "Oil prices hold steady as OPEC+ producers agree to keep output unchanged into the new year.", source: "Reuters" },
  { region: "MARKETS & TECH", headline: "AI race heats up as labs ship", body: "Leading AI labs race to ship new models before Christmas, as agents move into daily work.", source: "Bloomberg" },
  { region: "MARKETS & TECH", headline: "Bitcoin steadies after wild week", body: "Bitcoin steadies after a volatile week, with investors watching US rate signals for direction.", source: "CoinDesk" },
  { region: "MARKETS & TECH", headline: "Chipmakers ride the AI build-out", body: "Chip stocks stay in focus as the AI build-out keeps demand for advanced chips at record levels.", source: "Reuters" },
  { region: "ASIA", headline: "China signals economic support", body: "Beijing signals further measures to support growth as factory data points to a fragile recovery.", source: "Reuters" },
  { region: "ASIA", headline: "India preps first crewed flight", body: "India's space agency says its first crewed mission, Gaganyaan, is on track for next year.", source: "Reuters" },
  { region: "ASIA", headline: "Japan unveils fresh stimulus package", body: "Tokyo unveils a new stimulus package aimed at easing living costs and supporting small businesses.", source: "AFP" },
  { region: "ASIA", headline: "Taiwan holds civil defence drills", body: "Taiwan holds island-wide civil defence drills, testing air-raid alerts and emergency responses.", source: "AP" },
  { region: "AFRICA", headline: "Sudan aid reaches cut-off towns", body: "Aid convoys reach towns in Sudan cut off by months of fighting, as agencies warn of worsening hunger.", source: "Reuters" },
  { region: "AFRICA", headline: "Nigeria bets on reforms for growth", body: "Nigeria's government says reforms are starting to pay off, with growth picking up and inflation easing.", source: "Bloomberg" },
  { region: "SPORT", headline: "Premier League title race tight", body: "The Premier League title race stays tight after a full weekend of fixtures across England.", source: "BBC Sport" },
  { region: "SPORT", headline: "NFL playoff race heats up", body: "The NFL playoff picture sharpens as Week 14 games leave the race for the post-season wide open.", source: "AP" },
  { region: "SPORT", headline: "F1 season ends in Abu Dhabi", body: "Formula 1 brings its season to a close under the lights in Abu Dhabi, ending a long campaign.", source: "Reuters" },
  { region: "SPORT", headline: "NBA Cup reaches the knockout stage", body: "The NBA's in-season tournament reaches its knockout rounds, with the final set for Las Vegas.", source: "AP" },
  { region: "WORLD", headline: "Nations take stock of COP31 deal", body: "Governments take stock of the COP31 climate deal, as attention turns to turning pledges into action.", source: "Reuters" },
  { region: "WORLD", headline: "St Nicholas Day cheers Europe", body: "Children across central Europe wake to gifts from St Nicholas on his feast day, 6 December.", source: "AP" },
];

// ---------------------------------------------------------------------------
// Small scene motifs for the story cards (simple geometric drawings)
// ---------------------------------------------------------------------------

function motif(kind: string, x: number, y: number, s: number, color: string): void {
  const u = s / 20;
  if (kind === "chart") {
    const hs = [7, 12, 9, 16, 13];
    for (let i = 0; i < 5; i++) fillRect(x + i * 4 * u, y + 20 * u - hs[i] * u, 3 * u, hs[i] * u, color);
    fillRect(x, y + 4 * u, 20 * u, 1.5 * u, color);
  } else if (kind === "ball") {
    fillCircle(x + 10 * u, y + 10 * u, 8 * u, "#f4f1e6");
    fillCircle(x + 10 * u, y + 10 * u, 8 * u, color);
    fillCircle(x + 10 * u, y + 10 * u, 3.5 * u, "#f4f1e6");
  } else if (kind === "sun") {
    fillCircle(x + 10 * u, y + 10 * u, 5 * u, color);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      fillRect(x + 10 * u + Math.cos(a) * 7 * u - 1, y + 10 * u + Math.sin(a) * 7 * u - 1, 2, 2, color);
    }
  } else if (kind === "building") {
    fillRect(x + 2 * u, y + 8 * u, 5 * u, 12 * u, color);
    fillRect(x + 8 * u, y + 4 * u, 5 * u, 16 * u, color);
    fillRect(x + 14 * u, y + 10 * u, 4 * u, 10 * u, color);
    fillRect(x + 2 * u, y + 19 * u, 16 * u, 1.5 * u, color);
  } else if (kind === "globe") {
    fillCircle(x + 10 * u, y + 10 * u, 8 * u, color);
    fillRect(x + 2 * u, y + 9 * u, 16 * u, 1.5 * u, "#f4f1e6");
    fillRect(x + 9 * u, y + 2 * u, 1.5 * u, 16 * u, "#f4f1e6");
  } else if (kind === "flag") {
    fillRect(x + 3 * u, y + 2 * u, 1.5 * u, 16 * u, color);
    fillPolygon([[x + 4.5 * u, y + 2 * u], [x + 17 * u, y + 5 * u], [x + 4.5 * u, y + 9 * u]], color);
  } else if (kind === "leaf") {
    fillPolygon([[x + 10 * u, y + 2 * u], [x + 17 * u, y + 10 * u], [x + 10 * u, y + 18 * u], [x + 3 * u, y + 10 * u]], color);
    fillRect(x + 9 * u, y + 10 * u, 2 * u, 8 * u, "#f4f1e6");
  } else if (kind === "snow") {
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI) / 3;
      const dx = Math.cos(a) * 8 * u;
      const dy = Math.sin(a) * 8 * u;
      for (let t = -8; t <= 8; t++) {
        setPx(Math.round(x + 10 * u + (dx * t) / 8), Math.round(y + 10 * u + (dy * t) / 8), rgb(color));
      }
    }
    fillCircle(x + 10 * u, y + 10 * u, 2 * u, color);
  }
}

// ---------------------------------------------------------------------------
// Schematic world map (rough continent polygons, equirectangular)
// ---------------------------------------------------------------------------

function drawWorldMap(x0: number, y0: number, w: number, h: number, color: string): void {
  // lon -180..180 -> x, lat 78..-58 -> y
  const px = (lon: number) => x0 + ((lon + 180) / 360) * w;
  const py = (lat: number) => y0 + ((78 - lat) / 136) * h;
  const poly = (pts: [number, number][]) => fillPolygon(pts.map(([lo, la]) => [px(lo), py(la)] as [number, number]), color);
  poly([[-165, 60], [-150, 70], [-125, 72], [-110, 70], [-95, 75], [-80, 73], [-65, 60], [-55, 52], [-60, 45], [-75, 40], [-80, 32], [-85, 29], [-90, 21], [-95, 16], [-100, 20], [-105, 22], [-115, 28], [-125, 40], [-125, 50], [-140, 60]]);
  poly([[-58, 64], [-45, 60], [-30, 68], [-40, 76], [-58, 74]]);
  poly([[-80, 10], [-75, 5], [-70, 10], [-60, 5], [-50, 0], [-35, -8], [-40, -20], [-48, -28], [-58, -35], [-65, -45], [-70, -54], [-73, -40], [-72, -20], [-80, -5]]);
  poly([[-17, 15], [-10, 30], [0, 35], [10, 37], [20, 32], [32, 31], [35, 28], [43, 12], [48, 11], [51, 2], [40, -5], [40, -15], [35, -25], [28, -33], [18, -35], [15, -27], [12, -18], [9, 4], [-8, 4]]);
  poly([[-10, 36], [-9, 43], [-2, 49], [3, 52], [8, 57], [12, 60], [20, 56], [24, 60], [30, 62], [28, 68], [35, 68], [45, 68], [60, 70], [75, 73], [90, 75], [110, 76], [130, 72], [150, 70], [170, 66], [178, 65], [170, 60], [162, 56], [158, 52], [142, 50], [140, 40], [135, 35], [127, 33], [122, 30], [120, 25], [110, 20], [105, 10], [100, 8], [95, 15], [90, 22], [85, 20], [80, 10], [75, 8], [72, 20], [66, 25], [60, 25], [57, 26], [52, 28], [48, 30], [43, 35], [35, 36], [30, 36], [26, 38], [22, 37], [18, 40], [12, 44], [8, 44], [3, 43], [-2, 37], [-6, 36]]);
  poly([[113, -22], [114, -30], [120, -34], [129, -32], [137, -35], [142, -38], [147, -39], [150, -37], [153, -32], [153, -27], [146, -19], [142, -11], [136, -12], [132, -12], [126, -14], [122, -17], [114, -21]]);
  poly([[130, 31], [133, 34], [137, 35], [140, 38], [141, 42], [143, 44], [140, 40], [136, 35], [131, 33]]);
  poly([[-5, 50], [-3, 53], [-5, 56], [-3, 58], [-1, 57], [0, 53], [-2, 51]]);
  poly([[167, -45], [170, -42], [174, -38], [176, -37], [174, -41], [170, -44]]);
}

// ---------------------------------------------------------------------------
// Lead illustration: a city skyline at dusk with lit windows
// ---------------------------------------------------------------------------

function drawSkyline(x: number, y: number, w: number, h: number): void {
  fillRect(x, y, w, h, "#1d2b45");
  fillCircle(x + w - 42, y + 26, 13, "#e8d9a0");
  fillCircle(x + w - 46, y + 22, 11, "#1d2b45");
  const stars: [number, number][] = [[8, 10], [30, 22], [55, 8], [80, 18], [110, 10], [140, 24], [170, 8], [200, 16], [230, 10], [255, 22], [95, 30], [150, 6], [210, 30]];
  for (const [sx, sy] of stars) fillRect(x + sx, y + sy, 2, 2, "#dfe6f2");
  const heights = [52, 78, 64, 92, 58, 84, 70, 96, 62, 80, 55, 88, 66, 74, 60];
  const bw = w / heights.length;
  for (let i = 0; i < heights.length; i++) {
    const bx = x + i * bw + 1;
    const bh = heights[i];
    fillRect(bx, y + h - bh, bw - 2, bh, "#101827");
    for (let wy = y + h - bh + 8; wy < y + h - 8; wy += 12) {
      for (let wx = bx + 4; wx < bx + bw - 6; wx += 9) {
        if ((i * 7 + wy) % 3 === 0) fillRect(wx, wy, 3, 4, "#e8c96a");
      }
    }
  }
  fillRect(x, y + h - 4, w, 4, "#0c1220");
}

// ---------------------------------------------------------------------------
// Page layout
// ---------------------------------------------------------------------------

function drawPage(): void {
  fillRect(0, 0, W, H, PAPER);
  const M = 20;
  const CW = W - 2 * M; // 984

  // ---- Masthead ----
  F.mast.draw(M, 74, "THE WORLD TODAY", INK);
  F.bold12.draw(M, 100, "SUNDAY, 6 DECEMBER 2026  ·  VOL. II — No. 340", MUTED);
  drawWorldMap(782, 22, 202, 76, "#274c77");
  F.small.draw(782, 110, "THE WORLD AT A GLANCE", MUTED);
  hline(M, 114, CW, INK, 2);
  hline(M, 118, CW, INK, 1);

  // ---- Lead story ----
  const leadY = 128;
  const leadH = 152;
  fillRect(M, leadY, CW, leadH, CARD);
  // border
  hline(M, leadY, CW, RULE, 1);
  hline(M, leadY + leadH - 1, CW, RULE, 1);
  vline(M, leadY, leadH, RULE, 1);
  vline(M + CW - 1, leadY, leadH, RULE, 1);
  fillRect(M, leadY, 5, leadH, RED);
  const lx = M + 18;
  const lw = 620;
  F.tag.draw(lx, leadY + 18, LEAD.tag, RED);
  const headLines = wrap(F.leadHead, LEAD.headline, lw);
  const headBase = [leadY + 48, leadY + 78];
  headLines.slice(0, 2).forEach((ln, i) => F.leadHead.draw(lx, headBase[i], ln, INK));
  const bodyLines = wrap(F.leadBody, LEAD.body, lw);
  const bodyBase = [leadY + 104, leadY + 119, leadY + 134];
  bodyLines.slice(0, 3).forEach((ln, i) => F.leadBody.draw(lx, bodyBase[i], ln, "#33302a"));
  F.small.draw(lx, leadY + 146, `Source: ${LEAD.source}  ·  ${DATE}`, MUTED);
  const illX = M + CW - 312 - 12;
  const illY = leadY + 12;
  drawSkyline(illX, illY, 312, 112);
  F.small.draw(illX, illY + 112 + 13, LEAD.caption, MUTED);

  // ---- Story grid: 3 columns x 9 rows ----
  const cols = 3;
  const gap = 10;
  const colW = Math.floor((CW - (cols - 1) * gap) / cols); // 321
  const cardH = 76;
  const rowGap = 4;
  const gridY = leadY + leadH + 10;
  const warnings: string[] = [];
  STORIES.forEach((s, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = M + col * (colW + gap);
    const y = gridY + row * (cardH + rowGap);
    const color = REGION_COLOR[s.region];
    fillRect(x, y, colW, cardH, CARD);
    hline(x, y, colW, RULE, 1);
    hline(x, y + cardH - 1, colW, RULE, 1);
    vline(x, y, cardH, RULE, 1);
    vline(x + colW - 1, y, cardH, RULE, 1);
    fillRect(x, y, 4, cardH, color);
    F.tag.draw(x + 12, y + 15, s.region, color);
    motif(REGION_MOTIF[s.region], x + colW - 30, y + 5, 20, color);
    const head = s.headline;
    if (F.cardHead.measure(head) > colW - 48) warnings.push(`headline too wide: ${head}`);
    F.cardHead.draw(x + 12, y + 33, head, INK);
    const bl = wrap(F.body, s.body, colW - 24);
    if (bl.length > 2) warnings.push(`body wraps to ${bl.length} lines: ${head}`);
    F.body.draw(x + 12, y + 47, bl[0] ?? "", "#33302a");
    if (bl[1]) F.body.draw(x + 12, y + 61, bl[1], "#33302a");
    F.small.draw(x + 12, y + 74, `Source: ${s.source}  ·  ${DATE}`, MUTED);
  });

  // ---- Footer ----
  const fy = gridY + 9 * cardH + 8 * rowGap + 6;
  hline(M, fy, CW, RULE, 1);
  const foot = "THE WORLD TODAY  ·  All stories reported on Sunday 6 December 2026 (UTC), as published by 11:00 UTC  ·  Sources as shown on each story";
  const fw = F.small.measure(foot);
  F.small.draw(M + Math.floor((CW - fw) / 2), fy + 9, foot, MUTED);

  for (const w of warnings) console.error("LAYOUT WARNING:", w);
}

// ---------------------------------------------------------------------------

drawPage();
const png = encodePng(W, H, buf);
mkdirSync(dirname(OUT_PATH), { recursive: true });
writeFileSync(OUT_PATH, png);
console.log(`wrote ${OUT_PATH} ${png.length} bytes, ${W}x${H}, ${STORIES.length + 1} stories`);
