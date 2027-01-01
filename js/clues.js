// What shows the age of a road with no date on file: the state's own county maps, USGS maps, bridges, houses, the SR numbers next to
// it, and what the state wrote and printed at the time. pipeline/roads.py packs all of it into data/clues.json.
import { COUNTIES, D, later, mi, num } from './core.js';
import { unstep } from './geo.js';

const KEYS = ['seen', 'part', 'missing', 'bridge', 'paved', 'houses', 'number', 'has', 'lacks']; // has and lacks: the first county map that has it, and the last that does not
export const clues = () => later('clues.json', d => { let n = 0; for (const k of KEYS) d[k] = unstep(d[k]); d.at = d.on.map(s => new Map(Array.from(unstep(s), i => [i, n++]))); return d; });
const side = road => road.kind === 'sr' ? 1 : 0;
export function clue(d, road, i) { // for one section with no date, or null
  const n = d?.at[side(road)].get(i); if (n === undefined) return null;
  const c = { y: road.net.year[i], why: d.why[n], note: d.words[n]?.[0] || '', sub: d.words[n]?.[1] || '', told: d.told[n] === undefined ? null : report(d, d.told[n]) }; for (const k of KEYS) c[k] = d[k][n];
  const k = road.kind === 'sr' ? road.k : D.main.k[i] - 1; c.sheets = { [c.has]: sheet(d, c.has, k), [c.lacks]: sheet(d, c.lacks, k) }; return c;
}
// NCDOT's books of county maps, open at the county's page
export const MAPS = 'https://xfer.services.ncdot.gov/imgdot/DOTCountyMaps/historic/';
const sheet = (d, y, k) => { const m = d.maps[y], p = m?.[2][k]; return p ? { t: `The map (${m[1]}\u00a0MB\u00a0PDF)`, href: `${MAPS}${m[0]}#page=${p}` } : null; };
// news of particular roads, in the State Highway Commission's own magazine and newsletter of 1946 to 1968 and in old newspapers
const report = (d, n) => { const [routes, at, y, when, t, issue, item] = d.news[n], paper = item.startsWith('lccn/'); return { n, routes, at, y, when: when || `${y}`, t, paper, src: { t: issue, href: paper ? `https://newspapers.digitalnc.org/${item}/` : `https://archive.org/details/${item}` }, key: `news ${n}`, extra: true }; };
export function reports(d, road) { // the news of one route, for its full story; the same words are never told twice
  const told = new Set(); if (!d || road.kind === 'sr') return [];
  return d.news.map((_, n) => report(d, n)).filter(r => r.routes.includes(road.name) && !told.has(r.t) && told.add(r.t));
}
const day = (s, year = true) => new Date(`${s}T12:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });

export const older = c => c.seen > 0 && c.seen <= c.lacks; // a USGS map has it before the county map that leaves it out
// the year block of the pop-up, when a clue gave the year
export function moment(c, road, y, built = []) {
  if (c.why === 'p') { const p = built.find(p => p.y === y); return { y, when: p?.st === 'by' ? `By ${y}` : `${y}`, t: p ? `${sentence(p)}.` : 'The state is at work here, going by its own reports.', key: `clue ${y}` }; }
  if (c.why === 'g') return c.told;
  const to = c.told && (!c.has || c.told.y < c.has) ? c.told.y : c.has; // a newspaper can have it among the state's roads before the county map does
  const m = {
    b: [`About ${y}`, 'Built, going by its bridges.'], o: [`${y}`, () => `The state puts ${road.name} on this new road, by an ordinance of ${day(c.note)}.`], h: [/\ds?$/.test(c.note) ? '1950s' : `${y}`, `${c.note}.`],
    n: [`About ${y}`, 'Added to the state’s roads, going by the SR numbers next to it.'], l: [`About ${y}`, 'Built, going by the houses on it.'], m: [`${c.missing} to ${c.seen}`, 'Built somewhere in these years, going by old maps.'],
    c: [c.lacks && to ? `${c.lacks} to ${to}` : to ? `By ${to}` : c.lacks ? `After ${c.lacks}` : `About ${y}`, road.kind === 'sr' ? to !== c.has ? 'The state takes it on, going by its county maps and the newspaper.' : 'The state takes it on, going by its own county maps.' : older(c) ? 'The state takes this road on, going by its county maps. There was a road here before that.' : 'The road is built along this line, going by the state’s county maps.'], k: ['1931', 'The state takes over the county roads in July, and this was one of them. The survey of 1930 has it as a county road.'],
    v: ['By 1930', `Already a state highway, on the survey the state made of every county’s roads.`],
    w: [`About ${y}`, () => `The state takes it on about when ${c.note} joins, the road it comes off of.`],
    s: [`By ${y}`, 'On a map by now, the first one we have that shows it.'], a: [`After ${c.missing}`, 'Built after the last map we have, which leaves it out.'], r: [`${y}`, `The state road board adds it to the system in ${c.note}${c.sub ? `, with ${c.sub}` : ''}.`]
  }[c.why];
  return m ? { y, when: m[0], t: typeof m[1] === 'function' ? m[1]() : m[1], key: `clue ${y}` } : null;
}

// the list in the pop-up: a year and what it shows, oldest first
export function facts(c, road, built) {
  const told = new Set(), out = [...built].sort((a, b) => a.y - b.y).map(p => [p.y, p.st === 'by' ? `By ${p.y}` : p.y, `${sentence(p)}.${p.route && !told.has(p.route) && told.add(p.route) ? ` It is Route ${p.route} then.` : ''}`]), add = (y, t, src) => y && out.push([y, y, t, src]);
  if (c) {
    if (c.missing) { add(c.missing, 'Not on the USGS map yet.'); add(c.seen, 'On the USGS map.'); }
    else if (c.part) { add(c.part, 'Part of it is on the USGS map.'); add(c.seen, 'All of it, or nearly, is on the map.'); }
    else add(c.seen, 'On the USGS map.');
    if (c.lacks) add(c.lacks, c.lacks === 1930 ? 'Not on the survey the state made of every county’s roads.' : road.kind === 'sr' ? 'Not one of the state’s roads yet, going by its county map.' : 'The state’s county map has no road along this line yet.', c.sheets[c.lacks]);
    if (c.has === 1930) add(1930, road.kind === 'sr' ? 'On the county road survey the state made the year before the takeover.' : c.why === 'k' ? 'A county road, on the survey the state made the year before the takeover.' : 'A state highway by now, on the state’s survey of every road in the county.', c.sheets[1930]); else if (c.has) add(c.has, road.kind === 'sr' ? 'One of the state’s roads, going by its county map.' : 'On the state’s county map.', c.sheets[c.has]);
    if (c.why === 'w') add(c.y, `The road it comes off of, ${c.note}, joins the system.`);
    if (c.why === 'h') out.push([c.y, /\ds?$/.test(c.note) ? '1950s' : c.y, `${c.note}.`]);
    if (c.told) out.push([c.told.y, c.told.when, c.told.paper ? 'In the newspaper:' : 'In the state’s own road news:', c.told.src]);
    if (c.why === 'o') add(+c.note.slice(0, 4), `A state ordinance of ${day(c.note, false)} puts ${road.name} on it.`);
    if (c.bridge) { if (c.missing || c.why === 'b') add(c.bridge, 'Its bridges are built.'); else if (c.bridge < (c.part || c.seen || 9999)) add(c.bridge, 'The oldest bridge on it is built.'); }
    add(c.houses, `The houses on it start about here${c.sub ? `, in ${c.sub}` : ''}.`); add(c.number, 'The SR numbers next to it are given out about now.'); add(c.paved, 'Paved for the first time.');
  }
  return out.sort((a, b) => a[0] - b[0]);
}
const LAST = { c: y => `No record gives the year, so it is drawn from ${y}.`, k: () => '', v: () => 'The survey does not say since when, so it is drawn from 1930.', w: y => `It is drawn from ${y}, like that road.`, b: y => `It is drawn from ${y}, like its bridges.`, o: () => '', h: () => '', n: y => `It is drawn from ${y}, like the roads numbered next to it.`, l: y => `It is drawn from ${y}, when the houses start.`, m: y => `It is drawn from ${y}, about halfway between the two maps.`, s: y => `It is drawn from ${y}, the first map that shows it.`, a: y => `It is drawn from ${y}, the year after that map.`, r: () => '', g: (y, c) => `It is drawn from ${y}, going by the ${c.told.paper ? 'newspaper' : 'state’s own report'}.`, p: y => `It is drawn from ${y}, when the state worked on it.` };
export const because = (c, y) => LAST[c.why]?.(y, c);

// --- the state's own reports of 1922, 1924 and 1926, which list the road projects county by county ---
export const REPORTS = { 1922: 'biennialreporto1922nort', 1924: 'biennialreporto1924nort', 1926: 'biennialreporto1926nort' };
const MADE = { 'sand-clay': 'sand and clay', topsoil: 'topsoil' };
const project = (d, n) => { const [county, no, y, st, from, to, miles, surface, cost, route, report] = d.projects[n]; return { n, k: COUNTIES.indexOf(county), no, y, st, from, to, miles, made: surface.split('/').filter(Boolean).map(s => MADE[s] || s).join(' and '), dirt: surface === 'graded', cost, route, report }; };
const DOES = { done: ['finishes', 'finishes grading'], by: ['has finished', 'has finished grading'], way: ['is building', 'is grading'] }, money = n => n ? `, for $${num(Math.round(n / 1000) * 1000)}` : '';
const size = p => p.dirt || !p.made ? mi(p.miles) : `${mi(p.miles)} of ${p.made}`, sentence = p => `The state ${DOES[p.st][+p.dirt]} ${size(p)} from ${p.from} to ${p.to}${money(p.cost)}`;
export const projects = (d, road, i) => (d?.built[side(road)][i] || []).map(n => project(d, n));
export function projectEvents(d, road, length) { // for the full story: the ones that are mostly on this road, one event for each year
  const on = new Map(); for (const i of road.ids) for (const n of d?.built[side(road)][i] || []) on.set(n, (on.get(n) || 0) + length(i));
  const by = new Map(); for (const [n, m] of on) { const p = project(d, n); if (m < p.miles * .5 && m < 3) continue; const key = `${p.y} ${p.st}`; if (!by.has(key)) by.set(key, []); by.get(key).push(p); }
  return [...by.values()].map(L => {
    const [a] = L, old = L.every(p => p.route && p.route === a.route) ? ` It is Route ${a.route} then.` : '', many = ['', '', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][L.length] || L.length;
    const t = L.length === 1 ? sentence(a) : `The state ${DOES[a.st][0]} ${many} stretches: ${L.map(p => `${p.from} to ${p.to} (${p.dirt ? `${mi(p.miles)}, grading` : size(p)}${money(p.cost)})`).join('; ')}`;
    return { y: a.y, when: a.st === 'by' ? `By ${a.y}` : `${a.y}`, at: [...new Set(L.map(p => p.k))], extra: true, t: `${t}.${old}` };
  });
}
