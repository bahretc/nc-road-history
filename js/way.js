// The quickest drive between places in any year: which roads were there, how fast each one was, and the way through them.
// The drive panel (drive.js) runs this in the background. The roads are in data/drive.json, made by pipeline/drive.py. EVIDENCE.md says where the speeds come from.
import { ints, unstep } from './geo.js';

const on = (t, y) => { if (y <= t[0][0]) return t[0][1]; for (let i = 1; i < t.length; i++) if (y <= t[i][0]) { const [a, p] = t[i - 1], [b, q] = t[i]; return p + (q - p) * (y - a) / (b - a); } return t.at(-1)[1]; };
// Average speeds on the open road, in miles an hour. 1942 to 1948 are the state's own checks, 1973 is the federal one for its Interstates, and the years around them follow other states and the country.
const FREEWAY = [[1950, 50], [1958, 56], [1965, 61], [1973, 64], [1974, 56], [1986, 59], [1988, 63], [1997, 67], [2026, 69]], FOUR = [[1940, 44], [1950, 48], [1960, 53], [1973, 58], [1974, 53], [1990, 56], [1997, 59], [2026, 61]];
const TWO = [[1921, 23], [1925, 26], [1928, 31], [1934, 36], [1941, 44], [1942, 37], [1943, 37], [1945, 42], [1946, 44], [1948, 45], [1960, 49], [1973, 53], [1974, 50], [1990, 53], [2026, 54]];
const DIRT = [[1921, 15], [1925, 19], [1930, 22], [1936, 25], [1950, 28], [2026, 32]], TOWN = [[1921, 13], [1925, 15], [1935, 20], [1941, 22], [1950, 23], [1960, 26], [1975, 29], [2026, 31]], BENDS = [[1921, .78], [1935, .88], [1950, .95], [1965, 1]];
// How much of each kind of road was paved, from NCDOT's yearly miles. NC 10, the main road across the state, was almost all paved by the end of 1926.
const PAVED = { main: [[1921, .15], [1924, .6], [1926, .95], [1930, 1]], us: [[1921, .12], [1925, .5], [1928, .72], [1930, .8], [1933, .9], [1936, .97], [1941, 1]], nc: [[1921, .05], [1925, .25], [1928, .36], [1930, .3], [1933, .45], [1936, .72], [1941, .85], [1950, .95], [1955, 1]], sr: [[1931, 0], [1936, .05], [1941, .08], [1945, .09], [1950, .33], [1955, .6], [1960, .7], [1970, .9], [1980, .96], [2000, 1]] };
export const FIRST = 1921, NOW = 2026;

export function read(d) { // the file as columns ready to use
  const q = d.q, x = unstep(ints(d.x)), y = unstep(ints(d.y)), u = unstep(ints(d.u)), v = ints(d.v), c = ints(d.c), gx = ints(d.gx), gy = ints(d.gy), n = u.length, off = new Uint32Array(n + 1), char = s => Uint8Array.from(s, k => k.charCodeAt(0) - 40), k = char(d.k), year = s => ints(s).map(k => k && k + 1900);
  for (let i = 0; i < n; i++) { v[i] += u[i]; off[i + 1] = off[i] + c[i] + 2; }
  const xy = new Float32Array(off[n] * 2); for (let i = 0, at = 0, j = 0; i < n; i++) { let px = x[u[i]], py = y[u[i]]; xy[at++] = px * q; xy[at++] = py * q; for (const end = j + c[i]; j < end; j++) { xy[at++] = (px += gx[j]) * q; xy[at++] = (py += gy[j]) * q; } xy[at++] = x[v[i]] * q; xy[at++] = y[v[i]] * q; }
  const names = d.names.map(s => s.split('@')[0]), since = d.names.map(s => +s.split('@')[1] || 0), pick = s => ints(s), a = pick(d.a), b = pick(d.b), us = names.map(s => s.includes('US ')), ten = names.map(s => /\bNC 10\b(?!-)/.test(s)), kind = k.map(k => k % 5), from = year(d.from);
  const [tu, tv, td] = d.tie.map(ints), tie = unstep(tu), other = tie.map((h, i) => h + tv[i]), ends = d.join.flat();
  const g = { n, names, since, x: Float32Array.from(x, k => k * q), y: Float32Array.from(y, k => k * q), u, v, m: Float32Array.from(ints(d.m), k => k / 100), lim: char(d.lim), turn: Float32Array.from(char(d.turn), k => k * 30), town: Float32Array.from(char(d.town), k => k / 9), grown: Float32Array.from(char(d.grown), k => 1920 + k * 5), kind, four: k.map(k => (k / 5 | 0) & 1), hill: k.map(k => k / 10 | 0), from, to: year(d.to), hwy: year(d.hwy), num: pick(d.n), a, b, o: pick(d.o), off, xy };
  g.rank = Uint8Array.from({ length: n }, (_, i) => kind[i] === 0 ? 0 : ten[a[i]] ? 1 : us[b[i]] || (kind[i] === 1 && from[i] < 1941) || (names[g.num[i]].startsWith('US ') && g.to[i]) ? 2 : kind[i] < 3 || g.hwy[i] ? 3 : 4); // for paving: NC 10, other US routes, NC routes, county roads
  g.boat = new Map(Object.entries(d.boat).map(([i, t]) => [+i, t])); for (const i of g.boat.keys()) kind[i] = 9; g.wet = new Set(d.wet); // ferries, with the minutes across by year, and the long bridges, with no way over before they were there
  // who meets whom: the links at each point, then the short ties at interchanges and freeway ends, numbered on after the links
  const U = [...u, ...tie, ...ends.filter((_, i) => !(i & 1))], V = [...v, ...other, ...ends.filter((_, i) => i & 1)], deg = new Uint32Array(x.length + 1); for (let i = 0; i < U.length; i++) { deg[U[i] + 1]++; deg[V[i] + 1]++; } for (let i = 1; i < deg.length; i++) deg[i] += deg[i - 1];
  const fill = deg.slice(), adj = new Uint32Array(U.length * 2); for (let i = 0; i < U.length; i++) { adj[fill[U[i]]++] = i; adj[fill[V[i]]++] = i; }
  g.U = Uint32Array.from(U); g.V = Uint32Array.from(V); g.first = deg; g.adj = adj; g.short = Float32Array.from(td, v => Math.max(.005, v * 100 / 5280 / 30)); return g;
}

// hours to drive each link in a year, and how much of it was paved; 0 hours where there was no road
export function hours(g, y) {
  const t = new Float32Array(g.U.length), dirt = new Float32Array(g.n), late = new Uint8Array(g.n), free = on(FREEWAY, y), four = on(FOUR, y), two = on(TWO, y), rough = on(DIRT, y), street = on(TOWN, y), bend = on(BENDS, y), paved = [1, on(PAVED.main, y), on(PAVED.us, y), on(PAVED.nc, y), on(PAVED.sr, y)];
  for (let i = 0; i < g.n; i++) {
    if (g.kind[i] === 9) { if (y >= g.from[i] && !(g.to[i] && y >= g.to[i])) t[i] = g.boat.get(i).findLast(b => b[0] <= y)[1] / 60; continue; }
    const fast = g.kind[i] === 0 && g.from[i] <= y, k = g.kind[i] || 1, m = g.m[i], lim = g.kind[i] || fast ? g.lim[i] : 50; if ((g.to[i] && y >= g.to[i]) || (g.from[i] > y && g.wet.has(i))) continue;
    if (fast) { t[i] = m / Math.min(free, lim * 1.02); continue; } if (!g.kind[i] && !g.a[i] && !g.b[i] && !g.o[i]) continue; // before it was a freeway, only where an older highway ran on about the same line
    const was = g.hwy[i] && y < g.hwy[i], rank = k > 2 && !was ? 4 : g.rank[i] || (/US/.test(g.names[g.b[i]]) ? 2 : 3), four4 = g.four[i] && g.kind[i], top = four4 && y >= 1950 ? four : two * (rank === 4 ? .94 : 1), all = g.town[i], town = all * Math.max(0, Math.min(1, (y - g.grown[i]) / 10 + 1)), then = town < all * .5; // the part in a town, as towns were that year
    const open = Math.min(top, town > .5 ? 99 : Math.max(lim, was && y < 1960 ? 45 : 0, then && all > .3 ? (k < 3 || was ? 50 : 45) : 0) * (four4 ? 1.03 : .98), 64 * bend / (1 + g.turn[i] / 650)), slow = Math.min(rough * (rank === 4 ? .85 : 1), open), p = y > 2000 && rank === 4 ? .98 : paved[rank];
    const through = Math.min(open, street * (Math.max(20, Math.min(60, lim)) / 35) ** .9), h = (1 - town) * (p / open + (1 - p) / slow) + town / through;
    if (g.from[i] > y && g.kind[i] && town < .5) { late[i] = 1; t[i] = m * 1.08 / Math.min(two * .9, 45) * 1.45; } else t[i] = m * h; dirt[i] = (1 - p) * (1 - town); // in a town there was a street there already
  }
  for (let i = g.n, j = 0; i < t.length; i++, j++) t[i] = j < g.short.length ? g.short[j] : .001; // on and off a freeway
  const c = t.slice(), plain = y < 1960 ? 1.15 : 1, by = on([[1960, 1.12], [1990, 1]], y); for (const i of g.boat.keys()) if (c[i]) c[i] += .35; for (let i = 0; i < g.n; i++) if (g.kind[i] !== 9) c[i] *= late[i] ? 3 : (1 + .5 * dirt[i]) * (g.kind[i] > 2 && !(g.hwy[i] && y < g.hwy[i]) ? plain : g.rank[i] === 3 ? by : 1); return { y, t, c, dirt, late, top: Math.max(free, four, two) }; // c is for choosing the way: a road that is not on file that early is taken only where going around is much longer, and people kept to pavement and numbered roads, US routes above all, and a wait of 20 minutes is counted against a ferry
}

// --- finding where a spot joins the roads ---
const CELL = 12000;
function grid(g) { // the links by square, made once
  const cells = new Map(); for (let i = 0; i < g.n; i++) for (let j = g.off[i], seen = -1; j < g.off[i + 1]; j++) { const x = g.xy[j * 2], y = g.xy[j * 2 + 1], n = j + 1 < g.off[i + 1] ? Math.max(1, Math.ceil(Math.hypot(g.xy[j * 2 + 2] - x, g.xy[j * 2 + 3] - y) / CELL * 2)) : 1; for (let s = 0; s < n; s++) { const c = Math.floor((x + (s ? (g.xy[j * 2 + 2] - x) * s / n : 0)) / CELL) * 4096 + Math.floor((y + (s ? (g.xy[j * 2 + 3] - y) * s / n : 0)) / CELL) + 512; if (c === seen) continue; seen = c; const l = cells.get(c); l ? l.at(-1) !== i && l.push(i) : cells.set(c, [i]); } }
  return cells;
}
export function snap(g, H, x, y, freeway) { // { i: link, f: how far along it, x, y, d: feet away }
  g.cells ||= grid(g); let best = null; const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
  for (let r = 0; r < 14 && !(best && best.d < (r - 1) * CELL); r++) for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
    if (Math.max(Math.abs(a), Math.abs(b)) !== r) continue; for (const i of g.cells.get((cx + a) * 4096 + cy + b + 512) || []) {
      if (!H.t[i] || (g.kind[i] === 0 && !freeway) || g.kind[i] === 9) continue; const extra = H.late[i] ? 2500 : 0; let run = 0;
      for (let j = g.off[i] * 2; j < g.off[i + 1] * 2 - 2; j += 2) { const ax = g.xy[j], ay = g.xy[j + 1], dx = g.xy[j + 2] - ax, dy = g.xy[j + 3] - ay, len = Math.hypot(dx, dy), u = len ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (len * len))) : 0, px = ax + u * dx, py = ay + u * dy, d = Math.hypot(px - x, py - y) + extra; if (!best || d < best.d) best = { i, run: run + u * len, x: px, y: py, d }; run += len; }
      if (best?.i === i) { best.f = run ? best.run / run : 0; }
    } }
  return best;
}

// --- the way itself: a search outward from the start that leans toward the goal ---
let dist, prev, mark, done, turn = 0, heap, key, size;
const up = i => { const n = heap[i], k = key[i]; while (i > 0) { const p = (i - 1) >> 1; if (key[p] <= k) break; heap[i] = heap[p]; key[i] = key[p]; i = p; } heap[i] = n; key[i] = k; };
const put = (n, k) => { if (size === heap.length) { const a = new Uint32Array(size * 2), b = new Float32Array(size * 2); a.set(heap); b.set(key); heap = a; key = b; } heap[size] = n; key[size] = k; up(size++); };
const take = () => { const top = heap[0], n = heap[--size], k = key[size]; let i = 0; for (;;) { let c = i * 2 + 1; if (c >= size) break; if (c + 1 < size && key[c + 1] < key[c]) c++; if (key[c] >= k) break; heap[i] = heap[c]; key[i] = key[c]; i = c; } heap[i] = n; key[i] = k; return top; };
export function leg(g, H, a, b) { // a, b from snap(): { h: hours, parts: [[link, from, to]] } with how far along each link it runs, or null
  const { c, t } = H, N = g.x.length; if (!dist || dist.length < N) { dist = new Float32Array(N); prev = new Int32Array(N); mark = new Uint32Array(N); done = new Uint32Array(N); heap = new Uint32Array(16384); key = new Float32Array(16384); }
  const my = ++turn, per = 1 / (H.top * 5280), guess = n => Math.hypot(g.x[n] - b.x, g.y[n] - b.y) * per * .985; size = 0;
  const reach = (n, d, e) => { if (done[n] === my || (mark[n] === my && dist[n] <= d)) return; mark[n] = my; dist[n] = d; prev[n] = e; put(n, d + guess(n)); };
  let best = a.i === b.i ? Math.abs(a.f - b.f) * c[a.i] : Infinity, end = -1; const u = g.u[b.i], v = g.v[b.i]; reach(g.u[a.i], a.f * c[a.i], -1); reach(g.v[a.i], (1 - a.f) * c[a.i], -2);
  while (size) {
    const k = key[0], n = take(); if (k >= best) break; if (done[n] === my) continue; done[n] = my; const d = dist[n]; // each point once, which keeps it quick whatever the file holds
    if (n === u && d + b.f * c[b.i] < best) { best = d + b.f * c[b.i]; end = 0; } if (n === v && d + (1 - b.f) * c[b.i] < best) { best = d + (1 - b.f) * c[b.i]; end = 1; }
    for (let j = g.first[n]; j < g.first[n + 1]; j++) { const e = g.adj[j], w = c[e]; if (w) reach(g.U[e] === n ? g.V[e] : g.U[e], d + w, e); }
  }
  if (best === Infinity) return null; if (end < 0) return { h: Math.abs(a.f - b.f) * t[a.i], parts: [[a.i, a.f, b.f]] };
  const parts = [[b.i, end ? 1 : 0, b.f]]; let n = end ? v : u, h = 0; while (prev[n] >= 0) { const e = prev[n], back = g.V[e] === n; if (e < g.n) parts.push([e, back ? 0 : 1, back ? 1 : 0]); else h += t[e]; n = back ? g.U[e] : g.V[e]; } parts.push([a.i, a.f, prev[n] === -1 ? 0 : 1]);
  for (const [i, f, q] of parts) h += t[i] * Math.abs(q - f); return { h, parts: parts.reverse().filter(p => p[1] !== p[2]) };
}

const WALK = 20 * 5280; // from a spot to the nearest road in the file, at 20 miles an hour
// the whole trip through a list of spots: [x, y] each
export function trip(g, H, spots) {
  const at = spots.map(([x, y], i) => snap(g, H, x, y, i > 0 && i < spots.length - 1)); if (at.some(a => !a)) return null; let h = 0; const legs = [];
  for (let i = 1; i < at.length; i++) { const l = leg(g, H, at[i - 1], at[i]); if (!l) return null; h += l.h; legs.push(l); }
  const off = [at[0], at.at(-1)].reduce((s, a) => s + (H.late[a.i] ? 0 : a.d), 0); return { h: h + off / WALK, off: off / 5280, legs, at };
}
export function along(g, [i, f, t]) { // the points of part of a link, in the order driven
  const a = g.off[i] * 2, b = g.off[i + 1] * 2, out = [], lo = Math.min(f, t), hi = Math.max(f, t); let whole = 0, run = 0; if (lo === 0 && hi === 1) { for (let j = a; j < b; j += 2) out.push([g.xy[j], g.xy[j + 1]]); return f < t ? out : out.reverse(); }
  for (let j = a + 2; j < b; j += 2) whole += Math.hypot(g.xy[j] - g.xy[j - 2], g.xy[j + 1] - g.xy[j - 1]); const spot = (j, d, len) => { const u = len ? d / len : 0; return [g.xy[j - 2] + (g.xy[j] - g.xy[j - 2]) * u, g.xy[j - 1] + (g.xy[j + 1] - g.xy[j - 1]) * u]; };
  for (let j = a + 2; j < b; j += 2) { const len = Math.hypot(g.xy[j] - g.xy[j - 2], g.xy[j + 1] - g.xy[j - 1]), p = lo * whole, q = hi * whole; if (run + len >= p && run <= q) { if (!out.length) out.push(spot(j, Math.max(0, p - run), len)); out.push(spot(j, Math.min(len, q - run), len)); } run += len; }
  return f < t ? out : out.reverse();
}

// what the road's number was: the state's own numbers on US routes until late 1934, and the map of 1936 for the years after that
export function number(g, i, y) {
  const k = g.kind[i], a = g.names[g.a[i]], b = g.names[g.b[i]], o = g.names[g.o[i]], own = g.names[g.num[i]], n = y < g.since[g.num[i]] ? own.replace(/ (Business|Alternate|Truck)$/, '') : own;
  const old = g.hwy[i] && y < g.hwy[i], us = /^US/.test(n) ? n : ''; if (k === 9) return own;
  if (k === 0) return y >= g.from[i] ? n : (y < 1934 ? a || b || o : y < 1941 ? b || o : o || b) || us; // the road a freeway took the place of
  if (y < 1934) return a || (k < 3 && !b ? n : ''); if (y < 1941) return b || (k === 1 || (k === 2 && (!a || a === n)) ? n : old && !a ? o : ''); return k < 3 || (g.to[i] && y < g.to[i]) ? n : old ? o || b : y < 1950 ? '' : n;
}

export function describe(g, H, r) { // the trip as the panel and the map want it
  const y = H.y, lines = [], guess = [], legs = [], steps = []; let m = 0, dirt = 0, late = 0, free = 0; // guess: 0 a road that was there, 1 one that is not on file that early, 2 a ferry
  for (const [k, l] of r.legs.entries()) { let pts = null, was = -1, run = 0; const from = lines.length;
    for (const p of l.parts) { const [i, f, t] = p, s = Math.abs(t - f), d = g.m[i] * s, n = number(g, i, y), last = steps.at(-1), q = along(g, p), boat = g.kind[i] === 9, sort = boat ? 2 : H.late[i]; m += d; dirt += H.dirt[i] * d; if (H.late[i]) late += d; if (g.kind[i] === 0 && g.from[i] <= y) free += d;
      if (last && last.n === n && last.leg === k) { last.m += d; last.h += H.t[i] * s; } else steps.push({ n, m: d, h: H.t[i] * s, leg: k, at: q[0], boat });
      if (sort !== was) { was = sort; pts = pts ? pts.slice(-2) : []; lines.push(pts); guess.push(was); } for (const v of q) pts.push(v[0], v[1]); run += d; }
    legs.push({ from, to: lines.length, m: run, h: l.h }); }
  return { y, h: r.h, m: m + r.off, dirt, late, free, lines: lines.map(l => Float32Array.from(l)), guess, legs, steps, at: r.at.map(a => [a.x, a.y]) };
}
