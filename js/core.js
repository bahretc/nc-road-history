// What the rest of the page shares: the year and layers in use, the loaded data, and small helpers.
import { unpack, unstep, ints } from './geo.js';
import { Net } from './net.js';

export const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
export const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
export const DESK = matchMedia('(min-width: 900px) and (min-height: 561px)'), CALM = matchMedia('(prefers-reduced-motion: reduce)');
export const num = n => Math.round(n).toLocaleString('en-US'), mi = n => `${n < 1 ? n.toFixed(2) : n.toFixed(1)} ${n === 1 ? 'mile' : 'miles'}`;
export const plural = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
export const FIRST = 1665, TAKEOVER = 1931, END = 2027, LAST = 2036; // END is the end of 2026, today on this map; the slider runs on to 2035 with what NCDOT plans to build
export const COUNTIES = 'Alamance,Alexander,Alleghany,Anson,Ashe,Avery,Beaufort,Bertie,Bladen,Brunswick,Buncombe,Burke,Cabarrus,Caldwell,Camden,Carteret,Caswell,Catawba,Chatham,Cherokee,Chowan,Clay,Cleveland,Columbus,Craven,Cumberland,Currituck,Dare,Davidson,Davie,Duplin,Durham,Edgecombe,Forsyth,Franklin,Gaston,Gates,Graham,Granville,Greene,Guilford,Halifax,Harnett,Haywood,Henderson,Hertford,Hoke,Hyde,Iredell,Jackson,Johnston,Jones,Lee,Lenoir,Lincoln,Macon,Madison,Martin,McDowell,Mecklenburg,Mitchell,Montgomery,Moore,Nash,New Hanover,Northampton,Onslow,Orange,Pamlico,Pasquotank,Pender,Perquimans,Person,Pitt,Polk,Randolph,Richmond,Robeson,Rockingham,Rowan,Rutherford,Sampson,Scotland,Stanly,Stokes,Surry,Swain,Transylvania,Tyrrell,Union,Vance,Wake,Warren,Washington,Watauga,Wayne,Wilkes,Wilson,Yadkin,Yancey'.split(',');

// `time` runs on past the slider's whole years: 1958 on the slider is the end of 1958, or 1959.0 here
export const S = { time: END, end: END, playing: false, speed: 1, compare: false, split: .5, pick: null, focus: null, on: { i: true, us: true, nc: true, sr: true, undated: true, plan: false, rail: true, bridges: false, towns: true, homes: false, people: false, counties: true, relief: true, trails: false, plans: true, loose: true, gone: true, former: false, ferries: true, signs: true } };
export const D = {};  // the data, as it arrives
export const app = {}; // what main.js hands to the other parts: map, set, play, panel, link, tell
export const year = () => Math.min(LAST - 1, Math.max(FIRST, Math.ceil(S.time - 1.0001)));
export const hear = t => { $('#hear').textContent = t; };
export const busy = t => { $('#busy').textContent = t || ''; };
let said = 0; export const say = (t, ms = 3500) => { busy(t); hear(t); const my = ++said; setTimeout(() => { if (my === said) busy(''); }, ms); };
export const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

// --- loading ---
const pause = ms => new Promise(r => setTimeout(r, ms));
// A file. A try that goes quiet for 12 seconds is dropped and a failed one is made again, five more times or as soon as the signal is back.
export async function pull(name, seen) {
  for (let n = 0; ; n++) {
    const stop = new AbortController(), hush = () => setTimeout(() => stop.abort(), 12000); let quiet = hush();
    try {
      const r = await fetch(`data/${name}`, { signal: stop.signal }); if (!r.ok) throw Object.assign(Error(`${name} ${r.status}`), { no: r.status < 500 });
      const d = r.body.getReader(), parts = []; let got = 0; for (let p; !(p = await d.read()).done;) { clearTimeout(quiet); quiet = hush(); parts.push(p.value); seen?.(got += p.value.length); } return new Blob(parts);
    } catch (e) {
      if (e.no || (n > 4 && navigator.onLine !== false)) throw e;
      if (navigator.onLine === false) { busy('No signal. The rest will load when it is back.'); await new Promise(r => addEventListener('online', r, { once: true })); busy(''); n = 0; } else await pause(400 * 2 ** n);
    } finally { clearTimeout(quiet); }
  }
}
export const json = async name => JSON.parse(await (await pull(name)).text());

// Heavy jobs go to the background (worker.js). If the browser won't have it, they run here.
let hand = null, count = 0, off = 0; const jobs = new Map();
export const here = (job, args) => import('./build.js').then(m => m.tasks[job](...args));
function helper() {
  if (hand === null) try {
    hand = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    hand.onmessage = ({ data: { id, out, error } }) => { const j = jobs.get(id); jobs.delete(id); error ? j.no(Error(error)) : j.ok(out); if (!jobs.size) off = setTimeout(() => { if (jobs.size || !hand) return; hand.terminate(); hand = null; }, 6000); }; // with nothing left to do it gives its memory back
    hand.onerror = e => { e.preventDefault?.(); hand.terminate(); hand = false; for (const j of jobs.values()) here(j.job, j.args).then(j.ok, j.no); jobs.clear(); };
  } catch { hand = false; }
  return hand;
}
export const work = (job, ...args) => new Promise((ok, no) => { clearTimeout(off); const h = helper(); if (!h) return here(job, args).then(ok, no); jobs.set(++count, { ok, no, job, args }); h.postMessage({ id: count, job, args }); });
export const made = (name, job, seen) => pull(name, seen).then(b => b.arrayBuffer()).then(b => work(job, b));

// files that wait until something needs them; a failed one can be asked for again
const kept = new Map(), done = new Map();
export const once = (key, make) => { if (!kept.has(key)) { const p = make().then(d => { done.set(key, d); return d; }); kept.set(key, p); p.catch(() => kept.delete(key)); } return kept.get(key); };
export const later = (name, make = d => d) => once(name, () => json(name).then(make));
export const loaded = key => done.get(key);

export const points = (s, q) => { const a = []; unpack(s, q, a); return a; };
export const homes = () => later('homes.json', d => { app.map.painter.addDots('homes', points(d.g, 40), [...d.y].map(c => c.charCodeAt(0) - 40 + 1939)); app.map.ask(); return d; });
export const bridges = () => later('bridges.json', d => { d.xy = points(d.g, 20); d.year = unstep(d.y); return d; });
export const showBridges = () => bridges().then(d => { if (!app.map.painter.dots.has('bridges')) app.map.painter.addDots('bridges', d.xy, d.year); app.map.ask(); });
export const back = () => once('back', () => made('roads2.json', 'back').then(d => { D.back = { net: new Net(d.net), y: d.net.year, h: d.h, m: d.m }; app.map.painter.addNet('back', D.back.net); app.map.ask(); return D.back; })); // the secondary roads in full, for looking closely or tapping one
export const names = () => once('names.json', () => Promise.all([made('names.json', 'names'), back()]).then(([d, b]) => { d.s = d.s.split('\n'); d.m = b.m; return d; })); // number, county, name and miles (x 100) of each piece of roads2.json
export const trails = () => later('trails.json', d => { for (const t of d.trails) t.xy = t.g.map(g => points(g, t.rough ? 100 : 20)); d.on = d.on.map(o => new Map(Object.entries(o).map(([i, n]) => [+i, d.trails[n]]))); D.trails = d.trails; app.map.ask(); return d; }); // old trails and wagon roads, and the pieces of road that still run on them
export const rivers = () => later('rivers.json', d => { d.list.forEach(r => { r.xy = points(r[2], 20); }); d.wide = d.wide.map(g => points(g, 20)); D.rivers = d; app.map.land({}, 20); app.map.ask(); return d; }); // for looking closely: what the old ferries crossed
export const ferries = () => later('ferries.json', d => { // every ferry, running and gone: f.live at a time t on the slider, and f.seen from so many feet to a pixel
  d.list.forEach((f, i) => {
    f.i = i; f.xy = points(f.g, 20); const a = f.xy, run = [0]; for (let j = 2; j < a.length; j += 2) run.push(run.at(-1) + Math.hypot(a[j] - a[j - 2], a[j + 1] - a[j - 1])); f.run = run; f.at = along(f, run.at(-1) / 2);
    f.live = t => f.a < t && (!f.z || t <= f.z + 1.001); f.seen = (t, ft) => f.a < t && (f.live(t) || ft < 1900);
  });
  d.by = new Map(d.list.map(f => [f.id, f])); D.ferries = d; app.map.ask(); return d;
});
export const signs = () => later('signs.json', d => { // the state's highway historical markers, from the year each one went up
  const id = d.id.split(' '), n = d.n.split('\n'), x = unstep(ints(d.x)), y = unstep(ints(d.y)), from = ints(d.from), list = id.map((k, i) => ({ i, id: k, n: n[i], x: x[i] * 20, y: y[i] * 20, from: from[i] + 1900, c: d.k.charCodeAt(i) - 40, px: null }));
  D.signs = { list, by: new Map(list.map(g => [g.id.replace('-', ''), g])) }; app.map.ask(); return D.signs;
});
export const signwords = () => later('signwords.json'); // what they say
export function along(f, s) { const { xy: a, run } = f; let j = 1; while (j < run.length - 1 && run[j] < s) j++; const u = Math.max(0, Math.min(1, (s - run[j - 1]) / (run[j] - run[j - 1] || 1))), i = j * 2; return [a[i - 2] + (a[i] - a[i - 2]) * u, a[i - 1] + (a[i + 1] - a[i - 1]) * u]; } // the spot s feet along a line
export const CHEROKEE = new Set([19, 21, 37, 55]); // Cherokee, Clay, Graham and Macon, where roads still run on the ones the Army surveyed in 1837
export const places = () => later('places.json', d => { d.n = d.n.split('\n'); d.xy = points(d.g, 100); return d; });
export const rings = () => later('counties.json', d => { D.counties.units.forEach((u, i) => { u.g = d.units[i].g; }); D.counties.pop = d.pop; app.map.land({ arcs: d.arcs }, 20); return D.counties; }); // the counties' own shapes and people, and the older county lines
export const fine = () => once('fine', () => Promise.all([json('base.json'), json('rail.json')]).then(([base, rail]) => app.map.land({ base, rail }, 20))); // shores and lines good enough to look at closely

// --- places and shapes ---
export const grow = (r, b) => [Math.min(r[0], b[0]), Math.min(r[1], b[1]), Math.max(r[2], b[2]), Math.max(r[3], b[3])], NOWHERE = [1e9, 1e9, -1e9, -1e9];
export const boxOf = (net, ids) => { let r = NOWHERE; for (const i of ids) r = grow(r, net.box.subarray(i * 4, i * 4 + 4)); return r; };
const inside = (rings, x, y) => { let hit = false; for (const g of rings) for (let i = 0, j = g.length - 2; i < g.length; j = i, i += 2) if ((g[i + 1] > y) !== (g[j + 1] > y) && x < (g[j] - g[i]) * (y - g[i + 1]) / (g[j + 1] - g[i + 1]) + g[i]) hit = !hit; return hit; };
export const unitAt = (x, y, t = END) => D.counties.pop && D.counties.units.find(u => u.s < t && u.e >= t && inside(u.ring ||= u.g.map(g => points(g, 20)), x, y)); // after rings()
export const unitOf = name => D.counties.units.filter(u => u.n === name).at(-1);
export const boxOfCounty = k => unitOf(COUNTIES[k]).box;
export function townNear(x, y, reach = 32000) { let best = null, d = reach; for (const t of D.towns) { const q = Math.hypot(t.at[0] - x, t.at[1] - y) - Math.sqrt(t.p.at(-1)) * 14; if (q < d) { d = q; best = t; } } return best; }
