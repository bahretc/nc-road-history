// The story of a road: what the files in stories/ say about it, or, for a road with no story there, what the data says.
import { D, END, TAKEOVER, COUNTIES, num, mi, plural, bridges, trails, CHEROKEE, rings, townNear, boxOf, boxOfCounty, grow, NOWHERE } from './core.js';
import { clues, clue, moment, projectEvents, reports, older, MAPS } from './clues.js';
import { why } from './why.js';
import { olds, moves } from './gone.js';

const text = async f => { const r = await fetch(`stories/${f}.txt`); if (!r.ok) throw Error(`${f} ${r.status}`); return r.text(); };
const plain = t => t.replace(/\r/g, '').replace(/^#.*\n?/gm, '');
const wiki = title => title ? `https://en.wikipedia.org/wiki/${encodeURIComponent(title.trim().replace(/ /g, '_')).replace(/%2C/g, ',').replace(/%3A/g, ':')}` : '';

let ready = null;
export const stories = () => ready ||= Promise.all(['interstate', 'us', 'nc', 'meanwhile'].map(text)).then(([i, us, nc, more]) => {
  const roads = new Map(), years = new Map();
  for (const b of plain([i, us, nc].join('\n\n')).split(/\n\s*\n/)) {
    const [head, lead, ...rest] = b.trim().split('\n'), [name, title] = head.split(' | '); if (!lead) continue;
    roads.set(name.trim(), { lead: lead.trim(), src: wiki(title), ev: rest.map(event).filter(Boolean) });
  }
  for (const l of plain(more).split('\n')) {
    const m = l.match(/^(\d{4}) (NC|US|World) (.+?)(?: \| (.+))?$/); if (!m) continue;
    const y = +m[1]; if (!years.has(y)) years.set(y, []); years.get(y).push({ y, at: m[2], t: m[3], src: wiki(m[4]) });
  }
  return { roads, years };
}).catch(e => { ready = null; throw e; });

function event(l) { // "1968 What happened. [Haywood,Buncombe]", or "1950s ..." for a decade
  const m = l.match(/^(\d{4})(s?) (.+?)(?: *\[([^\]]+)\])?\s*$/); if (!m) return null;
  const at = m[4] ? m[4].split(',').map(c => COUNTIES.indexOf(c.trim())).filter(k => k >= 0) : [];
  return { y: +m[1] + (m[2] ? 5 : 0), when: m[1] + m[2], t: m[3], at };
}

// what else went on in a year: one from North Carolina, then one from farther off. `used` keeps a story from repeating itself
export function meanwhile(st, y, n = 2, used = new Set(), farFirst = false) {
  let list = st.years.get(y) || [];
  if (!list.length) for (let k = 1; k < 4 && !list.length; k++) list = st.years.get(y - k) || st.years.get(y + k) || [];
  const near = list.filter(m => m.at === 'NC'), far = list.filter(m => m.at !== 'NC'), out = [], from = farFirst ? [far, near] : [near, far];
  for (let i = 0; out.length < n && (from[0].length || from[1].length); i++) { const m = (from[i % 2].length ? from[i % 2] : from[(i + 1) % 2]).shift(); if (!used.has(m.t)) out.push(m); }
  out.forEach(m => used.add(m.t));
  return out;
}

// --- which road ---
// A road is { key, name, kind, net, ids }: a numbered route, or a secondary road number in one county.
const roads = new Map();
export function route(name) {
  if (!D.main.routes.has(name)) return null;
  if (!roads.has(name)) roads.set(name, { key: name, name, kind: name[0] === 'I' ? 'i' : name.slice(0, 2).toLowerCase(), net: D.main.net, ids: D.main.routes.get(name) });
  return roads.get(name);
}
export function secondary(d, n, k) { // d is names.json; k counts counties from 1
  const key = `SR ${n} ${COUNTIES[k - 1]}`; if (roads.has(key)) return roads.get(key);
  const ids = []; for (let i = 0; i < d.num.length; i++) if (d.num[i] === n && d.k[i] === k) ids.push(i); if (!ids.length) return null;
  const by = new Map(); for (const i of ids) { const s = d.s[d.n[i]]; if (s) by.set(s, (by.get(s) || 0) + d.m[i]); }
  const street = [...by].sort((a, b) => b[1] - a[1])[0]?.[0] || '', road = { key, name: `SR ${n}`, street, kind: 'sr', n, k: k - 1, net: D.back.net, ids, miles: ids.reduce((s, i) => s + d.m[i], 0) / 100 };
  roads.set(key, road); return road;
}

// --- its story ---
const dated = (road, i) => road.net.how[i] < 2;
export function summary(road, st) { return { lead: '', src: '', ev: [], ...(st.roads.get(road.name) || (road.kind === 'sr' ? srLead(road) : dataStory(road, st))) }; }

const KIND = [
  [/Business$/, m => `A business route is usually the old main road through town. It gets its own sign when ${m} moves to a bypass.`],
  [/Alternate$/, m => `An alternate route is another way to go, often the road ${m} used before it moved.`],
  [/Bypass$/, m => `The way around town, signed apart from the main ${m}.`],
  [/Truck$/, m => `The way trucks are sent, where ${m} itself is steep, narrow or busy.`],
  [/CTR$/, m => `A short road that ties into ${m}.`]
];
const parent = n => n.replace(/ (Business|Alternate|Bypass|Truck|CTR)$/, '');
export const mainOf = road => { const p = parent(road.name); return p !== road.name && D.main.routes.has(p) ? p : null; };
function dataStory(road, st) { // business routes and the like: the years on file by county, and what the main route did there
  const d = D.main, by = new Map(), all = new Set(); let total = 0, none = 0;
  for (const i of road.ids) { const k = d.k[i] - 1, m = d.m[i] / 100; total += m; all.add(k); if (!dated(road, i)) { none += m; continue; } const key = `${d.y[i]} ${k}`; by.set(key, (by.get(key) || 0) + m); }
  const where = [...all].map(k => COUNTIES[k]), rule = KIND.find(([r]) => r.test(road.name)), up = parent(road.name), sizes = [...by].sort((a, b) => b[1] - a[1]), big = sizes.filter(([, m]) => m >= .3).slice(0, 8);
  const ev = (big.length ? big : sizes.slice(0, 1)).map(([key, m]) => { const [y, k] = key.split(' ').map(Number); return { y, when: String(y), at: [k], t: `${mi(m)} built or added in ${COUNTIES[k]} County, going by NCDOT’s file.` }; });
  for (const e of st.roads.get(up)?.ev || []) if (e.at.some(k => all.has(k))) ev.push({ ...e, t: e.t.includes(up) ? e.t : `${up}: ${e.t}`, kin: true });
  if (none > total * .4) { const y = Math.min(...road.ids.filter(i => !dated(road, i)).map(i => d.y[i])); ev.push({ y, when: String(y), at: [], t: `Most of this road has no date on file. It is drawn from here on, ${y === 1921 ? 'when the state highway system began' : y < TAKEOVER ? `when the number ${up} was first used` : 'when the state took over the county roads'}.` }); }
  ev.sort((a, b) => a.y - b.y || !!a.kin - !!b.kin);
  return { lead: `${rule ? rule[1](parent(road.name)) + ' ' : ''}This one is ${mi(total)} long, in ${list(where)} ${where.length > 1 ? 'counties' : 'County'}.`, src: '', ev };
}
const list = a => a.length < 2 ? a.join('') : a.length > 6 ? `${a.length}` : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`;

// secondary roads: the state's own story, with this road's dates and bridges put in
const joined = road => { const by = new Map(); for (const i of road.ids) { if (road.net.how[i] === 2) continue; const y = dated(road, i) ? D.back.y[i] : 0; by.set(y, (by.get(y) || 0) + length(road.net, i)); } return by; };
const length = (net, i) => { const p = net.points(i); let s = 0; for (let j = 2; j < p.length; j += 2) s += Math.hypot(p[j] - p[j - 2], p[j + 1] - p[j - 1]); return s / 5280; };
const dirt = road => road.ids.reduce((s, i) => s + (D.back.h[i] > 3 ? length(road.net, i) : 0), 0);
function srLead(road) {
  const rough = dirt(road), whole = road.ids.reduce((s, i) => s + length(road.net, i), 0), r = boxOf(road.net, road.ids), t = townNear((r[0] + r[2]) / 2, (r[1] + r[3]) / 2);
  return { lead: `A secondary road in ${COUNTIES[road.k]} County${t ? ` near ${t.n}` : ''}, ${mi(road.miles)} long${rough > whole * .95 ? ' and still unpaved' : rough > .1 ? `, with ${mi(rough)} still unpaved` : ''}.` };
}
export async function full(road, st) { // everything, for the long version
  const s = summary(road, st), cl = await clues().catch(() => null), older = [...await under(road), ...(await olds().catch(() => null) ? moves(road) : [])]; if (road.kind !== 'sr') { const w = withRecords(road, s, cl); return older.length ? { ...w, ev: [...w.ev, ...older].sort((a, b) => a.y - b.y) } : w; }
  const told = new Set(), reason = y => { const w = y > TAKEOVER && why(y, road); if (!w || told.has(w.t)) return null; told.add(w.t); return w; }; // each reason once
  const at = [road.k], c = COUNTIES[road.k], ev = [...projectEvents(cl, road, i => length(road.net, i)), ...older], add = (y, t, more) => ev.push({ y, when: String(y), t, at, ...more }), by = joined(road), pop = (await rings().catch(() => null))?.pop[1920]?.[c], late = guessed(road, cl), old = by.get(0) || 0, sure = road.ids.reduce((m, i) => m + (clue(cl, road, i)?.has === 1930 ? length(road.net, i) : 0), 0) > old * .8, ys = Math.min(...road.ids.map(i => road.net.year[i])); // on the survey of 1930; the first year any of it is drawn
  add(1921, `The state highway system begins, but only for main roads. The rest are left to the counties${pop ? `, and ${c} County has ${num(pop)} people to pay for them` : ''}.`);
  add(TAKEOVER, `The state takes over the county roads in July, about 47,000 miles of them, to lift the cost off the counties in the Depression.${by.has(TAKEOVER) || (old > .05 && sure) ? ' This road is one of them.' : old > .05 ? ' This road is most likely one of them.' : ''}`);
  for (const [y, m] of [...by].filter(([y, m]) => y > TAKEOVER && (m >= .25 || m > road.miles * .3)).sort((a, b) => b[1] - a[1]).slice(0, 4)) { const w = reason(y); add(y, `${m > road.miles * .9 ? 'This road is' : `${mi(m)} of this road ${m === 1 ? 'is' : 'are'}`} built, or handed over to the state.${w ? ` ${w.t}` : ''}`, { src: w?.src }); }
  for (const g of late) { const w = !g.src && reason(g.y); add(g.y, `${g.miles > road.miles * .9 ? '' : `${mi(g.miles)} of it: `}${g.t}${w ? ` ${w.t}` : ''}`, { when: g.when, key: g.key, src: g.src || w?.src }); }
  for (const [y, t, src] of seen(road, cl)) add(y, t, { src });
  add(1949, 'Voters approve $200 million to fix up and pave the old county roads. By 1953 the state has 15,000 more miles of pavement.');
  if (ys < 1959) add(1959, 'The state gives every secondary road a four-digit number and starts putting up the signs. Until then one road could go by three or four names.', { src: { t: 'The Pilot, October 22, 1959', href: 'https://newspapers.digitalnc.org/lccn/sn92073968/1959-10-22/ed-1/seq-15/' } });
  if (road.miles >= .5) add(1989, 'The Highway Trust Fund is set up. Part of the money is for paving about 10,000 miles of dirt road.');
  try {
    const b = await bridges(), box = boxOf(road.net, road.ids), found = [];
    for (let i = 0; i < b.year.length; i++) { const x = b.xy[i * 2], y = b.xy[i * 2 + 1]; if (x < box[0] - 400 || x > box[2] + 400 || y < box[1] - 400 || y > box[3] + 400 || !new RegExp(`\\b(SR ?)?${road.n}\\b`).test(b.on[i])) continue; found.push(i); }
    for (const i of found.sort((p, q) => b.len[q] - b.len[p]).slice(0, 3)) ev.push({ y: b.year[i], when: String(b.year[i]), at, box: [b.xy[i * 2] - 3000, b.xy[i * 2 + 1] - 3000, b.xy[i * 2] + 3000, b.xy[i * 2 + 1] + 3000], t: `Today’s bridge over ${b.over[i]} is built${b.len[i] ? `, ${num(b.len[i])} feet long` : ''}.` });
  } catch {}
  return { ...s, ev: ev.sort((a, b) => a.y - b.y) };
}

// the old trail or wagon road that a road still runs on, where the Army surveyed them
async function under(road) {
  const k = i => road.kind === 'sr' ? road.k : D.main.k[i] - 1, ids = road.ids.filter(i => CHEROKEE.has(k(i))), tr = ids.length ? await trails().catch(() => null) : null, by = new Map();
  for (const i of tr ? ids : []) { const t = tr.on[road.kind === 'sr' ? 1 : 0].get(i); if (t) by.set(t, (by.get(t) || new Set()).add(k(i))); }
  return [...by].map(([t, at]) => ({ y: t.y, when: t.when, t: t.on, at: [...at], extra: true, src: { t: t.s[0], href: t.s[1] } }));
}

const BOOKS = { t: 'NCDOT’s old county maps', href: MAPS };
// a secondary road with no date on file: the parts a clue dates, and what old maps and NCDOT's list of paving jobs add
function guessed(road, cl) {
  const by = new Map(); for (const i of road.ids) { const c = road.net.how[i] === 2 && clue(cl, road, i), m = c && c.why !== 'p' && moment(c, road, road.net.year[i]); if (!m) continue; const g = by.get(m.key + m.t) || { ...m, miles: 0 }; g.miles += length(road.net, i); by.set(m.key + m.t, g); }
  return [...by.values()].sort((a, b) => b.miles - a.miles).slice(0, 3);
}
function seen(road, cl) {
  const maps = new Map(), paved = new Map(), county = new Map(), not = new Map(), papers = new Map();
  for (const i of road.ids) { const c = clue(cl, road, i); if (!c) continue; const m = length(road.net, i); if (c.seen) maps.set(c.seen, (maps.get(c.seen) || 0) + m); if (c.has) county.set(c.has, (county.get(c.has) || 0) + m); if (c.lacks) not.set(c.lacks, (not.get(c.lacks) || 0) + m); if (c.paved) paved.set(c.paved, (paved.get(c.paved) || 0) + m); if (c.told && c.why !== 'g') papers.set(c.told.key, c.told); }
  const out = [], y = Math.min(...maps.keys()); if (maps.size) out.push([y, maps.get(y) > road.miles * .8 ? 'It is on the USGS map from this year, so it was here by then.' : 'Part of it is on the USGS map from this year.']);
  if (not.size) { const y = Math.max(...not.keys()); if (not.get(y) > road.miles * .8) out.push([y, 'The state’s county map leaves it out, so it is not one of the state’s roads yet.', BOOKS]); }
  if (county.size) { const y = Math.min(...county.keys()), all = county.get(y) > road.miles * .8; out.push([y, y === 1930 ? `${all ? 'It' : 'Part of it'} is on the state’s survey of every county road, made the year before the takeover.` : `${all ? 'It' : 'Part of it'} is on the state’s county map from this year.`, BOOKS]); }
  for (const [y, m] of [...paved].sort((a, b) => b[1] - a[1]).slice(0, 2)) if (m > .1) out.push([y, m > road.miles * .8 ? 'It is paved for the first time.' : `${mi(m)} of it ${m === 1 ? 'is' : 'are'} paved for the first time.`]); for (const r of papers.values()) out.push([r.y, r.t, r.src]); return out;
}
// Interstate, US and NC routes: the state's 1920s projects, its own road news and its later ordinances go in with the published history
function withRecords(road, s, cl) {
  if (!cl) return s; const d = D.main, ev = [...projectEvents(cl, road, i => d.m[i] / 100), ...reports(cl, road)], by = new Map();
  for (const i of road.ids) { const c = road.net.how[i] === 2 && clue(cl, road, i); if (c?.why !== 'o') continue; const k = d.k[i] - 1, key = `${c.note} ${k}`, g = by.get(key) || { ...moment(c, road, road.net.year[i]), at: [k], extra: true, miles: 0 }; g.miles += d.m[i] / 100; by.set(key, g); }
  for (const g of by.values()) if (![...s.ev, ...ev].some(e => e.at.includes(g.at[0]) && Math.abs(e.y - g.y) < 2)) ev.push({ ...g, t: `The state puts ${road.name} on ${mi(g.miles)} of new road in ${COUNTIES[g.at[0]]} County${g.t.slice(g.t.indexOf(', by'))}` });
  const moved = new Map(); for (const i of road.ids) { // built along a new line between two of the state's county maps
    const c = road.net.how[i] === 2 && clue(cl, road, i); if (c?.why !== 'c' || !c.has || !c.lacks) continue; const k = d.k[i] - 1, key = `${c.lacks} ${c.has} ${k}`, g = moved.get(key) || { c, y: road.net.year[i], k, m: 0 }; g.m += d.m[i] / 100; moved.set(key, g); }
  for (const { c, y, k, m } of moved.values()) if (m >= 1 && ![...s.ev, ...ev].some(e => e.at.includes(k) && !e.kin && e.y > c.lacks - 1 && e.y <= c.has + 1)) ev.push({ y, when: `${c.lacks} to ${c.has}`, at: [k], extra: true, t: `${mi(m)} of today’s ${road.name} in ${COUNTIES[k]} County ${older(c) ? `${m === 1 ? 'joins' : 'join'} the state’s roads` : `${m === 1 ? 'is' : 'are'} built`}. The state’s county map of ${c.lacks} has no road along that line, and the one of ${c.has} does.`, src: BOOKS });
  const light = new Map(); for (const i of road.ids) if (road.net.how[i] === 2 && clue(cl, road, i)?.why === 'k') light.set(d.k[i] - 1, (light.get(d.k[i] - 1) || 0) + d.m[i] / 100); // still county roads in 1930
  const was = [...light.values()].reduce((a, b) => a + b, 0), where = [...light].filter(([, m]) => m >= .3).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  if (was >= 1 && where.length) ev.push({ y: TAKEOVER, when: String(TAKEOVER), at: where, extra: true, t: `The state takes over the county roads in July, and ${mi(was)} of today’s ${road.name} are among them, in ${where.length > 6 ? `${where.length} counties` : `${list(where.map(k => COUNTIES[k]))} ${where.length > 1 ? 'counties' : 'County'}`}.`, src: BOOKS });
  return ev.length ? { ...s, ev: [...s.ev, ...ev].sort((a, b) => a.y - b.y), extra: true } : s;
}

// the event that best fits one section of the road: the same county, and within a year of the date on file
const apart = (e, y) => e.when.endsWith('s') && y >= e.y - 5 && y < e.y + 5 ? .5 : Math.abs(e.y - y);
export function eventFor(road, s, i, c = null, built = []) { // c: the clue for a section with no date, and the state projects on it
  const guess = c && moment(c, road, road.net.year[i], built); if (road.kind === 'sr') return guess;
  const d = D.main, k = d.k[i] - 1, how = road.net.how[i], y = road.net.year[i], here = s.ev.filter(e => e.at.includes(k)), own = t => ({ y, when: String(y), t, at: [k], own: true });
  if (c?.why === 'g') return s.ev.find(e => e.key === guess.key) || guess;
  if (guess) return here.filter(e => apart(e, y) <= 1 && !e.extra).sort((a, b) => apart(a, y) - apart(b, y))[0] || { ...guess, at: [k], own: true };
  if (how < 3) {
    const e = here.filter(e => apart(e, y) <= 1).sort((a, b) => apart(a, y) - apart(b, y))[0], alone = road.ids.every(q => d.k[q] === k + 1); // on a loop inside one county, the county says little about which part
    if (how === 1) return e && e.y === y && !alone ? e : own(`This section opens: ${d.doc[d.d[i]]}.`);
    return e || (how === 2 ? own('The nearest dated piece of this freeway is built, or joins the state system.') : own('This section is built, or joins the state system.'));
  }
  const first = s.ev.filter(e => !e.extra && !e.kin && e.y <= TAKEOVER); // no date usually means the oldest line of the road
  if (!here.some(e => e.kin)) {
    const e = first.find(e => e.at.includes(k)) || first.find(e => !e.at.length); if (e) return e;
    if (c?.has === 1930) { const n = s.ev.find(e => !e.extra); return { ...own(`Already a state highway, on the survey the state made of every county’s roads.${road.kind === 'us' && n?.y > TAKEOVER ? ` The number ${road.name} came later.` : ''}`), y: 1930, when: 'By 1930' }; }
  }
  return here.find(e => e.kin) || s.ev.find(e => !e.extra && (!e.at.length || e.at.includes(k))) || s.ev[0] || null;
}

// where on the map an event happened: the pieces built then, or the road's pieces in those counties, or the counties themselves
export function placeOf(road, e) {
  if (e.box) return e.box;
  const d = D.main, k = i => (road.kind === 'sr' ? road.k : d.k[i] - 1);
  if (!e.at.length || road.kind === 'sr') return boxOf(road.net, road.ids);
  const here = road.ids.filter(i => e.at.includes(k(i))), then = here.filter(i => dated(road, i) && Math.abs(road.net.year[i] - e.y) <= (e.when.endsWith('s') ? 5 : 1));
  if (then.length) return boxOf(road.net, then); if (here.length) return boxOf(road.net, here);
  return e.at.reduce((r, c) => grow(r, boxOfCounty(c)), NOWHERE);
}
// years that let the map keep step with a story: NCDOT often files a road the year after it opens, and a section with no date
// joins when the story first takes the route into its county
const COMES = /^(Extended|On the map|Numbered|Comes in|Starts|Built|Takes over|One of the first|On the first)/;
export function yearsFrom(road, s) {
  const fix = new Map(); if (road.kind === 'sr') return fix;
  const d = D.main, whole = s.ev.find(e => !e.at.length && COMES.test(e.t));
  for (const i of road.ids) {
    const k = d.k[i] - 1, y = road.net.year[i], here = s.ev.filter(e => e.at.includes(k) && !e.kin && !e.extra);
    if (dated(road, i)) { const e = here.find(e => e.y === y - 1); if (e && !here.some(q => q.y === y)) fix.set(i, e.y); }
    else if (road.net.how[i] === 3) { const e = here[0] && (!whole || here[0].y < whole.y) ? here[0] : whole; if (e && COMES.test(e.t)) fix.set(i, e.y); }
  }
  return fix;
}
export const span = road => { const y = road.ids.filter(i => dated(road, i)).map(i => road.net.year[i]); return y.length ? [Math.min(...y), Math.max(...y)] : null; };
export const lengthOf = road => road.kind === 'sr' ? road.miles : road.ids.reduce((s, i) => s + D.main.m[i], 0) / 100;
export { END, plural };
