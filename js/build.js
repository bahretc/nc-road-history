// The heavy work of getting data ready: unpacking 80,000 miles of road, sorting out names, tinting the relief. It runs in the background (worker.js),
// so the page keeps answering while it goes on. A browser that can't do that runs the same code on the page.
import { ints, unstep } from './geo.js';
import { build, fromColumns, fromLines } from './net.js';

const read = b => JSON.parse(new TextDecoder().decode(b)), digits = (s, f) => Uint8Array.from(s, c => f(c.charCodeAt(0) - 48));

async function square(tables, bit, s) {
  const j = new Uint8Array(tables.length + bit.length - 2); j.set(tables); j.set(bit.subarray(2), tables.length); const im = await createImageBitmap(new Blob([j], { type: 'image/jpeg' })), step = 512 / Math.round(s); if (step < 64) return im;
  const w = im.width, h = im.height, c = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, w, h), b = d.data, p = new Uint32Array(b.buffer), lum = i => b[i * 4] + b[i * 4 + 1] + b[i * 4 + 2]; let hits = 0;
  const pass = (len, lines, a, q) => { for (let e = 0; e <= lines; e += step) {
    const up = e > 4 ? e - 5 : e + 8, dn = e + 5 < lines ? e + 5 : e - 8, bad = new Set();
    for (let r = Math.max(0, e - 3); r < Math.min(lines, e + 4); r++) { let more = 0, sum = 0, n = 0, pale = 0; for (let t = 2; t < len; t += 4) { const u = lum(up * q + t * a), v = lum(dn * q + t * a), y = lum(r * q + t * a); if (y > 708) pale++; if (Math.abs(u - v) > 30 || u + v > 1400) continue; n++; sum += y - (u + v) / 2; if (y - (u + v) / 2 > 20) more++; } if (sum > n * 24 && more > n * .8 && (n > len * .09 || (n > len / 60 && pale > len * .235))) bad.add(r); }
    for (const r of bad) { let k = 1; while (k < 6 && (bad.has(r - k) || r - k < 0) && (bad.has(r + k) || r + k >= lines)) k++; const from = r - k >= 0 && !bad.has(r - k) ? r - k : r + k; if (from >= lines) continue; hits++; for (let t = 0; t < len; t++) p[r * q + t * a] = p[from * q + t * a]; }
  } };
  pass(w, h, 1, w); pass(h, w, w, 1); if (!hits) return im; g.putImageData(d, 0, 0); im.close(); return createImageBitmap(c);
  }

export const tasks = {
  // the main roads from far out, out of start.json, so there is something to see at once
  first: d => build(fromColumns(d), unstep(ints(d.t)), digits(d.h, h => h & 3), digits(d.h, h => h > 3 ? 3 : 0), [[0, 0]]),
  far: b => { const d = read(b), net = build(fromColumns(d), unstep(ints(d.t)), digits(d.h, h => h & 1 ? 4 : 3), digits(d.h, h => h > 1 ? 3 : 0), [[0, 0]]); delete net.xy; delete net.off; delete net.box; net.levels[0].road = null; return net; },

  main(b) { // Interstate, US and NC routes in full
    const d = read(b), net = build(fromLines(d.g), d.y, d.c.map(c => c - 1), d.h), marks = [], dist = (p, j) => Math.hypot(p[j] - p[j - 2], p[j + 1] - p[j - 1]); delete d.g;
    d.c.forEach((c, i) => { // places for route markers: the middle of each run, then the quarters, and so on
      const [kind, n, tail] = d.route[d.r[i]].replace('I-', 'I ').split(' '); if (tail && !/^[EW]$/.test(tail)) return;
      const p = net.xy.subarray(net.off[i] * 2, net.off[i + 1] * 2), len = d.m[i] * 52.8, name = `${kind === 'I' ? 'I-' : kind + ' '}${n}${tail || ''}`; let whole = 0; const run = [0]; for (let j = 2; j < p.length; j += 2) run.push(whole += dist(p, j));
      for (let parts = 2; len / parts > 2600 || parts === 2; parts *= 2) for (let q = 1; q < parts; q += 2) {
        const want = whole * q / parts; let j = 1; while (j < run.length - 1 && run[j] < want) j++;
        const f = (want - run[j - 1]) / (run[j] - run[j - 1] || 1), a = (j - 1) * 2, b = j * 2;
        marks.push({ n: name, c: c - 1, y: d.y[i], h: +d.h[i], x: p[a] + f * (p[b] - p[a]), y0: p[a + 1] + f * (p[b + 1] - p[a + 1]), len: len / parts * 2 });
      }
    });
    marks.sort((a, b) => a.c - b.c || b.len - a.len); delete net.xy; return { ...d, net, marks };
  },

  back(b) { // the secondary roads in full: `h` is the way the year is known, plus 4 where unpaved
    const d = read(b), p = fromColumns(d), h = digits(d.h, h => h), net = build(p, unstep(ints(d.t)), h.map(h => h > 3 ? 4 : 3), h.map(h => h & 3), [[0, 0]]), m = new Float32Array(p.n), more = ints(d.m), { xy, off } = net;
    for (let i = 0; i < p.n; i++) { let s = 0; for (let j = off[i] * 2 + 2, end = off[i + 1] * 2; j < end; j += 2) s += Math.hypot(xy[j] - xy[j - 2], xy[j + 1] - xy[j - 1]); m[i] = Math.round(s / 52.8) + more[i]; }
    delete net.xy; return { net, h, m }; // the pieces hold the same points
  },

  names(b) { // number, county (from 1) and name of each piece of roads2.json; names are numbered from 1, and 0 is no name
    const d = read(b), num = Uint32Array.from(unstep(ints(d.r))), k = Uint8Array.from(unstep(ints(d.k))), code = ints(d.n), n = new Uint32Array(num.length), last = new Map(); let seen = 0;
    for (let i = 0; i < n.length; i++) { const c = code[i], road = num[i] * 1000 + k[i], v = c === 0 ? last.get(road) : c === 1 ? ++seen : c === 2 ? 0 : seen - (c - 3); n[i] = v; last.set(road, v); }
    return { s: '\n' + d.s, num, k, n };
  },

  // a row of squares of an old map. The file keeps the picture tables apart, so they are put back in front of each. Some scans have thin white lines along the edges of their squares,
  // which are filled from the rows beside them; that is judged only where both sides show the same flat tint, so ink is never taken for damage.
  squares: (tables, bits, s) => Promise.all(bits.map(b => square(tables, b, s).catch(() => null))),

  async relief(blob, land, dark) { // a gray picture where 128 is flat ground, tinted to the land color; `dark` and the numbers come from what looks right
    const im = await createImageBitmap(blob), w = im.width, h = im.height, c = typeof OffscreenCanvas === 'undefined' ? Object.assign(document.createElement('canvas'), { width: w, height: h }) : new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(im, 0, 0); im.close(); const d = x.getImageData(0, 0, w, h), p = new Uint32Array(d.data.buffer), lut = new Uint32Array(256);
    for (let v = 0; v < 256; v++) { const t = (v - 128) / 128, [r, g, b] = land.map(a => Math.round(t < 0 ? a * (1 + t * (dark ? .95 : .62)) : a + (255 - a) * t * (dark ? .16 : .8))); lut[v] = (255 << 24 | b << 16 | g << 8 | r) >>> 0; }
    for (let i = 0; i < p.length; i++) p[i] = lut[p[i] & 255]; x.putImageData(d, 0, 0); return createImageBitmap(c);
  }
};
