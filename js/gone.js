// What is not on today's road map: highways that are other roads now, roads that are gone, and the numbers routes used to have (see pipeline/old.py).
// A stretch is a highway from its first year to the year the route left it. After that it is only dashes, if its layer is on.
import { D, app, COUNTIES, once, json, num, mi } from './core.js';
import { ints, unstep, pathOf } from './geo.js';
import { fromColumns, build, spots, Net } from './net.js';

const KINDS = { lake: 'Under a lake', base: 'Closed for a base', park: 'In a park', sea: 'Lost to the sea', bridge: 'Bridge that is gone', moved: 'Left when the road was moved', cut: 'Cut off', closed: 'Closed' };
const LOG = p => p && { t: 'NC Roads Annex', href: `http://www.vahighways.com/ncannex/route-log/${p}.html` }, LIST = { t: 'Wikipedia’s list of state highways', href: 'https://en.wikipedia.org/wiki/List_of_state_highways_in_North_Carolina' };
const SURVEY = { t: 'NCDOT’s old county maps', href: 'https://xfer.services.ncdot.gov/imgdot/DOTCountyMaps/historic/' };
export const and = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;
const split = s => s ? s.split('/') : [];

export const olds = () => once('olds', () => Promise.all([json('old.json'), app.main]).then(([d]) => read(d)));
function read(d) {
  const p = fromColumns(d.g), step = k => unstep(ints(d[k])), yr = k => ints(d[k]).map(y => y && y + 1900), all = d.names, n = step('n'), a = step('a'), b = step('b'), from = yr('from'), to = yr('to'), gone = new Map(Object.entries(d.gone).map(([i, g]) => [+i, g]));
  const until = to.map((y, i) => y || (b[i] ? 1936 : a[i] ? 1930 : from[i] - 1)); // with no year on file it is only drawn as a highway as long as a map shows it was one
  const cls = Uint8Array.from(n, j => ({ U: 1, N: 2 })[all[j][0]] ?? 3), net = new Net(build(p, from, cls, new Uint8Array(p.n), [[0, 0], [420, 1100]], until)), marks = [], m = new Float32Array(p.n);
  for (let i = 0; i < p.n; i++) {
    const q = net.points(i); for (let j = 2; j < q.length; j += 2) m[i] += Math.hypot(q[j] - q[j - 2], q[j + 1] - q[j - 1]) / 5280;
    if (cls[i] < 3) for (const s of spots(q, m[i] * 5280)) marks.push({ old: i, n: all[n[i]], c: cls[i], y: from[i], until: until[i], h: 0, x: s[0], y0: s[1], len: s[2] });
  }
  const cuts = [...new Set(until)].sort((a, b) => a - b), kept = {}, passed = t => { let k = 0; while (k < cuts.length && cuts[k] + 1 <= t) k++; return k; };
  const o = D.olds = {
    net, n: [...n].map(j => all[j]), a: [...a].map(j => all[j]), b: [...b].map(j => all[j]), from, to, since: yr('since'), until, m, marks, gone, roads: d.roads, how: [...d.h].map(c => d.how[c]), page: [...ints(d.p)].map(j => d.pages[j]), sr: ints(d.sr), street: [...ints(d.st)].map(j => d.streets[j]), k: ints(d.k),
    more: i => (d.more[i] || []).map(([j, y]) => [all[j], y]), main: d.main.map(c => [...ints(c)].map(j => all[j])), past: d.past.map(([n, first, last, to, page]) => ({ n, first, last, to: to ? to.split(', ') : [], page })), began: d.began,
    passed, live: (i, T) => from[i] < T && T < until[i] + 1,
    ghosts(t, road) { const k = passed(t), c = kept[road]; if (c?.k === k) return c.path; const list = []; for (let i = 0; i < p.n; i++) if (gone.has(i) === road && until[i] + 1 <= t) list.push(net.points(i)); return (kept[road] = { k, path: pathOf(list) }).path; } // the ones that have gone by this year
  };
  D.marks = [...D.marks, ...marks]; return o;
}

// Local roads on the old USGS maps with no road under them today, found by a program (EVIDENCE.md). They come when the map is looked at closely.
// Nobody wrote down when most of them went, so one is a road up to the last map that shows it, or to the year of the lake or the freeway that took its place.
export const lost = () => once('lost', () => Promise.all([json('lost.json'), olds()]).then(([d]) => {
  const p = fromColumns(d.g), first = ints(d.f).map(y => y + 1900), last = ints(d.l).map((n, i) => n + first[i]), kind = [...d.k].map(k => d.kinds[k]), v = ints(d.v), name = c => [...ints(d[c])].map(j => d.names[j]), sort = Uint8Array.from(d.s);
  const until = kind.map((k, i) => k === 'lake' || k === 'cut' ? Math.max(1900 + v[i], last[i]) : last[i]), net = new Net(build(p, first.map(y => Math.max(1931, y - 20)), sort.map(s => s ? 3 : 4), new Uint8Array(p.n), [[0, 0]], until)), m = new Float32Array(p.n);
  for (let i = 0; i < p.n; i++) { const q = net.points(i); for (let j = 2; j < q.length; j += 2) m[i] += Math.hypot(q[j] - q[j - 2], q[j + 1] - q[j - 1]) / 5280; }
  return D.lost = { net, first, last, until, kind, v, what: name('w'), a: name('a'), b: name('b'), k: [...d.c].map(c => c.charCodeAt(0) - 40), sort, m, lane: Uint8Array.from(d.n), shot: [...d.p].map(c => +c && 2020 + +c), live: (i, T) => net.year[i] < T && T < until[i] + 1 };
}));
// what the state's newest aerial photo shows along it, from the same kind of program (EVIDENCE.md)
const nowThere = (lane, y, k) => lane === 2 ? `It’s still there. The state’s aerial photo from ${y} shows a lane along most of it${k === 'base' ? '' : ', private by now'}.` : lane === 1 ? `Part of it may still be there. The state’s aerial photo from ${y} shows some of a lane.` : lane === 0 ? `Nothing of it shows on the state’s aerial photo from ${y}.` : 'The state’s aerial photos leave this spot out.';
const AIR = 'https://services.nconemap.gov/secure/rest/services/Imagery/Orthoimagery_Latest/ImageServer/exportImage';
export function photo(a) { // that photo, with a line drawn over it: a picture of its own, asked for only when somebody wants it
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (let j = 0; j < a.length; j += 2) { x0 = Math.min(x0, a[j]); x1 = Math.max(x1, a[j]); y0 = Math.min(y0, a[j + 1]); y1 = Math.max(y1, a[j + 1]); }
  const w = Math.max(900, Math.min(3600, Math.max((x1 - x0) * 1.2, (y1 - y0) * 1.6))), h = w * .75, run = [0]; for (let j = 2; j < a.length; j += 2) run.push(run.at(-1) + Math.hypot(a[j] - a[j - 2], a[j + 1] - a[j - 1]));
  let j = 1; const half = run.at(-1) / 2; while (j < run.length - 1 && run[j] < half) j++; const u = (half - run[j - 1]) / (run[j] - run[j - 1] || 1), long = (x1 - x0) * 1.2 > w || (y1 - y0) * 1.6 > w, cx = long ? a[j * 2 - 2] + (a[j * 2] - a[j * 2 - 2]) * u : (x0 + x1) / 2, cy = long ? a[j * 2 - 1] + (a[j * 2 + 1] - a[j * 2 - 1]) * u : (y0 + y1) / 2, b = [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2].map(Math.round);
  const at = []; for (let j = 0; j < a.length; j += 2) at.push(`${((a[j] - b[0]) / w * 800).toFixed(1)},${((b[3] - a[j + 1]) / h * 600).toFixed(1)}`); const line = (c, d) => `<polyline points="${at.join(' ')}" fill="none" stroke="${c}" stroke-width="${d}" stroke-linejoin="round"/>`;
  return { src: `${AIR}?bbox=${b.join()}&bboxSR=2264&imageSR=2264&size=800,600&format=jpg&f=image`, over: `<svg viewBox="0 0 800 600" aria-hidden="true"><defs><mask id="air-m" maskUnits="userSpaceOnUse" x="0" y="0" width="800" height="600"><rect width="800" height="600" fill="#fff"/>${line('#000', 26)}</mask></defs><g mask="url(#air-m)">${line('#fff', 36)}${line('#ff3fd0', 32)}</g></svg>` };
}
export function lostWords(i) { // { title, sub, when, what, seen, note }
  const o = D.lost, a = o.a[i], b = o.b[i], w = o.what[i], y = o.until[i], k = o.kind[i], same = a && a === b, sorts = o.sort[i] === 2 ? 'a main road' : o.sort[i] === 1 ? 'a graded road' : 'a dirt road or a farm lane';
  const what = k === 'lake' ? `${w[0].toUpperCase() + w.slice(1)} covered it.` : k === 'cut' ? `${w} was built through here.` : k === 'moved' ? `${w} was moved. Today it runs about ${num(o.v[i])} feet from here.` : k === 'base' ? `This is inside ${w} now, behind the gate.` : k === 'air' ? `This is part of ${w} now.` : k === 'park' ? `This is in ${w} now.` : 'It is not on NCDOT’s road file today, which has every public road and many private ones.';
  return { title: same ? `Old piece of ${a}` : a && b ? `Road between ${a} and ${b}` : a || b ? `Road off ${a || b}` : o.lane[i] === 2 ? 'An old road, now a lane' : 'A road that is gone', sub: `${COUNTIES[o.k[i]]} County, ${mi(o.m[i])}`, when: k === 'lake' || k === 'cut' ? String(y) : '', what, ends: same ? [a] : [a, b].filter(Boolean),
    seen: `On the USGS map${o.last[i] > o.first[i] ? `s of ${o.first[i]} and ${o.last[i]}` : ` of ${o.first[i]}`}, drawn as ${sorts}.`, now: nowThere(o.lane[i], o.shot[i], k), note: 'A program compared the old map with today’s roads, and then looked at the photo. It gets about one in ten wrong.' };
}

// --- the number on a road in a given year: the state's map of 1930 for the years before the big change of 1934, the map of 1936 for a while after it, and then the last one it had ---
const has = (n, y) => { const o = D.olds; if (/Business$/.test(n)) return y >= 1957; const p = o.past.filter(p => p.n === n); if (p.some(p => p.first <= y && p.last >= y)) return true; const b = o.began[n.replace(/ (Alternate|Bypass|Truck|East|West)$/, '')]; return b ? b <= y : !p.length; };
const pick = (a, b, last, y) => { const from = y < 1934 ? a : y < 1941 ? b : '', list = split(from).filter(n => n[0] !== 'U' || y > 1926); return list[0] || (from && !list.length ? '' : has(last, y) ? last : ''); };
export const numberOf = (i, y) => { const o = D.olds; return pick(o.a[i], o.b[i], o.n[i], y); };
export const label = (m, y) => !D.olds || y > 1940 || m.c === 0 ? m.n : m.old !== undefined ? numberOf(m.old, y) : m.i === undefined ? m.n : pick(D.olds.main[0][m.i], D.olds.main[1][m.i], m.n, y);
export const mapped = i => { const o = D.olds; return o && i >= 0 ? [o.main[0][i], o.main[1][i]].map(split) : [[], []]; }; // what a piece of today's highways was in 1930 and 1936

// --- words ---
const nowName = i => { const o = D.olds, s = o.street[i], r = o.sr[i] ? `SR ${o.sr[i]}` : ''; return s && r ? `${s}, ${r}` : s || r || 'a local road'; };
export const title = (i, T) => { const o = D.olds, g = o.gone.get(i), n = o.live(i, T) ? numberOf(i, T - 1) : ''; return n || (g !== undefined ? o.roads[g].name : `Old ${o.n[i]}`); };
export const sign = (i, T) => { const o = D.olds; return (o.live(i, T) && numberOf(i, T - 1)) || o.n[i]; };
export function years(i) { // what is known about a stretch, in order: [year, words, source], with the words that link to the source in braces
  const o = D.olds, a = split(o.a[i]), b = split(o.b[i]), n = o.n[i], out = [], y = o.to[i], src = LOG(o.page[i]), when = o.since[i] ? `${o.since[i]} to ${y}` : String(y), g = o.gone.get(i);
  if (g !== undefined) return [['1930', a], ['1936', b]].flatMap(([k, v], j) => v.length && !(j && a.join() === b.join()) ? [[a.join() === b.join() ? '1930, 1936' : k, `${and(v)}.`]] : []);
  const same = a.join() === b.join(); if (a.length) out.push([same ? '1930, 1936' : '1930', `${and(a)}, on the state’s {county map${same ? 's' : ''}}.`, SURVEY]); if (b.length && !same) out.push(['1936', `${and(b)}, on the state’s {county map}.`, SURVEY]);
  for (const [k, y] of o.more(i)) if (y && !a.includes(k) && !b.includes(k)) out.push([String(y), `${k} leaves it by then.`]);
  const how = o.how[i];
  if (how === 'log') out.push([when, `${n} moves off this road, by the {NC Roads Annex}.`, src]); else if (how === 'built') out.push([when, `${n} has a new road beside it by NCDOT’s dates, so this is about when it left.`]);
  else if (how === 'map') return out; else if (how === 'by') out.push([`By ${y}`, `${n} is gone from it, by the {NC Roads Annex}.`, src]); else if (how === 'past') out.push([when, `The last year of the number ${n}, by the {NC Roads Annex}. The road is named after it.`, src]);
  else out.push(y ? [`About ${y}`, `Its name says it was ${n} once. That is when today’s ${n} beside it was built.`] : ['', `Its name says it was ${n} once. No year turned up for when the highway moved.`]); return out;
}
export const place = i => { const o = D.olds; return `${COUNTIES[o.k[i]]} County`; };
export const today = i => nowName(i);
export const miles = i => { const o = D.olds, g = o.gone.get(i); return g === undefined ? o.m[i] : pieces(g).reduce((s, j) => s + o.m[j], 0); };
export const pieces = g => [...D.olds.gone].filter(([, k]) => k === g).map(([i]) => i);
export const kind = g => KINDS[g.kind] || '';
export const sources = g => (g.s || []).map(([t, href]) => ({ t, href }));

// the old highways that a piece of today's roads was part of: most of its length has to lie on the old line
export function under(net, i) {
  const o = D.olds, p = net.points(i), run = [0], by = new Map(); if (!o) return []; for (let j = 2; j < p.length; j += 2) run.push(run.at(-1) + Math.hypot(p[j] - p[j - 2], p[j + 1] - p[j - 1]));
  for (const u of [.1, .3, .5, .7, .9]) { const want = run.at(-1) * u; let j = 1; while (j < run.length - 1 && run[j] < want) j++; const f = (want - run[j - 1]) / (run[j] - run[j - 1] || 1), x = p[j * 2 - 2] + f * (p[j * 2] - p[j * 2 - 2]), y = p[j * 2 - 1] + f * (p[j * 2 + 1] - p[j * 2 - 1]), met = new Set(); for (const h of o.net.within(x, y, 90, k => !o.gone.has(k))) { const key = `${o.n[h.i]}|${o.to[h.i]}`; if (met.has(key)) continue; met.add(key); const g = by.get(key) || { i: h.i, hits: 0 }; g.hits++; by.set(key, g); } }
  return [...by.values()].filter(g => g.hits >= 3).sort((a, b) => (o.to[b.i] || 9999) - (o.to[a.i] || 9999)).map(g => g.i);
}

// --- numbers that came and went ---
const why = p => p.last === 1934 && p.first < 1932 ? 'In late 1934 the state took its own numbers off the roads that had US numbers, so that no road had two.' : '';
export const about = p => `${p.to.length ? `Most of it became ${and(p.to)}.` : 'It went back to being a local road.'}${why(p) ? ` ${why(p)}` : ''}`;
export const from = p => [LOG(p.page), LIST].filter(Boolean);
export const best = p => p.first <= 1930 && p.last >= 1930 ? 1930 : p.first <= 1936 && p.last >= 1936 ? 1936 : Math.max(p.first, p.last - 1); // the year to show it in: one with a map, if there is one
export function carried(p) { // every piece that carried the number while it was in use: of today's highways, and of the old ones
  const o = D.olds, y = best(p), on = s => split(s).includes(p.n), c = y === 1930 ? 0 : y === 1936 ? 1 : -1, mains = c < 0 ? [] : D.main.y.flatMap((_, i) => on(o.main[c][i]) ? [i] : []), old = o.n.flatMap((n, i) => (c === 0 ? on(o.a[i]) : c === 1 && on(o.b[i])) || (n === p.n && o.to[i] >= p.first && o.to[i] <= p.last + 1) ? [i] : []); return { mains, old };
}
export const search = q => { // “NC 10”, “old us 170”
  const m = q.trim().toLowerCase().match(/^(?:old )?(nc|us|hwy|route|rt|state hwy)? ?-?(\d{1,3})(-1|a)?$/), o = D.olds; if (!m || !o) return []; const old = /^old/i.test(q.trim()), kind = m[1] === 'us' ? 'US' : m[1] === 'nc' || m[1] === 'state hwy' ? 'NC' : '';
  return o.past.flatMap((p, i) => { const [k, d] = p.n.split(' '); if (d !== m[2] + (m[3] || '').toUpperCase() || (kind && k !== kind)) return []; return [{ v: (old ? 112 : 92) - i / 1000, t: `Old ${p.n}`, n: `${p.first} to ${p.last}${p.to.length ? `, now ${and(p.to.slice(0, 3))}` : ''}`, road: p.n, act: { k: 'past', v: i } }]; });
};
// the moves of one of today's routes, for its story
export function moves(road) {
  const o = D.olds; if (!o || road.kind === 'sr' || road.kind === 'i') return []; const by = new Map(), ev = [];
  for (let i = 0; i < o.n.length; i++) { if (o.n[i] !== road.name || o.gone.has(i) || !o.to[i] || !['log', 'built'].includes(o.how[i])) continue; const key = `${o.since[i]} ${o.to[i]} ${o.k[i]}`, g = by.get(key) || { ids: [], m: 0, names: new Map(), i }; g.ids.push(i); g.m += o.m[i]; const s = o.street[i] || (o.sr[i] ? `SR ${o.sr[i]}` : ''); if (s) g.names.set(s, (g.names.get(s) || 0) + o.m[i]); by.set(key, g); }
  for (const g of [...by.values()].filter(g => g.m >= .4).sort((a, b) => b.m - a.m).slice(0, 14)) {
    const i = g.i, names = [...g.names].sort((a, b) => b[1] - a[1]).map(([n]) => n), log = o.how[i] === 'log';
    ev.push({ y: o.to[i], when: o.since[i] ? `${o.since[i]} to ${o.to[i]}` : log ? String(o.to[i]) : `About ${o.to[i]}`, at: [o.k[i]], extra: true, olds: g.ids, box: boxOf(g.ids), t: `${road.name} moves to a new road in ${COUNTIES[o.k[i]]} County. ${mi(g.m)[0].toUpperCase() + mi(g.m).slice(1)} of the old one ${g.m > 1.05 ? 'are' : 'is'} now ${!names.length ? 'a local road' : names.length < 4 ? and(names) : `${names.slice(0, 2).join(', ')} and ${names.length - 2} other roads`}.`, src: log ? LOG(o.page[i]) : undefined });
  }
  o.roads.forEach((r, g) => { const ids = pieces(g); if (ids.length && o.n[ids[0]] === road.name) ev.push({ y: o.to[ids[0]], when: o.since[ids[0]] ? `${o.since[ids[0]]} to ${o.to[ids[0]]}` : String(o.to[ids[0]]), at: [o.k[ids[0]]], extra: true, olds: ids, box: boxOf(ids), t: `${r.t} ${mi(miles(ids[0]))[0].toUpperCase() + mi(miles(ids[0])).slice(1)} of it ${miles(ids[0]) > 1.05 ? 'are' : 'is'} gone.`, src: sources(r)[0] }); });
  const was = new Map(); let sum = 0; for (const i of road.ids) { const a = split(o.main[0][i]); if (!a.length || a.includes(road.name)) continue; const m = D.main.m[i] / 100; sum += m; for (const n of a) was.set(n, (was.get(n) || 0) + m); }
  const top = [...was].sort((a, b) => b[1] - a[1]).filter(([, m]) => m > 2).slice(0, 4); if (top.length) ev.push({ y: 1930, when: '1930', at: [], extra: true, t: `On the state’s survey, roads that are ${road.name} today still have other numbers: ${and(top.map(([n, m]) => `${n} on ${num(m)} miles`))}.`, src: SURVEY });
  return ev;
}
const boxOf = ids => { const b = D.olds.net.box; let r = [1e9, 1e9, -1e9, -1e9]; for (const i of ids) r = [Math.min(r[0], b[i * 4]), Math.min(r[1], b[i * 4 + 1]), Math.max(r[2], b[i * 4 + 2]), Math.max(r[3], b[i * 4 + 3])]; return r; };
export { boxOf };
