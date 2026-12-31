// What the rest of the page shares: the year and layers in use, the loaded data, and small helpers.
import { unpack, unstep } from './geo.js';

export const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
export const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
export const DESK = matchMedia('(min-width: 900px) and (min-height: 561px)'), CALM = matchMedia('(prefers-reduced-motion: reduce)');
export const num = n => Math.round(n).toLocaleString('en-US'), mi = n => `${n < 1 ? n.toFixed(2) : n.toFixed(1)} ${n === 1 ? 'mile' : 'miles'}`;
export const plural = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
export const FIRST = 1665, TAKEOVER = 1931, END = 2027;
export const COUNTIES = 'Alamance,Alexander,Alleghany,Anson,Ashe,Avery,Beaufort,Bertie,Bladen,Brunswick,Buncombe,Burke,Cabarrus,Caldwell,Camden,Carteret,Caswell,Catawba,Chatham,Cherokee,Chowan,Clay,Cleveland,Columbus,Craven,Cumberland,Currituck,Dare,Davidson,Davie,Duplin,Durham,Edgecombe,Forsyth,Franklin,Gaston,Gates,Graham,Granville,Greene,Guilford,Halifax,Harnett,Haywood,Henderson,Hertford,Hoke,Hyde,Iredell,Jackson,Johnston,Jones,Lee,Lenoir,Lincoln,Macon,Madison,Martin,McDowell,Mecklenburg,Mitchell,Montgomery,Moore,Nash,New Hanover,Northampton,Onslow,Orange,Pamlico,Pasquotank,Pender,Perquimans,Person,Pitt,Polk,Randolph,Richmond,Robeson,Rockingham,Rowan,Rutherford,Sampson,Scotland,Stanly,Stokes,Surry,Swain,Transylvania,Tyrrell,Union,Vance,Wake,Warren,Washington,Watauga,Wayne,Wilkes,Wilson,Yadkin,Yancey'.split(',');

// `time` runs on past the slider's whole years: 1958 on the slider is the end of 1958, or 1959.0 here
export const S = { time: END, end: END, playing: false, speed: 1, compare: false, split: .5, pick: null, focus: null, on: { i: true, us: true, nc: true, sr: true, undated: true, plan: false, rail: true, bridges: false, towns: true, homes: false, people: false, counties: true, relief: true } };
export const D = {};  // the data, as it arrives
export const app = {}; // what main.js hands to the other parts: map, set, play, panel, link, tell
export const year = () => Math.min(S.end - 1, Math.max(FIRST, Math.ceil(S.time - 1.0001)));
export const hear = t => { $('#hear').textContent = t; };
export const busy = t => { $('#busy').textContent = t || ''; };
let said = 0; export const say = (t, ms = 3500) => { busy(t); hear(t); const my = ++said; setTimeout(() => { if (my === said) busy(''); }, ms); };
export const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

// --- loading ---
export async function get(name, seen) {
  const r = await fetch(`data/${name}`); if (!r.ok) throw Error(`${name} ${r.status}`);
  if (!seen || !r.body) return r.json();
  const d = r.body.getReader(), parts = []; let n = 0;
  for (let p; !(p = await d.read()).done;) { parts.push(p.value); seen(n += p.value.length); }
  return JSON.parse(await new Blob(parts).text());
}
// files that wait until something needs them; a failed one can be asked for again
const kept = new Map(), done = new Map();
export const later = (name, make = d => d) => { if (!kept.has(name)) { const p = get(name).then(make).then(d => { done.set(name, d); return d; }); kept.set(name, p); p.catch(() => kept.delete(name)); } return kept.get(name); };
export const loaded = name => done.get(name);

export const points = (s, q) => { const a = []; unpack(s, q, a); return a; };
export const homes = () => later('homes.json', d => { app.map.painter.addDots('homes', points(d.g, 40), [...d.y].map(c => c.charCodeAt(0) - 40 + 1939)); app.map.ask(); return d; });
export const bridges = () => later('bridges.json', d => { d.xy = points(d.g, 20); d.year = unstep(d.y); return d; });
export const showBridges = () => bridges().then(d => { if (!app.map.painter.dots.has('bridges')) app.map.painter.addDots('bridges', d.xy, d.year); app.map.ask(); });
export const names = () => later('names.json', d => { d.num = unstep(d.r); d.k = unstep(d.k); return d; }); // the secondary roads: number, county, miles and name of each piece of roads2.json
export const places = () => later('places.json', d => { d.n = d.n.split('\n'); d.xy = points(d.g, 100); return d; });

// --- places and shapes ---
export const grow = (r, b) => [Math.min(r[0], b[0]), Math.min(r[1], b[1]), Math.max(r[2], b[2]), Math.max(r[3], b[3])], NOWHERE = [1e9, 1e9, -1e9, -1e9];
export const boxOf = (net, ids) => { let r = NOWHERE; for (const i of ids) r = grow(r, net.box.subarray(i * 4, i * 4 + 4)); return r; };
const inside = (rings, x, y) => { let hit = false; for (const g of rings) for (let i = 0, j = g.length - 2; i < g.length; j = i, i += 2) if ((g[i + 1] > y) !== (g[j + 1] > y) && x < (g[j] - g[i]) * (y - g[i + 1]) / (g[j + 1] - g[i + 1]) + g[i]) hit = !hit; return hit; };
export const unitAt = (x, y, t = END) => D.counties.units.find(u => u.s < t && u.e >= t && inside(u.ring ||= u.g.map(g => points(g, 20)), x, y));
export const unitOf = name => D.counties.units.filter(u => u.n === name).at(-1);
export const boxOfCounty = k => { const u = unitOf(COUNTIES[k]); return u.box ||= (u.ring ||= u.g.map(g => points(g, 20))).flat().reduce((r, v, i) => { r[i % 2] = Math.min(r[i % 2], v); r[2 + i % 2] = Math.max(r[2 + i % 2], v); return r; }, [...NOWHERE]); };
export function townNear(x, y, reach = 32000) { let best = null, d = reach; for (const t of D.towns) { const q = Math.hypot(t.at[0] - x, t.at[1] - y) - Math.sqrt(t.p.at(-1)) * 14; if (q < d) { d = q; best = t; } } return best; }
