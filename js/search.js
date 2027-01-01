// The search box: roads by number or name, crossings, towns, counties, landmarks, ZIP codes, coordinates and street addresses.
// Everything but addresses is looked up in the page's own files. Addresses go to the state's public lookup at NC OneMap.
import { $, el, S, D, app, COUNTIES, END, LAST, say, store, back, names, places, rings, trails, signwords, loaded, unitAt, townNear, boxOf, boxOfCounty } from './core.js';
import { toPlane } from './geo.js';
import { shield } from './shield.js';
import { route, secondary } from './stories.js';
import { pick, wide } from './card.js';
import * as plan from './plan.js';
import * as gone from './gone.js';

const ICON = {
  plan: '<path d="M12 2.5l9.5 9.5-9.5 9.5L2.5 12z" fill="var(--cone)" stroke="#14171a" stroke-width="1.5"/>',
  town: '<circle cx="12" cy="12" r="6" fill="var(--town)" stroke="#14171a" stroke-width="1.5"/>', county: '<path d="M4 6l7-1 9 2-1 6-3 6-8-1-4-5z"/>', place: '<path d="M12 21c-1-4-6-6-6-11a6 6 0 0112 0c0 5-5 7-6 11z"/><circle cx="12" cy="10" r="1.6"/>',
  sign: '<path d="M12 14v7" stroke-width="2.4"/><path d="M4 15V6.5h5.2a2.8 2.8 0 015.6 0H20V15z" fill="var(--plate)" stroke="#14171a" stroke-width="1.5"/><path d="M7 9.6h10M7 12.2h10" stroke="#14171a" stroke-width="1"/>',
  boat: '<path d="M3 13h18l-3.4 6H6.4zM7 8h8v4H7zM10 4.5h3V7h-3z" fill="var(--ferry)" stroke="none"/>', gone: '<path d="M3 17C10 16 11 8 21 7" stroke="var(--gone)" stroke-width="3" stroke-dasharray="4 4"/>', home: '<path d="M4 11l8-7 8 7M6 10v9h12v-9"/>', cross: '<path d="M8 3v18M16 3v18M3 8h18M3 16h18"/>', past: '<circle cx="12" cy="12" r="8"/><path d="M12 7v5l4 2"/>', trail: '<path d="M4 19c8-1 3-8 9-9s4-5 7-6" stroke-width="2.6" stroke-linecap="round" stroke-dasharray=".1 4.4"/>', me: '<circle cx="12" cy="12" r="5"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>'
};
const icon = k => { const s = el('span', { className: 'icon', innerHTML: `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k] || ICON.place}</svg>` }); return s; };
const KINDS = { c: 'Church', s: 'School', g: 'Cemetery', l: 'Lake', m: 'Mountain', p: 'Park', d: 'Dam', a: 'Airport', i: 'Island', h: 'Hospital', b: 'Bay', w: 'Mountain gap', r: 'Bridge', f: 'Waterfall', e: 'Beach', o: 'Forest', u: 'Harbor', T: 'Trail', v: 'Tunnel', y: 'College', n: 'Mine', q: 'Swamp', H: 'Historic district', t: 'Community', z: 'ZIP code' };

// --- making words alike: “Mount Olive Church Road” and “Mt. Olive Ch Rd” come out the same ---
const ALIKE = {}; for (const w of 'rd road,dr drive,ct court,ln lane,st street saint,cir circle,pl place,way wy,ave avenue av,trl trail tr tl,loop lp,ext extension,blvd boulevard bv,pkwy parkway,hwy highway,ter terrace,cv cove,rdg ridge,crk creek ck,ch church,mt mount,mtn mountain,ft fort,pt point,hts heights,n north,s south,e east,w west,ne northeast,nw northwest,se southeast,sw southwest,jct junction,ctr center,sq square,spgs springs,hosp hospital,sch school,univ university,natl national,intl international,arpt airport,rte route,co county'.split(',')) { const [a, ...b] = w.split(' '); b.forEach(k => { ALIKE[k] = a; }); }
export const alike = t => t.toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').map(w => ALIKE[w] || w).join(' ');
const last = w => Object.keys(ALIKE).filter(k => k.startsWith(w) && w.length > 2).map(k => ALIKE[k]); // half-typed “stre” should still find “st”

// how well a name answers the words typed: every word has to start a word of the name
function score(name, q, words) {
  if (name === q) return 100; if (name.startsWith(q)) return 70 - Math.min(20, name.length - q.length) * .6; const k = ' ' + name; if (k.includes(' ' + q)) return 50 - Math.min(20, name.length - q.length) * .5;
  for (let i = 0; i < words.length; i++) if (!k.includes(' ' + words[i].w) && !words[i].or.some(o => k.includes(' ' + o))) return 0;
  return 32 - Math.min(20, name.length - q.length) * .4;
}
const split = q => q.split(' ').map((w, i, a) => ({ w, or: i === a.length - 1 ? last(w) : [] }));

let index = null, wanted = null; // the names of roads and places, made alike once
async function slices(n, f, size = 4000) { for (let i = 0; i < n; i += size) { f(i, Math.min(n, i + size)); await new Promise(r => setTimeout(r)); } } // long lists a bit at a time, so typing stays quick
async function likened(list) { const out = []; await slices(list.length, (a, b) => { for (; a < b; a++) out.push(alike(list[a])); }); return out; }
function ready() {
  if (index?.roads && index?.places && D.back) return; index ||= { towns: D.towns.map(t => alike(t.n)), counties: COUNTIES.map(alike) };
  wanted ||= Promise.allSettled([places().then(async d => { index.places = await likened(d.n); }), names().then(async d => {
    const streets = await likened(d.s), by = new Map(), of = new Map(); // pieces by road, and roads by street name
    await slices(d.num.length, (a, b) => { for (; a < b; a++) { const key = d.num[a] * 1000 + d.k[a], g = by.get(key), s = d.n[a]; g ? g.push(a) : by.set(key, [a]); if (s) (of.get(s) || of.set(s, new Set()).get(s)).add(key); } }, 12000);
    index.streets = streets; index.roads = by; index.byStreet = of;
  }), app.main, rings(), trails(), ...(plan.numbered($('#q').value) ? [plan.plans()] : [])])
    .then(r => { if (r.some(k => k.status === 'rejected')) { wanted = null; } if (document.activeElement === $('#q')) search($('#q').value); });
}

// --- reading what was typed ---
const TAIL = { bus: 'Business', business: 'Business', byp: 'Bypass', bypass: 'Bypass', alt: 'Alternate', alternate: 'Alternate', trk: 'Truck', truck: 'Truck', e: 'East', w: 'West' };
function roadOf(q) { // “I-40”, “hwy 12”, “us 17 bus”, “sr 1217” -> { kinds, n, tail, rest }
  const m = q.match(/^(?:(interstate|i|us hwy|us route|us rte|us|nc hwy|nc route|nc rte|nc|state hwy|state rd|sec rd|secondary rd|sr|nc sr|hwy|route|rte|rt|old us|old nc) ?)?(\d{1,4})([ew]?)(?: (business|bus|byp|bypass|alternate|alt|truck|trk|e|w)\b)?(?: (.+))?$/); if (!m) return null;
  const k = m[1] || '', kinds = /^(i|interstate)$/.test(k) ? ['I-'] : k.startsWith('us') ? ['US '] : k === 'nc sr' || /^(sr|state rd|sec|secondary)/.test(k) ? ['SR '] : k.startsWith('nc') || k === 'state hwy' ? ['NC '] : k.startsWith('old') ? [] : ['I-', 'US ', 'NC ', 'SR '];
  return kinds.length ? { kinds, n: +m[2], tail: TAIL[m[4]] || (m[3] === 'e' ? 'East' : m[3] === 'w' ? 'West' : ''), rest: m[5] || '', sure: !!k } : null;
}
function placeFor(q) { // a town, county or community by its whole name
  const s = q.replace(/ nc$/, ''), c = index.counties.indexOf(s.replace(/ co$/, '')), t = index.towns.indexOf(s); if (t >= 0 && !/ co$/.test(s)) return { n: D.towns[t].n, at: D.towns[t].at, r: 45000 + Math.sqrt(D.towns[t].p.at(-1)) * 40 };
  if (c >= 0) return { n: `${COUNTIES[c]} County`, k: c }; if (!index.places) return null; const d = loaded('places.json'); let best = -1; index.places.forEach((n, i) => { if (n === s && d.k[i] === 't' && (best < 0 || d.p[i] > d.p[best])) best = i; });
  return best < 0 ? null : { n: d.n[best], at: [d.xy[best * 2], d.xy[best * 2 + 1]], r: 32000 };
}
const near = (pl, x, y, k) => pl.at ? Math.hypot(pl.at[0] - x, pl.at[1] - y) < pl.r : pl.k === k;
function tailPlace(q) { const w = q.split(' '); for (let i = Math.max(1, w.length - 4); i < w.length; i++) { const p = placeFor(w.slice(i).join(' ')); if (!p) continue; const k = p.at ? index.counties.indexOf(alike(p.n)) : -1; return { head: w.slice(0, i).join(' ').replace(/ (in|near|at)$/, ''), p, also: k < 0 ? null : { n: `${COUNTIES[k]} County`, k } }; } return null; } // also: the town of Jackson is not in Jackson County

// --- the answers: { v: how good, t, n, icon, act } ---
const middle = (net, ids) => { const r = boxOf(net, ids); return [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2]; };
const closeBy = (x, y) => { const ft = app.map.feet(); return ft > 1400 ? 0 : 12 * Math.exp(-Math.hypot(x - app.map.cam.x, y - app.map.cam.y) / 120000); };
function roadsLike(q, pl, out) { // numbered routes, then secondary roads by number or name
  const r = roadOf(q); if (!D.main) return !!r; if (r && !r.rest) {
    for (const k of r.kinds) if (k !== 'SR ') for (const n of D.main.routes.keys()) { if (!n.startsWith(k) || +n.slice(k.length).match(/^\d+/)[0] !== r.n) continue; const tail = n.replace(/^\S*?[ -]\d+ ?/, ''); if (r.tail && tail !== r.tail) continue;
      out.push({ v: 108 - (tail && !r.tail ? 14 : 0) - ['I-', 'US ', 'NC '].indexOf(k), t: n, n: pl ? `near ${pl.n}` : { 'I-': 'Interstate', 'US ': 'US route', 'NC ': 'NC route' }[k], road: n, act: { k: 'route', v: n, near: pl?.at, county: pl?.k } }); }
    if (r.kinds.includes('SR ') && r.n > 999 && index.roads && D.back) { const d = loaded('names.json'); COUNTIES.forEach((c, k) => { const ids = index.roads.get(r.n * 1000 + k + 1); if (ids) sr(d, ids, 60, out, pl, true); }); }
    return true;
  }
  if (!index.streets || !D.back || q.length < 3) return false; const d = loaded('names.json'), words = split(q), hits = []; index.streets.forEach((n, i) => { const v = i && score(n, q, words); if (v) hits.push([v, i]); });
  for (const [v, i] of hits.sort((a, b) => b[0] - a[0]).slice(0, pl ? 400 : 60)) for (const key of index.byStreet.get(i) || []) sr(d, index.roads.get(key).filter(j => d.n[j] === i), v * .8, out, pl);
  return hits.length > 0;
}
function sr(d, ids, v, out, pl, byNumber) {
  const k = d.k[ids[0]] - 1, [x, y] = middle(D.back.net, ids); if (pl && !near(pl, x, y, k)) return; const n = d.num[ids[0]], s = d.s[d.n[ids[0]]], m = ids.reduce((a, i) => a + d.m[i], 0) / 100, t = townNear(x, y, 60000);
  out.push({ v: v + (pl ? 25 : 0) + Math.min(6, m) + closeBy(x, y), t: byNumber ? `SR ${n}` : s || `SR ${n}`, n: `${byNumber ? (s ? `${s}, ` : '') : `SR ${n}, `}${COUNTIES[k]} County${t ? ` near ${t.n}` : ''}`, road: `SR ${n}`, act: { k: 'sr', v: [n, k + 1], ids: ids.length < 40 ? ids : undefined } });
}
function placesLike(q, out, pl) {
  const words = split(q), name = q.replace(/ nc$/, ''), wn = split(name);
  if (!pl) { index.towns.forEach((n, i) => { const v = score(n, name, wn), t = D.towns[i]; if (v) out.push({ v: v + 14 + Math.log10(1 + t.p.at(-1)) * 5, t: t.n, n: `Town, ${t.c} County`, icon: 'town', act: { k: 'town', v: t.n } }); });
    COUNTIES.forEach((c, i) => { const v = Math.max(score(index.counties[i], name, wn), score(`${index.counties[i]} co`, name, wn)); if (v) out.push({ v: v + 22, t: `${c} County`, n: 'County', icon: 'county', act: { k: 'county', v: c } }); }); }
  if (!pl) for (const t of D.trails || []) { const v = score(alike(t.n), name, wn); if (v) out.push({ v: v + 16, t: t.n, n: `${t.k === 'trail' ? 'Old trail' : 'Old road'}, ${t.when[0].toLowerCase()}${t.when.slice(1)}`, icon: 'trail', act: { k: 'trail', v: t.n } }); }
  if (!pl) D.olds?.roads.forEach((r, g) => { const v = score(alike(r.name), name, wn); if (v) out.push({ v: v + 18, t: r.name, n: `${gone.kind(r)}, ${gone.place(gone.pieces(g)[0])}`, icon: 'gone', act: { k: 'gone', v: r.id } }); });
  if (!pl && D.ferries) { // ferries by name or water: “hatteras ferry”, “ferry neuse”
    if (/^(ferr(y|ies)|ferry rides?|ride|boats?)( .*)?$/.test(name) && !out.some(o => o.act.k === 'ride')) out.push({ v: 96, t: 'Ride a ferry', n: 'Follows the boat, with stories along the way', icon: 'boat', act: { k: 'ride' } });
    for (const f of D.ferries.list) { const key = f.key ||= alike(`${f.n}${/ferr/i.test(f.n) ? '' : ' ferry'} ${f.w}`), v = Math.max(score(key, name, wn), /^ferr/.test(name) ? score(key.replace(/^(.*?) ferry/, 'ferry $1'), name, wn) : 0); if (v) out.push({ v: v + (f.z ? 9 : 26), t: f.n, n: `${f.z ? 'Ferry that is gone' : 'Ferry'}, ${f.w}`, icon: 'boat', act: { k: 'ferry', v: f.id } }); }
  }
  if (D.signs && q.length > 2) { // the state's historical markers by name or number: “parker robbins”, “d-112”
    const no = name.match(/^([a-q]{1,3}) ?(\d{1,3})$/), all = !pl && /^(historical?|highway|state|silver|old)? ?(historical? )?(markers?|signs?|plaques?)( near me)?$/.test(name); if (all) out.push({ v: 94, t: 'Historical markers', n: 'The state’s silver signs, closest first', icon: 'sign', act: { k: 'signs' } }, { v: 93, t: 'Markers on the road', n: 'Reads each one out loud as you come up to it', icon: 'sign', act: { k: 'road' } });
    for (const g of D.signs.list) { if (pl && !near(pl, g.x, g.y, g.c)) continue; const v = no && !pl && g.id === `${no[1].toUpperCase()}-${+no[2]}` ? 104 : score(g.key ||= alike(g.n), name, wn); if (v) out.push({ v: v - 4 + (pl ? 20 : 0) + closeBy(g.x, g.y), t: g.n, n: `Historical marker, ${COUNTIES[g.c]} County`, icon: 'sign', act: { k: 'sign', v: g.id.replace('-', '') } }); }
  }
  if (!index.places || q.length < 2) return; const d = loaded('places.json');
  index.places.forEach((n, i) => {
    const v = score(n, name, wn); if (!v) return; const x = d.xy[i * 2], y = d.xy[i * 2 + 1], k = d.c.charCodeAt(i) - 41, kind = d.k[i], size = d.p.charCodeAt(i) - 48; if (pl && !near(pl, x, y, k)) return;
    if (kind === 't' && D.towns.some(t => Math.abs(t.at[0] - x) < 16000 && Math.abs(t.at[1] - y) < 16000 && alike(t.n) === n)) return;
    out.push({ v: v + (kind === 't' || kind === 'y' ? 4 + size * 1.4 : kind === 'z' ? 20 : 2) + (pl ? 20 : 0) + closeBy(x, y), t: kind === 'z' ? d.n[i] : d.n[i], n: `${KINDS[kind] || 'Place'}${k >= 0 ? `, ${COUNTIES[k]} County` : ''}`, icon: 'place', act: { k: 'pin', v: [x, y], t: d.n[i], n: `${KINDS[kind] || 'Place'}${k >= 0 ? `, ${COUNTIES[k]} County` : ''}`, ft: kind === 'z' ? 500 : kind === 't' || 'lomiqTH'.includes(kind) ? 110 : 45 } });
  });
}
function coordinates(q) {
  const a = q.replace(/[°,]/g, ' ').replace(/([nsew])\b/gi, ' $1 ').trim().split(/\s+/), v = a.filter(k => /^-?\d+(\.\d+)?$/.test(k)).map(Number); if (v.length !== 2 || a.some(k => !/^-?\d+(\.\d+)?$|^[nsew]$/i.test(k))) return null;
  let xy = null, [p, r] = v; if (p > 33 && p < 37.2 && Math.abs(r) > 75 && Math.abs(r) < 85) xy = toPlane(-Math.abs(r), p); else if (r > 33 && r < 37.2 && Math.abs(p) > 75 && Math.abs(p) < 85) xy = toPlane(-Math.abs(p), r);
  else if (p > 400000 && p < 3100000 && r > 0 && r < 1050000) xy = [p, r]; else if (r > 1050000 && r < 3100000 && p > 0 && p < 1050000) xy = [r, p];
  return xy && { v: 200, t: q.trim(), n: p > 1000 ? 'State plane feet' : 'Latitude and longitude', icon: 'place', act: { k: 'pin', v: xy, t: q.trim(), n: p > 1000 ? 'State plane, US survey feet' : 'Latitude and longitude', ft: 40 } };
}

// --- where two roads meet ---
function piecesOf(q) { // [{ net, ids, label }] for one side of a crossing
  const out = [], pl = tailPlace(q), part = []; roadsLike(q, null, part); if (pl) for (const p of [pl.p, pl.also]) if (p && !part.length) roadsLike(pl.head, p, part); const seen = new Set();
  for (const r of part.sort((a, b) => b.v - a.v).slice(0, 250)) { const key = JSON.stringify(r.act.v); if (seen.has(key)) continue; seen.add(key); if (r.act.k === 'route') out.push({ net: D.main.net, ids: route(r.act.v).ids, label: r.t, road: r.t }); else out.push({ net: D.back.net, ids: r.act.ids || index.roads.get(r.act.v[0] * 1000 + r.act.v[1]), label: r.t, road: r.road }); }
  return out;
}
function crossings(q, out) {
  const m = q.match(/^(.+?)(?: (?:at|and|x|crossing|meets) |\s*[&@\/+]\s*)(.+)$/i); if (!m) return false; const A = piecesOf(alike(m[1])), B = piecesOf(alike(m[2])); if (!A.length || !B.length) return false;
  const found = [], R = 160; let work = 0;
  for (const a of A) for (const b of B) { if (a.net === b.net && a.ids === b.ids) continue; const hit = [], same = a.net === b.net ? new Set(b.ids) : null;
    for (const i of a.ids) { const p = a.net.box, o = i * 4; if (same?.has(i)) { const s = a.net.points(i); hit.push([s[0], s[1], 1], [s.at(-2), s.at(-1), 1]); continue; }
      for (const j of b.ids) { const s = b.net.box, u = j * 4; if (p[o] - R > s[u + 2] || p[o + 2] + R < s[u] || p[o + 1] - R > s[u + 3] || p[o + 3] + R < s[u + 1] || ++work > 60000) continue; const c = closest(a.net.points(i), b.net.points(j), R); if (c) hit.push(c); } }
    const run = hit.filter(h => h[2]), ends = run.filter((h, i) => !run.some((g, j) => i !== j && Math.hypot(g[0] - h[0], g[1] - h[1]) < 200)); // where two routes share a road, only the ends of the shared part count
    for (const h of [...hit.filter(h => !h[2]), ...ends]) if (!found.some(f => f.a === a.label && f.b === b.label && Math.hypot(f.x - h[0], f.y - h[1]) < 2600)) found.push({ x: h[0], y: h[1], a: a.label, b: b.label, road: a.road });
    if (found.length > 60) break; }
  for (const f of found) { const t = townNear(f.x, f.y, 60000), u = unitAt(f.x, f.y), w = `${t ? `near ${t.n}, ` : ''}${u?.n || ''} County`; out.push({ v: 120 + closeBy(f.x, f.y) * 2 + (t ? Math.log10(1 + t.p.at(-1)) : 0), t: `${f.a} at ${f.b}`, n: w[0].toUpperCase() + w.slice(1), icon: 'cross', act: { k: 'pin', v: [f.x, f.y], t: `${f.a} at ${f.b}`, n: w[0].toUpperCase() + w.slice(1), ft: 25 } }); }
  return found.length > 0;
}
function closest(p, q, reach) { // the closest pair of points on two lines, if they come within reach
  let best = reach, at = null; const seg = (x, y, a, i) => { const dx = a[i] - a[i - 2], dy = a[i + 1] - a[i - 1], u = Math.max(0, Math.min(1, ((x - a[i - 2]) * dx + (y - a[i - 1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(a[i - 2] + u * dx - x, a[i - 1] + u * dy - y); if (d < best) { best = d; at = [x, y]; } };
  for (let i = 2; i < p.length; i += 2) for (let j = 2; j < q.length; j += 2) {
    const a = p[i - 2], b = p[i - 1], c = p[i] - a, d = p[i + 1] - b, e = q[j - 2], f = q[j - 1], g = q[j] - e, h = q[j + 1] - f, k = c * h - d * g; if (!k) continue; const u = ((e - a) * h - (f - b) * g) / k, v = ((e - a) * d - (f - b) * c) / k; if (u >= 0 && u <= 1 && v >= 0 && v <= 1) return [a + u * c, b + u * d];
  }
  for (let i = 0; i < p.length; i += i ? p.length - 2 : p.length - 2) { for (let j = 2; j < q.length; j += 2) seg(p[i], p[i + 1], q, j); if (i) break; } for (const i of [0, q.length - 2]) for (let j = 2; j < p.length; j += 2) seg(q[i], q[i + 1], p, j);
  return at;
}

// --- street addresses, from NC OneMap ---
const ONE = 'https://services.nconemap.gov/secure/rest/services/AddressNC/AddressNC_geocoder/GeocodeServer';
const nice = t => t.toLowerCase().replace(/(^|[ \-\/(])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/\b(Nc|Us|Sr|Ne|Nw|Se|Sw|Ii|Iii|Iv|Po|Vfw)\b/g, k => k.toUpperCase()).replace(/\bMc([a-z])/g, (_, c) => 'Mc' + c.toUpperCase());
let asking = null;
async function addresses(q) {
  asking?.abort(); const stop = asking = new AbortController(), c = app.map.cam, o = { x: Math.round(c.x), y: Math.round(c.y), spatialReference: { wkid: 2264 } }; const wait = setTimeout(() => stop.abort(), 7000);
  try {
    const r = await fetch(`${ONE}/suggest?${new URLSearchParams({ f: 'json', maxSuggestions: 8, text: q.slice(0, 90), ...(app.map.feet() < 900 ? { location: JSON.stringify(o), distance: 60000 } : {}) })}`, { signal: stop.signal, referrerPolicy: 'no-referrer', credentials: 'omit' }), d = await r.json(), seen = new Set(), out = [], want = alike(q), tail = tailPlace(want), must = want.split(' ').filter(w => !/^\d/.test(w) && w !== 'nc');
    for (const s of d.suggestions || []) {
      const [a, b] = s.text.split(', '), key = `${a}|${b}`.toUpperCase(), text = ' ' + alike(s.text); if (!b || seen.has(key) || must.some(w => !text.includes(' ' + w))) continue; seen.add(key);
      const same = tail && alike(b) === alike(tail.p.n), v = score(alike(a), same ? tail.head : want, split(same ? tail.head : want)); out.push({ v: Math.max(30, v * .8 + (same ? 22 : 0)) + (/^\d/.test(a) && /^\d/.test(want) ? 40 : 0) - out.length * .1, t: nice(a), n: `${/^\d/.test(a) ? 'Address' : 'Street'} in ${nice(b)}`, icon: 'home', act: { k: 'address', v: s.text, key: s.magicKey, t: nice(a), n: `${nice(b)}, NC` } }); }
    return out.slice(0, 5);
  } catch { return []; } finally { clearTimeout(wait); }
}
async function written(q) { // what it says on the state's markers, for a word that is in no name: “blackbeard”, “moonshine”
  const w = q.toLowerCase().replace(/[^a-z]+/g, ' ').trim(), flat = t => ' ' + t.toLowerCase().replace(/[^a-z]/g, ' '); if (S.drive || !D.signs || w.length < 4 || /\d/.test(q)) return [];
  const { x } = await signwords().catch(() => ({ x: [] })), whole = RegExp(' ' + w.replaceAll(' ', ' +')), each = w.split(' '), out = [];
  for (const g of D.signs.list) {
    const t = (x[g.i] || '').replace(/\s/g, ' '), f = flat(t), at = f.search(whole), some = at < 0 && each.length > 1 && each.every(k => f.includes(' ' + k)); if (at < 0 && !some) continue;
    const i = some ? f.indexOf(' ' + each[0]) : at, from = i > 26 ? t.indexOf(' ', i - 22) + 1 : 0, to = from + 52 < t.length ? t.lastIndexOf(' ', from + 52) : t.length; out.push({ v: (some ? 50 : /(called|known as|nicknamed) .?$/.test(t.slice(0, i)) ? 62 : 59) - Math.min(8, i / 25), // what somebody was called comes first
       t: g.n, n: `On the marker: “${from ? '…' : ''}${t.slice(from, to)}${to < t.length ? '…' : ''}”`, icon: 'sign', act: { k: 'sign', v: g.id.replace('-', '') } });
  } return out.sort((a, b) => b.v - a.v).slice(0, 4);
}
async function locate(a) {
  const r = await fetch(`${ONE}/findAddressCandidates?${new URLSearchParams({ f: 'json', outSR: 2264, maxLocations: 1, SingleLine: a.v, magicKey: a.key || '' })}`, { referrerPolicy: 'no-referrer', credentials: 'omit' }), c = (await r.json()).candidates?.[0]; if (!c) throw Error('no match'); return [c.location.x, c.location.y];
}

// --- putting the list together ---
let found = [], mark = -1, turn = 0, timer = 0, soon = 0, eager = 0; // eager: Enter was pressed before the answers came
function gather(raw) {
  const q = alike(raw), out = [...plan.search(raw), ...gone.search(raw)], at = coordinates(raw); if (at) return [at]; crossings(raw, out);
  roadsLike(q, null, out); placesLike(q, out); const tail = tailPlace(q); if (tail?.head) { roadsLike(tail.head, tail.p, out); placesLike(tail.head, out, tail.p); if (tail.also) { const more = []; roadsLike(tail.head, tail.also, more); out.push(...more.filter(r => r.act.k === 'sr')); placesLike(tail.head, out, tail.also); } }
  return out;
}
const SPOTS = new Set(['town', 'county', 'pin', 'address', 'sr', 'me']); // what a drive can start or end at
const best = (list, n = 12) => { const seen = new Set(); return list.filter(r => !S.drive || SPOTS.has(r.act.k)).sort((a, b) => b.v - a.v).filter(r => { const k = `${r.t}|${r.n}`; return !seen.has(k) && seen.add(k); }).slice(0, n); };
export function search(raw) {
  const my = ++turn, s = raw.trim(); clearTimeout(timer); clearTimeout(soon); soon = 0; $('#clear').hidden = !raw && !S.drive; ready(); if (!s) { asking?.abort(); return list(start()); }
  if (plan.numbered(s) && !D.plans) plan.plans().then(() => { if (my === turn && document.activeElement === $('#q')) search($('#q').value); }, () => {});
  const local = gather(s); let out = best(local); const top = out[0]?.v || 0, street = /^\d+[a-z]? +[a-z]/i.test(s) && !coordinates(s), want = s.length > 3 && (street || top < 62);
  if (!out.length && !street) out = best(slips(alike(s)), 6); list(out, want && !out.length ? 'Looking…' : '');
  if (want) timer = setTimeout(async () => {
    const all = [...local], add = more => { if (my !== turn || !more.length) return; const had = new Set(all.map(r => r.act.k + r.act.v)); all.push(...more.filter(r => r.act.k !== 'sign' || !had.has('sign' + r.act.v))); list(best(all)); };
    await Promise.all([street ? 0 : written(s).then(add), addresses(s).then(add)]); if (my !== turn) return;
    let out = best(all); if (!out.length) out = best(slips(alike(s)), 6); list(out, out.length ? '' : index.roads && index.places ? 'Nothing by that name in North Carolina' : 'Looking…'); if (eager === my && out.length) choose(0);
  }, 260);
}
function slips(q) { // when nothing matches: names one or two letters off
  if (q.length < 4) return []; const out = [], most = q.length > 7 ? 2 : 1, far = n => { if (Math.abs(n.length - q.length) > most || (n[0] !== q[0] && n[1] !== q[1])) return 9; let a = Array.from({ length: q.length + 1 }, (_, i) => i), z = []; for (let i = 1; i <= n.length; i++) { const b = [i]; for (let j = 1; j <= q.length; j++) { b[j] = Math.min(a[j] + 1, b[j - 1] + 1, a[j - 1] + (n[i - 1] !== q[j - 1])); if (i > 1 && j > 1 && n[i - 1] === q[j - 2] && n[i - 2] === q[j - 1]) b[j] = Math.min(b[j], z[j - 2] + 1); } z = a; a = b; } return a[q.length]; };
  const tries = new Set(); for (const n of [...index.towns, ...index.counties, ...(index.places || []), ...(index.streets || [])]) if (far(n) <= most) { tries.add(n); if (tries.size > 7) break; }
  for (const n of tries) { placesLike(n, out); roadsLike(n, null, out); } return out.filter(r => tries.has(alike(r.t)) || r.act.k === 'county');
}
const TRY = [['I-40', { k: 'route', v: 'I-40' }], ['NC 12', { k: 'route', v: 'NC 12' }], ['Blowing Rock', { k: 'town', v: 'Blowing Rock' }]];
function start() { // before anything is typed
  const past = (store.get('recent') || []).filter(r => !S.drive || SPOTS.has(r.act.k)).map(r => ({ ...r, icon: 'past', past: true }));
  const ride = [{ t: 'Ride a ferry', n: 'Follows the boat, with stories along the way', icon: 'boat', act: { k: 'ride' } }, { t: 'Markers on the road', n: 'Reads the historical signs to you as you drive', icon: 'sign', act: { k: 'road' } }], own = new Set(['ride', 'road']);
  if (S.drive) return [...(navigator.geolocation ? [{ t: 'Where you are', n: '', icon: 'me', act: { k: 'me' } }] : []), ...past, ...['Raleigh', 'Charlotte', 'Asheville', 'Wilmington'].map(n => D.towns.find(t => t.n === n)).filter(t => t && !past.some(r => r.t === t.n)).map(t => ({ t: t.n, n: `Town, ${t.c} County`, icon: 'town', act: { k: 'town', v: t.n } }))];
  return [...(navigator.geolocation ? [{ t: 'Roads around me', n: '', icon: 'me', act: { k: 'me' } }] : []), ...ride, ...past.filter(r => !own.has(r.act.k)), ...TRY.filter(([t]) => !past.some(r => r.t === t)).slice(0, past.length ? 0 : 3).map(([t, act]) => ({ t, n: act.k === 'route' ? '' : 'Town, Watauga County', road: act.k === 'route' ? t : '', icon: 'town', act }))];
}
function list(rows, note = '') {
  found = rows; mark = -1; const ul = $('#hits'), q = $('#q'); q.removeAttribute('aria-activedescendant'); const open = document.activeElement === q && (rows.length || note); ul.hidden = !open; q.setAttribute('aria-expanded', !!open); if (!open) return;
  ul.replaceChildren(...rows.map((r, i) => { const li = el('li', { id: `h${i}`, role: 'option' }, r.road && !r.past ? el('span', { className: 'icon' }, shield(r.road, 1)) : icon(r.icon), el('span', { className: 'txt' }, el('b', { textContent: r.t }), el('small', { textContent: r.n || '' }))); li.setAttribute('aria-selected', 'false'); li.addEventListener('pointerdown', e => e.preventDefault()); li.addEventListener('click', () => choose(i)); return li; }), ...(note ? [el('li', { className: 'none', textContent: note })] : [])); fitList();
}
function fitList() { const v = window.visualViewport, ul = $('#hits'); if (!ul.hidden) ul.style.maxHeight = Math.max(150, (v ? v.height + v.offsetTop : innerHeight) - ul.getBoundingClientRect().top - 8) + 'px'; }
window.visualViewport?.addEventListener('resize', fitList);
export function choose(i) {
  const r = found[i]; if (!r) return; clearTimeout(soon); const q = $('#q'); turn++; asking?.abort(); clearTimeout(timer); q.value = r.act.k === 'me' ? '' : r.t; $('#clear').hidden = !q.value; q.blur(); $('#hits').hidden = true; q.setAttribute('aria-expanded', false);
  if (r.act.k !== 'me') { const { ids, ...act } = r.act, keep = { t: r.t, n: r.n, act }; store.set('recent', [keep, ...(store.get('recent') || []).filter(k => k.t !== r.t || k.n !== r.n)].slice(0, 5)); }
  if (S.drive) S.drive.take(r.act, r.act.k === 'me' ? 'Where you are' : r.t); else go(r.act);
}
// the spot on the map that an answer stands for
export async function spotOf(a) {
  if (a.k === 'town') return D.towns.find(t => t.n === a.v).at; if (a.k === 'pin') return a.v; if (a.k === 'address') return locate(a);
  if (a.k === 'county') { const r = boxOfCounty(COUNTIES.indexOf(a.v)); return [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2]; }
  if (a.k === 'sr') { const d = await names(), r = secondary(d, ...a.v), i = (a.ids || r.ids).reduce((a, b) => d.m[b] > d.m[a] ? b : a), p = r.net.points(i), j = (p.length >> 2) * 2; return [p[j], p[j + 1]]; }
  return new Promise((ok, no) => navigator.geolocation.getCurrentPosition(p => { const xy = toPlane(p.coords.longitude, p.coords.latitude); xy[0] > 400000 && xy[0] < 3100000 && xy[1] > 0 && xy[1] < 1050000 ? ok(xy) : no(Error('outside')); }, no, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }));
}

// --- going there ---
const zoom = ft => 1 / ft;
export async function go(a) {
  const { map } = app; app.clear(); await app.main;
  if (a.k === 'route') {
    const r = route(a.v); if (!r) return; const spot = a.near ? r.net.within(...a.near, 90000, i => inRoute(r, i))[0] : null, ids = a.county !== undefined ? r.ids.filter(i => D.main.k[i] - 1 === a.county) : [];
    if (spot) { await show([spot.x, spot.y], 260); return pick({ main: spot.i, as: r.name, T: S.end }, [spot.x, spot.y]); }
    await latest(r); pick({ road: r, T: S.end }); await still(); map.fit(boxOf(r.net, ids.length ? ids : r.ids), 900);
  } else if (a.k === 'sr') {
    const d = await names().catch(() => null), r = d && secondary(d, ...a.v); if (!r) return say('That road did not load. Try it again.'); await latest(r); const ids = a.ids || r.ids;
    pick({ road: r, T: S.end }); await still(); map.fit(boxOf(r.net, ids), 900, zoom(30));
  } else if (a.k === 'town') { const t = D.towns.find(t => t.n === a.v); await show(t.at, 110 + Math.sqrt(t.p.at(-1)) * .3); pick({ town: t, T: S.time }, t.at); }
  else if (a.k === 'county') { await rings().catch(() => {}); const k = COUNTIES.indexOf(a.v), r = boxOfCounty(k); map.fit(r, 900); pick({ unit: unitAt((r[0] + r[2]) / 2, (r[1] + r[3]) / 2) || D.counties.units.filter(u => u.n === a.v).at(-1), T: S.time }); }
  else if (a.k === 'trail') { const t = (await trails()).trails.find(t => t.n === a.v); if (!t) return; if (t.y >= S.time) app.set(t.y); pick({ trail: t, T: S.time }); await still(); app.map.fit(around(t.xy), 900); }
  else if (a.k === 'plan') { const j = (await plan.plans()).by.get(a.v); if (!j) return; app.set(j.s === 0 ? Math.max(END, j.y) : END); pick({ plan: j, T: S.time }); await still(); app.map.fit(wide(j.box), 900); }
  else if (a.k === 'gone') { const o = await gone.olds(), g = o.roads.findIndex(r => r.id === a.v), i = gone.pieces(g)[0]; if (i === undefined) return; await reveal(i); }
  else if (a.k === 'past') { const o = await gone.olds(), q = o.past[a.v], { mains, old } = gone.carried(q); app.set(gone.best(q)); pick({ past: a.v }); await still(); if (mains.length || old.length) map.fit(wide([...(mains.length ? [boxOf(D.main.net, mains)] : []), ...(old.length ? [gone.boxOf(old)] : [])].reduce((r, b) => [Math.min(r[0], b[0]), Math.min(r[1], b[1]), Math.max(r[2], b[2]), Math.max(r[3], b[3])])), 900); }
  else if (a.k === 'pin') { await show(a.v, a.ft || 60); pick({ pin: a.v, t: a.t, n: a.n }); }
  else if (a.k === 'address') { try { const xy = await locate(a); await show(xy, 22); pick({ pin: xy, t: a.t, n: a.n }); } catch { say('The address lookup did not answer. Try it again.'); } }
  else if (a.k === 'ferry') { await app.boats().catch(() => {}); const f = D.ferries?.by.get(a.v); if (!f) return say('The ferries did not load. Try it again.'); if (!S.on.ferries) app.layer('ferries'); if (S.time <= f.a) app.set(END - 1); pick({ ferry: f.i, T: S.time }); await still(); map.fit(wide(app.ferry.box(f), f.m > 1 ? 6000 : 9000), 900); }
  else if (a.k === 'sign') { await app.silver().catch(() => {}); const g = D.signs?.by.get(a.v); if (!g) return say('The markers did not load. Try it again.'); if (!S.on.signs) app.layer('signs'); if (S.time <= g.from) app.set(END - 1); pick({ sign: g.i, T: S.time }, [g.x, g.y]); await still(); map.fly({ x: g.x, y: g.y, k: zoom(30) }, 900); }
  else if (a.k === 'signs') { await app.silver().catch(() => {}); if (!S.on.signs) app.layer('signs'); const c = map.cam, g = D.signs?.list.filter(g => g.from < S.time).reduce((a, b) => Math.hypot(b.x - c.x, b.y - c.y) < Math.hypot(a.x - c.x, a.y - c.y) ? b : a); if (g) { pick({ sign: g.i, T: S.time }, [g.x, g.y]); await still(); map.fly({ x: g.x, y: g.y, k: zoom(Math.min(150, map.feet())) }, 900); } }
  else if (a.k === 'ride') app.ride(); else if (a.k === 'road') app.road();
  else if (a.k === 'me') me();
}
const around = lines => { const r = [1e9, 1e9, -1e9, -1e9]; for (const a of lines) for (let i = 0; i < a.length; i += 2) { r[0] = Math.min(r[0], a[i]); r[1] = Math.min(r[1], a[i + 1]); r[2] = Math.max(r[2], a[i]); r[3] = Math.max(r[3], a[i + 1]); } return r; };
const inRoute = (r, i) => (r.set ||= new Set(r.ids)).has(i);
export async function reveal(i) { const o = D.olds, all = o.gone.has(i) ? gone.pieces(o.gone.get(i)) : [i], p = o.net.points(all.reduce((a, b) => o.m[b] > o.m[a] ? b : a)), j = (p.length >> 2) * 2; if (!S.on.gone) app.layer('gone'); app.set(END - 1); pick({ old: i, T: S.time }, [p[j], p[j + 1]]); await still(); app.map.fit(wide(gone.boxOf(all)), 900); } // a road that is gone, as the dashes it is today
const still = () => new Promise(requestAnimationFrame);
async function latest(r) { if (r.ids.every(i => r.net.year[i] >= S.time)) app.set(END - 1); } // don't land on a year before the road was there
async function show(xy, ft) { app.map.fly({ x: xy[0], y: xy[1], k: zoom(ft) }, 900); await still(); }
function aboard([x, y], land) { // standing at a ferry, or out on the water: offer the ride
  const [h, o] = app.ferry?.around(x, y) || [], f = h && h.d < (land ? 5280 : app.ferry.reach(h.f)) && h.f; if (!f) return null;
  const b = el('button', { type: 'button', className: 'main', textContent: 'Ride along' }); b.addEventListener('click', () => app.ride({ find: true })); return el('div', {}, el('p', { className: 'why', textContent: `On ${o.d - h.d < 2640 ? 'a ferry' : `the ${app.ferry.named(f)}`}? The ride follows the boat and tells you what you’re passing.` }), el('div', { className: 'row' }, b));
}
export function me() {
  if (S.ride) return S.ride.me();
  if (!navigator.geolocation) return say('This browser won’t give your location.'); say('Finding you…', 11000);
  navigator.geolocation.getCurrentPosition(async p => { await rings().catch(() => {}); const xy = toPlane(p.coords.longitude, p.coords.latitude), u = unitAt(...xy); if (app.boats) await app.boats().catch(() => {}); const ferry = aboard(xy, u); if (!u && !ferry) return say('You are outside North Carolina, so there are no roads to show there.'); say(''); S.me = xy; await show(xy, 30); pick({ pin: xy, t: 'You are here', n: u ? `${u.n} County` : 'Out on the water', sea: !u, extra: ferry, signs: !!u }); }, () => say('Your location isn’t available. Check that this page is allowed to use it.'), { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
}

export function wire() {
  const q = $('#q'); q.addEventListener('input', () => { clearTimeout(soon); soon = setTimeout(search, 50, q.value); }); q.addEventListener('focus', () => { if (q.value) q.select(); search(q.value); }); q.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== q) { $('#hits').hidden = true; q.setAttribute('aria-expanded', false); } }, 150));
  q.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!found.length) return; mark = (mark + (e.key === 'ArrowDown' ? 1 : -1) + found.length + (mark < 0 && e.key === 'ArrowUp' ? 1 : 0)) % found.length; [...$('#hits').children].forEach((li, i) => { li.setAttribute('aria-selected', i === mark); if (i === mark) { q.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); } }); }
    else if (e.key === 'Enter') { e.preventDefault(); if (soon) search(q.value); if (found.length) choose(Math.max(0, mark)); else eager = turn; } else if (e.key === 'Escape') { e.stopPropagation(); if (q.value) { q.value = ''; search(''); } else { q.blur(); S.drive?.cancel(); } }
  });
  $('#find').addEventListener('submit', e => e.preventDefault()); $('#clear').addEventListener('pointerdown', e => e.preventDefault()); $('#clear').addEventListener('click', () => { if (S.drive && !q.value) return S.drive.cancel(); q.value = ''; q.focus(); search(''); if (!S.drive) pick(null); }); $('#me').addEventListener('click', me); if (!navigator.geolocation) $('#me').hidden = true;
  addEventListener('keydown', e => { if (e.key === '/' && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName) && !$('#about').open) { e.preventDefault(); q.focus(); } });
}
