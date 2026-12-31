// “Before the Interstate”: today’s highways as see-through bands over the last map made before they were built.
// before.json says where each scan lies and which one goes with which road; scans.js reads them. The rest of the page draws through S.before.
import { $, $$, el, S, D, app, DESK, CALM, COUNTIES, json, once, say, busy, hear, townNear, boxOf } from './core.js';
import { Net } from './net.js';
import { sheet, scans } from './scans.js';
import { shield } from './shield.js';
import { route } from './stories.js';
import { pick, tidy, chip } from './card.js';

const CLOSE = 165; // feet to a pixel: closer than this the detailed maps, farther out the Army’s small ones of the 1950s
const PAPER = '#ece7d8', main = $('main'), box = $('#side');
let B = null, closed = 0; // B: what is open

// places worth a look: [road, name and year of the map, x and y in state plane feet, feet to a pixel, what the map shows]
export const PLACES = [
  ['NC 147', 'Durham, 1951.', 2031300, 813700, 22, 'Blocks of houses south of the railroad. This is Hayti, the center of Black business in Durham, and the freeway tore out part of it.'],
  ['I-240', 'Asheville, 1943.', 944800, 692100, 24, 'The freeway takes the streets north of the courthouse, runs right by Mission Hospital, and then cuts through Beaucatcher Mountain.'],
  ['I-277', 'Uptown Charlotte, 1967.', 1450300, 542400, 30, 'The loop takes the blocks along 11th and 12th streets on the north side. On the south side it crosses what had been the Brooklyn neighborhood.'],
  ['I-77', 'West of uptown Charlotte, 1967.', 1444986, 544500, 26, 'It goes down the creek bottom between Wesley Heights and uptown.'],
  ['US 52', 'Winston-Salem, 1950.', 1636300, 854500, 26, 'The road goes down through the streets of East Winston and Columbia Heights.'],
  ['I-440', 'Raleigh, 1951.', 2102737, 759430, 28, 'The north side of the Beltline was woods and farms near Lassiter’s Mill.'],
  ['I-40', 'Research Triangle Park, 1951.', 2042938, 780067, 28, 'Before the park there was Nelson, a crossroads in the woods.'],
  ['I-40', 'Pigeon River Gorge, 1942.', 799960, 734466, 26, 'The map shows no road down the river here. The Interstate is cut into the wall of the gorge, around the ridge from Waterville Dam.'],
  ['I-95 Business', 'Fayetteville, 1949.', 2040256, 471630, 24, 'The road cuts across the old streets of Campbellton, between downtown and the Cape Fear River.'],
  ['I-85', 'Gastonia, 1916.', 1347917, 564983, 26, 'Fields and back roads north of town.'],
  ['I-95', 'Micro, 1903.', 2238032, 658546, 28, 'A stop on the railroad, then also called Jerome. The Interstate passes just south of it.'],
  ['I-840', 'Greensboro, 1994.', 1764028, 870356, 26, 'The north side of the loop crosses the end of a lake and a landing strip.']
];

const data = () => once('before', async () => {
  const d = await json('before.json'), g = (c, a, b) => { let s = 0, n = 0; for (let k = 0; k < 6; k++) for (let i = k; i >= 0; i--) s += c[n++] * a ** i * b ** (k - i); return s; };
  const corner = (i, j) => [g(d.grid[0], i / 8 - 5, j / 8 - 1.5), g(d.grid[1], i / 8 - 5, j / 8 - 1.5)], cells = new Map(); // eighths of a degree from 85° W and 33.5° N, on the old survey datum
  const cell = c => { if (!cells.has(c)) { const i = Math.floor(c / 100), j = c % 100, ring = [corner(i, j), corner(i + 1, j), corner(i + 1, j + 1), corner(i, j + 1)], xs = ring.map(p => p[0]), ys = ring.map(p => p[1]); cells.set(c, { c, ring, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }); } return cells.get(c); };
  return { sheets: d.sheets.map(sheet), wide: d.wide.map((s, i) => sheet(s, i + 5000)), base: new Map(d.cells), routes: new Map(Object.entries(d.routes).map(([n, l]) => [n, new Map(l)])), cell, all: d.cells.map(([c]) => cell(c)) };
});
const inside = (r, x, y) => { let hit = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) hit = !hit; return hit; };
const newest = s => Math.max(s.year, s.revised), meets = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
export const open = () => B; export const justClosed = () => performance.now() - closed < 700;

// --- which map goes where, and which roads go on top ---
function choose(road) { // with no road picked: the maps from before the first Interstate in each place
  const d = B.d, own = new Map(), none = new Set(); B.road = road;
  if (road) { for (const [c, i] of d.routes.get(road.name) || []) own.set(c, i); } else for (const [n, l] of d.routes) if (n[0] === 'I') for (const [c, i] of l) if (!own.has(c) || newest(d.sheets[i]) < newest(d.sheets[own.get(c)])) own.set(c, i);
  const M = D.main, year = M.net.year, spot = i => { const p = M.net.points(i), j = (p.length >> 2) * 2; return [p[j], p[j + 1]]; }, at = (x, y) => d.all.find(c => meets(c.box, [x, y, x, y]) && inside(c.ring, x, y))?.c;
  const strong = new Set(road ? road.ids.filter(i => road.kind === 'i' || D.old[i] === '1') : []), ids = [], cls = [], marks = [];
  for (const i of strong) { const c = at(...spot(i)); if (c !== undefined && !own.has(c)) none.add(c); } // the road is already on every detailed map there, so the small one has to do
  M.c.forEach((c, i) => { // the other Interstates, where they are newer than the map shown
    const mine = strong.has(i); if (!mine) { if (c !== 1) return; if (road) { const q = at(...spot(i)), s = q === undefined || none.has(q) ? null : d.sheets[own.get(q) ?? d.base.get(q)]; if (s && year[i] <= newest(s)) return; } }
    ids.push(i); cls.push(mine || !road ? 0 : 1); const b = M.net.box.subarray(i * 4, i * 4 + 4), [x, y0] = spot(i); marks.push({ n: mine ? road.name : M.route[M.r[i]], own: mine, x, y0, len: Math.hypot(b[2] - b[0], b[3] - b[1]) });
  });
  B.own = own; B.none = none; B.ids = ids; B.marks = marks.sort((a, b) => b.own - a.own || b.len - a.len);
  app.map.painter.addNet('band', new Net({ lines: ids.map(i => M.net.points(i)), year: ids.map(() => 1), cls, how: ids.map(() => 0) }));
}
const pickSheet = c => B.none.has(c) ? undefined : B.own.get(c) ?? B.d.base.get(c);

function lists(view) { // the sheets a view needs, farthest back first
  const { d } = B, out = d.wide.filter(s => meets(s.box, view.box)).map(s => ({ sheet: s, box: s.box, rank: 1 })); if (1 / view.k > CLOSE) return out;
  const by = new Map(); for (const c of d.all) { if (!meets(c.box, view.box)) continue; const i = pickSheet(c.c); if (i !== undefined) (by.get(i) || by.set(i, []).get(i)).push(c); }
  for (const [i, cs] of by) { const grow = .8 / view.k, bx = cs.reduce((r, c) => [Math.min(r[0], c.box[0]), Math.min(r[1], c.box[1]), Math.max(r[2], c.box[2]), Math.max(r[3], c.box[3])], [1e9, 1e9, -1e9, -1e9]);
    out.push({ sheet: d.sheets[i], box: bx, rank: 0, path: (L, dot) => { for (const c of cs) { const mx = (c.box[0] + c.box[2]) / 2, my = (c.box[1] + c.box[3]) / 2; c.ring.forEach(([x, y], n) => L[n ? 'lineTo' : 'moveTo'](...dot(x + Math.sign(x - mx) * grow, y + Math.sign(y - my) * grow))); L.closePath(); } } }); }
  return out;
}

// --- opening and closing ---
export async function before(road = null, { spot = null, place = null, push = true, view = true } = {}) {
  busy('Loading the old maps'); let d; try { [d] = await Promise.all([data(), app.main]); } catch { return say('The list of old maps did not load. Try it again.'); } busy('');
  const was = B?.was || { time: S.time, cam: { ...app.map.cam }, moved: app.map.moved, card: S.pick?.road ? S.pick : null };
  if (B) stop(); else { app.clear(); pick(null); }
  if (!B) { S.time = S.end; app.tell(); }
  B ||= { was, d, scans: scans(() => { B && (B.turn++, app.map.ask(app.map.LAND), soon()); }, DESK.matches ? 40 : 14), turn: 0, hide: false }; choose(road);
  S.before = { get key() { return `${B.turn}|${B.road?.name}|${B.hide}`; }, paper: PAPER, paint, band, get marks() { return B.hide ? [] : B.marks; }, tap };
  main.classList.add('before'); $('#before').hidden = false; $('#b-name').replaceChildren(...(road ? [shield(road.name, 1.5), el('span', { textContent: `Before ${road.name}` })] : [el('span', { textContent: 'Before the Interstates' })])); $('#b-ride').hidden = !road; $('#b-full').hidden = !road; roads(); places(); box.scrollTop = 0; box.setAttribute('aria-label', 'The old maps');
  if (push && !history.state?.before) try { history.pushState({ before: 1 }, ''); } catch {}
  for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame); // let the map take its new size
  if (!B) return; if (view) { B.place = null; if (place) look(place); else if (spot) go(spot[0], spot[1], spot[2] || 42); else if (road) { const p = PLACES.find(p => p[0] === road.name); p ? look(p) : go(...first(road), 42); } else app.map.home(700); }
  app.map.ask(); note(); app.link(); if (push) $('#b-name').focus({ preventScroll: true });
}
export function leave(back = true) {
  if (!B) return; stop(); const { was } = B; B.scans.stop(); B = null; S.before = null; closed = performance.now(); clearTimeout(noted); app.map.painter.dropNet('band'); if (S.compare) against(false);
  main.classList.remove('before'); $('#before').hidden = true; box.setAttribute('aria-label', 'Layers and key dates'); busy(''); S.time = was.time; app.tell(); app.map.ask(); if (!back) return;
  app.map.fly({ ...was.cam }, 600); app.map.moved = was.moved; const c = was.card; if (c) requestAnimationFrame(() => pick(c.i >= 0 ? { main: c.i, as: c.road.name, T: was.time } : { road: c.road }, c.spot)); $('#names').focus({ preventScroll: true });
}
export const shut = () => { if (history.state?.before) history.back(); else leave(); };
addEventListener('popstate', () => { if (B && !history.state?.before) leave(); });

// --- drawing, called by the map ---
function paint(L, view) {
  const r = B.ride, on = r && !r.done && r.at(r.pos + r.pace * 2600), ahead = on && { x: on[0], y: on[1] }; let next = null;
  if (ahead) { const dx = ahead.x - view.x, dy = ahead.y - view.y, v = { ...view, box: [view.box[0] + dx, view.box[1] + dy, view.box[2] + dx, view.box[3] + dy] }; next = { list: lists(v), box: v.box }; }
  B.scans.draw(L, lists(view), view, next); const { missing, given, showing } = B.scans.stats; clearTimeout(B.wait);
  if (missing) B.wait = setTimeout(() => { if (B) busy(given ? 'Some of the old maps did not load. Move the map to try again.' : 'Loading the old maps'); }, given ? 0 : 900); else if (showing) busy('');
}
function band(P, cam, px) { // close up, two edges as far apart as the road’s own land, about 300 feet, with the map showing through; from far out, a plain line
  if (B.hide) return; const s = (w, thin, c) => ({ w: [w, thin, 1, 1, 1], c: Array(5).fill(c), fresh: [0, 0, 0, 0], edge: [0, 0, 0, 0], dated: false, grow: false }), blue = [.043, .306, .635, 1], w = Math.max(6, 300 * cam.k), thin = Math.max(3.5, 220 * cam.k);
  if (1 / cam.k > 420) { P.roads(cam, 9999, 'band', s(6.4, 5, [1, 1, 1, .85])); return P.roads(cam, 9999, 'band', s(3.8, 2.6, blue)); }
  P.roads(cam, 9999, 'band', s(w + px * 2, thin + px * 1.4, blue)); P.roads(cam, 9999, 'band', s(w, thin, blue), 0, 'erase'); P.roads(cam, 9999, 'band', s(w, thin, [.043, .306, .635, .22]), 0, 'even');
}

// --- moving around ---
const first = road => { const own = road.ids.filter(i => D.old[i] === '1').sort((a, b) => D.main.m[b] - D.main.m[a])[0] ?? road.ids[0], p = road.net.points(own), j = (p.length >> 2) * 2; return [p[j], p[j + 1]]; };
function go(x, y, ft, ms = 1100) { stop(); app.map.fly({ x, y, k: 1 / ft }, ms); }
function look(p) { go(p[2], p[3], p[4]); B.place = p; }
function tap(x, y, px) { // a tap on a band picks that road
  const near = D.main.net.within(x, y, (px + 150 * app.map.cam.k) / app.map.cam.k, i => B.ids.includes(i))[0]; if (!near) return; const n = D.main.route[D.main.r[near.i]]; if (B.road && (B.road.name === n || D.main.shared[near.i].includes(B.road.name))) return; before(route(n), { push: false, view: false });
}
// the road end to end, as one line from west to east or south to north, so the map can run along it
function thread(road) {
  const { net } = road, left = new Map(road.ids.filter(i => road.kind === 'i' || D.old[i] === '1').map(i => [i, net.points(i)])), b = boxOf(net, [...left.keys()]), wide = b[2] - b[0] > (b[3] - b[1]) * .8, lead = p => wide ? p[0] : p[1];
  let at = null, total = 0; const xy = [], run = []; for (const p of left.values()) for (const e of [[p[0], p[1]], [p.at(-2), p.at(-1)]]) if (!at || lead(e) < lead(at)) at = e;
  while (left.size) {
    let best = null; for (const [i, p] of left) for (const back of [0, 1]) { const e = back ? [p.at(-2), p.at(-1)] : [p[0], p[1]], d = Math.hypot(e[0] - at[0], e[1] - at[1]); if (!best || d < best.d) best = { d, i, p, back }; }
    if (best.d > 40000 && left.size < 4) break; left.delete(best.i); const n = best.p.length / 2; if (best.d < 1500 || !xy.length || best.d > 1500) for (let k = 0; k < n; k++) { const o = (best.back ? n - 1 - k : k) * 2, x = best.p[o], y = best.p[o + 1], q = xy.at(-1), step = q ? Math.hypot(x - q[0], y - q[1]) : 0; if (q && !step) continue; total += k === 0 && step > 1500 ? 0 : step; xy.push([x, y]); run.push(total); }
    at = xy.at(-1);
  }
  const find = s => { let lo = 0, hi = run.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; run[m] < s ? lo = m + 1 : hi = m; } return lo; };
  return { total, xy, run, at: s => { const i = Math.max(1, find(Math.max(0, Math.min(total, s)))), f = run[i] > run[i - 1] ? (s - run[i - 1]) / (run[i] - run[i - 1]) : 1, a = xy[i - 1], b = xy[i]; return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; } };
}
function ride() {
  if (B.ride) return stop(); const m = app.map, t = B.road.line ||= thread(B.road), ft = Math.max(16, Math.min(90, m.feet())); let d = 1e12, pos = 0; t.xy.forEach((p, i) => { const q = Math.hypot(p[0] - m.cam.x, p[1] - m.cam.y); if (q < d) { d = q; pos = t.run[i]; } }); if (pos > t.total * .985) pos = 0;
  const r = B.ride = { ...t, pos, pace: 0, done: false }; button(); const [x, y] = t.at(pos), way = Math.hypot(x - m.cam.x, y - m.cam.y) / ft; m.fly({ x, y, k: 1 / ft }, CALM.matches ? 0 : Math.min(1500, 300 + way)); const start = performance.now() + (CALM.matches ? 0 : Math.min(1500, 300 + way)) + 250; let last = 0;
  const step = now => { if (B?.ride !== r) return; if (now > start) { const dt = Math.min(60, last ? now - last : 16), k = m.cam.k; last = now; r.pace = Math.min(.1 / k, r.pace + .00006 * dt / k); r.pos += r.pace * dt; // a tenth of a pixel a millisecond
      const p = t.at(Math.min(t.total, r.pos)), e = 1 - Math.exp(-dt / 420), dx = p[0] - m.cam.x, dy = p[1] - m.cam.y; if (Math.hypot(dx, dy) * k > 900) m.go(p[0], p[1]); else m.go(m.cam.x + dx * e, m.cam.y + dy * e); if (r.pos >= t.total && Math.hypot(dx, dy) * k < 3) { r.done = true; return stop(); } soon(); } requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
export function stop() { if (!B?.ride) return; B.ride = null; button(); }
function button() { const b = $('#b-ride'); b.querySelector('path').setAttribute('d', B.ride ? 'M6 4.5h4.5v15H6zM13.5 4.5H18v15h-4.5z' : 'M7 4.5v15l13-7.5z'); b.querySelector('span').textContent = B.ride ? 'Stop' : 'Follow it'; }

// --- the words: what year the map in the middle is, and what year the road ---
let noted = 0, spoke = ''; const soon = () => { if (!noted) noted = setTimeout(note, 220); };
function note() {
  clearTimeout(noted); noted = 0; if (!B) return; const m = app.map, { x, y } = m.cam, ft = m.feet(), c = B.d.all.find(c => meets(c.box, [x, y, x, y]) && inside(c.ring, x, y)), i = c && ft <= CLOSE ? pickSheet(c.c) : undefined, s = i === undefined ? B.d.wide.find(s => inside(s.ring, x, y)) : B.d.sheets[i], r = B.road, year = s ? newest(s) : 1954;
  const near = r && ft <= CLOSE ? r.net.within(x, y, Math.min(...m.size) * .6 * ft, k => (r.set ||= new Set(r.ids)).has(k))[0] : null, t = townNear(x, y, 60000), built = near && (r.net.how[near.i] < 2 ? `Today’s road here dates from ${r.net.year[near.i]}.` : 'NCDOT’s file has no date for the road here.'), place = `${t ? `Near ${t.n}. ` : ''}`;
  const from = s && (s.revised ? `The map is from ${s.year}, brought up to ${s.revised}.` : `The map is from ${s.year}.`); let text;
  if (ft > CLOSE) text = r ? `Today’s ${r.name} over the Army’s maps of the 1950s. Come closer for the detailed map from before it was built.` : 'Today’s Interstates over the Army’s maps of the 1950s. Pick a road, or come closer, for the detailed maps from before they were built.';
  else if (B.place && Math.hypot(B.place[2] - x, B.place[3] - y) < ft * 130) text = `${B.place[1]} ${B.place[5]} ${built || ''}`;
  else if (i === undefined) text = `${place}${near ? 'The road is already on every detailed map of this spot, so this is the Army’s small one' : 'This is the Army’s small map'}, from ${year}. ${built || ''}`; else text = `${place}${from} ${built || ''}`;
  $('#b-year').textContent = ft > CLOSE ? '1950s' : year; $('#b-text').textContent = tidy(text.trim()); if (S.compare) { $('#split .l').textContent = ft > CLOSE ? '1950s' : year; $('#split .r').textContent = S.end - 1; } if (text !== spoke && !B.ride) { spoke = text; hear(text); }
}
function roads() { const list = [...B.d.routes.keys()].filter(n => n[0] === 'I' && n !== 'I-95 Business').sort((a, b) => a.localeCompare(b, 'en', { numeric: true })), more = ['NC 147', 'US 52', 'US 421', 'NC 540'].filter(n => B.d.routes.has(n)); $('#b-roads').replaceChildren(...[...list, ...more].map(n => { const b = chip(n, () => before(route(n), { push: false })); if (n === B.road?.name) b.setAttribute('aria-current', 'true'); return b; })); const row = $('#b-roads'), on = row.querySelector('[aria-current]'); if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - row.clientWidth / 2 + on.offsetWidth / 2; }
function places() { $('#b-list').replaceChildren(...PLACES.map(p => { const b = el('button', { type: 'button' }, shield(p[0], 1.15), el('span', {}, el('b', { textContent: p[1] }), ` ${tidy(p[5])}`)); b.addEventListener('click', () => { p[0] === B.road?.name ? look(p) : before(route(p[0]), { push: false, place: p }); if (!DESK.matches) box.scrollTo({ top: 0, behavior: CALM.matches ? 'auto' : 'smooth' }); }); return el('li', {}, b); })); }
function against(on) { S.compare = on; $('#split').hidden = !on; $('#b-now').setAttribute('aria-pressed', on); app.divide(.5); app.map.ask(); if (B) note(); }

$('#b-back').addEventListener('click', () => shut()); $('#b-ride').addEventListener('click', ride); $('#b-full').addEventListener('click', () => { const r = B.road; leave(false); if (history.state?.before) history.replaceState({ story: 1 }, ''); app.tale(r); }); // one press of Back closes the story
$('#b-hide').addEventListener('click', e => { B.hide = !B.hide; e.currentTarget.textContent = B.hide ? 'Show road' : 'Hide road'; app.map.ask(); }); $('#b-now').addEventListener('click', () => against(!S.compare));
for (const e of ['pointerdown', 'wheel']) $('#names').addEventListener(e, () => stop(), { passive: true }); // your hand on it stops the ride
export const moved = () => { if (B) soon(); };
export const state = () => B && { ...B.scans.stats, riding: !!B.ride }; // for the tests
