// A set of roads in memory: their points, and the short straight pieces the graphics chip draws, in up to three levels of detail.
// The big sets are put together in the background (build.js) and handed over whole; small ones, such as one route, are made on the spot.
import { unpack, ints } from './geo.js';

export const STRIDE = 24, CHUNK = 2048;
export const GAPS = [[0, 0], [420, 1100], [1800, 4500]]; // from this many feet to a pixel, points closer than so many feet to the last one are skipped

// points from lines packed one by one, or from points copied out of another set
export function fromLines(lines) {
  const n = lines.length, off = new Uint32Array(n + 1); let room = 0, at = 0; for (const s of lines) room += s.length; const xy = new Float32Array(room);
  for (let i = 0; i < n; i++) { if (typeof lines[i] === 'string') at = unpack(lines[i], 20, xy, at); else { xy.set(lines[i], at); at += lines[i].length; } off[i + 1] = at / 2; }
  return { n, xy: xy.slice(0, at), off };
}
// points from five columns (see columns() in pipeline/common.py)
export function fromColumns(d) {
  const c = ints(d.c), a = ints(d.a), b = ints(d.b), x = ints(d.x), y = ints(d.y), n = c.length, off = new Uint32Array(n + 1), xy = new Float32Array((x.length + n) * 2); let ex = 0, ey = 0, j = 0, at = 0;
  for (let i = 0; i < n; i++) {
    xy[at++] = (ex += a[i]) * d.q; xy[at++] = (ey += b[i]) * d.q;
    for (const end = j + c[i]; j < end; j++) { xy[at++] = (ex += x[j]) * d.q; xy[at++] = (ey += y[j]) * d.q; }
    off[i + 1] = at / 2;
  }
  return { n, xy, off };
}

function boxes({ n, xy, off }) {
  const box = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let j = off[i] * 2, end = off[i + 1] * 2; j < end; j += 2) { const x = xy[j], y = xy[j + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    box[i * 4] = x0; box[i * 4 + 1] = y0; box[i * 4 + 2] = x1; box[i * 4 + 3] = y1;
  }
  return box;
}

// skip points closer than `gap` feet to the last one kept; the ends always stay
function pieces({ n, xy, off, year, cls, how, until }, gap, whose) {
  const max = off[n], buf = new ArrayBuffer(max * STRIDE), f = new Float32Array(buf), h = new Uint16Array(buf), b = new Uint8Array(buf), road = whose ? new Uint32Array(max) : null, g2 = gap * gap;
  let k = 0;
  for (let i = 0; i < n; i++) {
    const s = off[i], e = off[i + 1] - 1; let whole = 0, done = 0, run = 0, px = xy[s * 2], py = xy[s * 2 + 1];
    for (let j = s + 1; j <= e; j++) { const dx = xy[j * 2] - xy[j * 2 - 2], dy = xy[j * 2 + 1] - xy[j * 2 - 1]; whole += Math.sqrt(dx * dx + dy * dy); }
    for (let j = s + 1; j <= e; j++) {
      const x = xy[j * 2], y = xy[j * 2 + 1], dx = x - xy[j * 2 - 2], dy = y - xy[j * 2 - 1]; run += Math.sqrt(dx * dx + dy * dy);
      if (j < e && (x - px) ** 2 + (y - py) ** 2 < g2) continue;
      const o = k * 6, o2 = k * 12, o4 = k * 24;
      f[o] = px; f[o + 1] = py; f[o + 2] = x; f[o + 3] = y; h[o2 + 8] = year[i]; b[o4 + 18] = Math.round(done / whole * 255); b[o4 + 19] = Math.round(run / whole * 255); b[o4 + 20] = cls[i]; b[o4 + 21] = how[i]; if (until) h[o2 + 11] = until[i];
      if (road) road[k] = i; k++; done = run; px = x; py = y;
    }
  }
  const boxes = [];
  for (let c = 0; c < k; c += CHUNK) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let j = c, end = Math.min(k, c + CHUNK); j < end; j++) { const o = j * 6; x0 = Math.min(x0, f[o], f[o + 2]); x1 = Math.max(x1, f[o], f[o + 2]); y0 = Math.min(y0, f[o + 1], f[o + 3]); y1 = Math.max(y1, f[o + 1], f[o + 3]); }
    boxes.push([x0, y0, x1, y1]);
  }
  const bytes = buf.slice(0, k * STRIDE); return { n: k, f: new Float32Array(bytes), bytes, road: road && road.slice(0, k), boxes };
}

// everything about a set, as plain columns that can cross from the background to the page. `until`: the year a road is gone again, or 0
export function build(points, year, cls, how, gaps = GAPS, until = null) {
  const d = { ...points, year: Uint16Array.from(year), cls: Uint8Array.from(cls), how: Uint8Array.from(how), until: until && Uint16Array.from(until) }; d.box = boxes(d);
  d.levels = gaps.map(([from, gap]) => ({ from, ...pieces(d, gap, !gap) })); return d;
}

// places for route markers on a line: the middle, then the quarters, and so on, each with the room around it
export function spots(p, len, least = 2600) {
  const out = [], run = [0]; let whole = 0; for (let j = 2; j < p.length; j += 2) run.push(whole += Math.hypot(p[j] - p[j - 2], p[j + 1] - p[j - 1]));
  for (let parts = 2; len / parts > least || parts === 2; parts *= 2) for (let q = 1; q < parts; q += 2) {
    const want = whole * q / parts; let j = 1; while (j < run.length - 1 && run[j] < want) j++;
    const f = (want - run[j - 1]) / (run[j] - run[j - 1] || 1), a = (j - 1) * 2, b = j * 2; out.push([p[a] + f * (p[b] - p[a]), p[a + 1] + f * (p[b + 1] - p[a + 1]), len / parts * 2]);
  }
  return out;
}

export class Net {
  constructor(d) { Object.assign(this, d.lines ? build(fromLines(d.lines), d.year, d.cls, d.how, GAPS, d.until) : d); }
  points(i) { // x, y, x, y, … of one line, put back together from its pieces
    if (this.xy) return this.xy.subarray(this.off[i] * 2, this.off[i + 1] * 2);
    const { f } = this.levels[0], a = this.off[i] - i, n = this.off[i + 1] - this.off[i], p = new Float32Array(n * 2); p[0] = f[a * 6]; p[1] = f[a * 6 + 1]; for (let k = 1; k < n; k++) { const o = (a + k - 1) * 6; p[k * 2] = f[o + 2]; p[k * 2 + 1] = f[o + 3]; } return p;
  }

  // every road within reach of a spot, nearest first: [{ i, d, x, y }], with the closest point on it
  within(x, y, reach, ok) {
    const { f, road, boxes, n } = this.levels[0], best = new Map();
    boxes.forEach((b, c) => {
      if (x < b[0] - reach || x > b[2] + reach || y < b[1] - reach || y > b[3] + reach) return;
      for (let j = c * CHUNK, end = Math.min(n, j + CHUNK); j < end; j++) {
        const o = j * 6, ax = f[o], ay = f[o + 1], dx = f[o + 2] - ax, dy = f[o + 3] - ay, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        const px = ax + u * dx, py = ay + u * dy, d = Math.hypot(px - x, py - y), i = road[j], was = best.get(i);
        if (d < reach && (was ? d < was.d : ok(i))) best.set(i, { i, d, x: px, y: py });
      }
    });
    return [...best.values()].sort((a, b) => a.d - b.d);
  }
}
