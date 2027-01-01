// What NCDOT plans to build: its project list for 2026 to 2035 (see pipeline/stip.py), for the years of the slider after today.
// A project stands at the fiscal year its construction contract is due. The ones with no construction money have no year, and are dashed.
import { S, D, END, LAST, COUNTIES, app, later, json, num, plural, points, NOWHERE, grow } from './core.js';
import { ints, unstep } from './geo.js';
import { fromColumns, Net } from './net.js';

export const LIST = { t: 'NCDOT’s project list', href: 'https://www.ncdot.gov/initiatives-policies/Transportation/stip/Pages/about.aspx' };
const KIND = ['Road', 'Walking or biking', 'Rail', 'Transit', 'Airport', 'Ferry'];
export const money = k => k >= 1e6 ? `$${(k / 1e6).toFixed(1)} billion` : k >= 1e4 ? `$${num(k / 1e3)} million` : k >= 950 ? `$${(k / 1e3).toFixed(1).replace('.0', '')} million` : `$${num(k * 1e3)}`; // from thousands of dollars

export const plans = () => later('stip.json', d => {
  const n = d.tip.length, y = ints(d.y), cost = ints(d.cost), land = ints(d.land), cat = ints(d.cat), pn = unstep(ints(d.pn)), px = unstep(ints(d.px)), py = unstep(ints(d.py)), ln = unstep(ints(d.ln)), g = fromColumns(d.g), lines = [];
  for (let i = 0; i < g.n; i++) lines.push(g.xy.slice(g.off[i] * 2, g.off[i + 1] * 2));
  const jobs = d.tip.map((id, i) => ({ i, id, road: d.road[i], where: d.where[i], what: d.what[i], on: d.on[i] ? d.on[i].split(';') : [], s: +d.s[i], y: y[i] && y[i] + 2000, land: land[i] && land[i] + 2000, buying: d.rw[i] === '1', cost: cost[i], kind: +d.mode[i], k: [...d.k[i]].map(c => c.charCodeAt(0) - 40), cat: d.cats[cat[i]], xy: [], pts: [], box: NOWHERE }));
  ln.forEach((k, i) => jobs[k].xy.push(lines[i])); pn.forEach((k, i) => jobs[k].pts.push([px[i] * d.q, py[i] * d.q]));
  for (const j of jobs) { for (const a of j.xy) for (let i = 0; i < a.length; i += 2) j.box = grow(j.box, [a[i], a[i + 1], a[i], a[i + 1]]); for (const [x, y] of j.pts) j.box = grow(j.box, [x, y, x, y]); }
  const at = j => j.s === 0 ? Math.max(END - 1, j.y) : j.s === 3 ? END - 1 : j.s === 4 ? 0 : 9000, shown = [...ln].map((k, i) => [jobs[k], i]).filter(([j]) => at(j)), dots = [...pn].map((k, i) => [jobs[k], i]).filter(([j]) => at(j)); // the year it is drawn from: work under way or overdue stands at today
  const D_ = D.plans = { jobs, when: d.when, by: new Map(jobs.map(j => [j.id, j])), line: shown.map(([j]) => j), dot: dots.map(([j, i]) => ({ j, x: px[i] * d.q, y: py[i] * d.q })) };
  D_.net = new Net({ lines: shown.map(([, i]) => lines[i]), year: shown.map(([j]) => at(j)), cls: shown.map(([j]) => j.kind ? 1 : 0), how: shown.map(() => 0) });
  const on = D_.on = new Map(); for (const j of jobs) for (const r of j.on) (on.get(r) || on.set(r, []).get(r)).push(j);
  const P = app.map.painter; P.addNet('plans', D_.net); const firm = D_.dot.filter(p => at(p.j) < 9000); P.addDots('plans', firm.flatMap(p => [p.x, p.y]), firm.map(p => at(p.j)));
  D_.loose = { lines: shown.filter(([j]) => at(j) === 9000).map(([, i]) => lines[i]), dots: D_.dot.filter(p => at(p.j) === 9000).map(p => [p.x, p.y]) }; app.map.ask(); return D_;
});

// --- a year after today ---
export function year(y) { // the projects due in it, and what they come to
  const list = D.plans.jobs.filter(j => j.s === 0 && j.y === y); return { list, roads: list.filter(j => !j.kind).length, cost: list.reduce((a, j) => a + j.cost, 0), top: list.reduce((a, j) => j.cost > (a?.cost || 0) ? j : a, null) };
}
const first = j => j.where.split(/,|;| from | to /)[0];
export const title = j => !/^(New Route|Various)/.test(j.road) ? j.road : /^(SR|US|NC|I-|Routes|Locations|$)/.test(first(j)) ? j.road[0] === 'N' ? 'New road' : first(j) || j.road : first(j);
export const number = j => j.id.replace('-', '-\u2060'); // so it stays on one line
const short = j => /^(New Route|Various)/.test(j.road) ? title(j) === 'New road' ? number(j) : `the ${title(j)}` : j.road.replace(/ \(.*?\)/g, '').split(/ ?[;,/] ?/).slice(0, 2).join(' and ');
export function words(y, playing) {
  if (!D.plans) return 'Loading NCDOT’s project list.'; const { list, cost, top } = year(y), n = plural(list.length, 'project');
  if (playing) return `${y}: ${n} due to go to contract, about ${money(cost)} of work.`;
  return `${n} due to go to contract from July ${y - 1} to June ${y}, about ${money(cost)} of work.${list.length === 1 ? ` It is ${short(top)}.` : top ? ` The biggest is ${short(top)}, ${money(top.cost)}.` : ''}`;
}
export function figures(y) {
  if (!D.plans) return [['Projects due', '…'], ['On roads', '…'], ['Cost left', '…'], ['No money yet', '…']]; const { list, roads, cost } = year(y);
  return [['Projects due', num(list.length)], ['On roads', num(roads)], ['Cost left', money(cost)], ['No money yet', `${num(D.plans.jobs.filter(j => j.s === 1 || j.s === 2).length)}, dashed`]];
}

// --- under a finger ---
const shows = (j, T) => j.s === 1 || j.s === 2 ? S.on.loose : j.s !== 4 && S.on.plans && (j.s === 3 || j.y < T);
export function near(x, y, px, T) { // the projects at a spot, best first
  if (!D.plans || T <= END) return []; const ft = app.map.feet(), P = D.plans, out = new Map(), put = (j, v, x, y) => { const was = out.get(j); if (!was || v < was.v) out.set(j, { j, v, x, y }); };
  for (const h of P.net.within(x, y, px * ft, i => shows(P.line[i], T))) put(P.line[h.i], h.d / ft, h.x, h.y);
  for (const p of P.dot) { const d = Math.hypot(p.x - x, p.y - y) / ft; if (d < px + 3 && shows(p.j, T)) put(p.j, d - 5, p.x, p.y); }
  const due = j => j.s === 0 && j.y === T - 1; return [...out.values()].sort((a, b) => (a.v - due(a.j) * 5) - (b.v - due(b.j) * 5));
}

// --- what is coming on a road ---
const ahead = j => j.s === 3 ? 0 : j.s === 0 ? j.y : j.s === 4 ? 9999 : 9000;
export function coming(road, near = null) { // for a whole road, or for the part of it inside a box
  const key = road.kind === 'sr' ? `SR ${road.n} ${road.k}` : road.name, list = (D.plans?.on.get(key) || []).filter(j => j.s !== 4), R = 300;
  return list.filter(j => !near || (j.box[0] - R < near[2] && j.box[2] + R > near[0] && j.box[1] - R < near[3] && j.box[3] + R > near[1])).sort((a, b) => ahead(a) - ahead(b) || b.cost - a.cost);
}
export const when = j => j.s === 3 ? 'Now' : j.s === 0 ? j.y < END ? `Due ${j.y}` : String(j.y) : j.s === 4 ? 'No year' : 'No money';
const fiscal = y => `fiscal ${y}, July ${y - 1} to June ${y}`;
export function status(j) { // in a sentence or two
  if (j.s === 3) return 'Under construction, going by the list.'; if (j.s === 4) return 'On the list with no construction year.';
  if (j.s === 2) return 'Not funded. It has no construction year.'; if (j.s === 1) return 'It has money for early design only, and has to compete again for the rest. It has no construction year.';
  return j.y < END ? `The construction contract was due in ${fiscal(j.y)}. The list doesn’t say that work has started.` : `The construction contract is due in ${fiscal(j.y)}.`;
}
export const land = j => j.buying ? 'The state is buying the land now.' : j.land && j.s !== 3 && j.land >= END ? `Land buying is due to start in fiscal ${j.land}.` : '';
export const kind = j => KIND[j.kind];
export const counties = j => j.k.length > 3 ? `${j.k.length} counties` : j.k.length ? `${j.k.map(k => COUNTIES[k]).join(', ').replace(/, ([^,]*)$/, ' and $1')} ${j.k.length > 1 ? 'counties' : 'County'}` : '';
export const sentence = j => { const t = j.what || ''; return t ? t[0].toUpperCase() + t.slice(1) : ''; };
export const latest = LAST - 1;

// the same, as the last events of a road's story: dated ones in order, then the ones with no money
const AT = j => j.s === 0 ? Math.max(END - 1, j.y) : j.s === 3 ? END - 1 : LAST - 1;
export function events(road) {
  const all = coming(road), some = all.length > 16 ? [...all].sort((a, b) => b.cost - a.cost).slice(0, 15).sort((a, b) => ahead(a) - ahead(b) || b.cost - a.cost) : all, left = all.length - some.length;
  return some.map((j, i) => ({ y: AT(j), when: j.s === 0 ? j.y < END ? `Due in ${j.y}` : String(j.y) : j.s === 3 ? 'Now' : 'No year yet', at: j.k, box: [j.box[0] - 2000, j.box[1] - 2000, j.box[2] + 2000, j.box[3] + 2000], job: j, src: i ? null : LIST, t:
    `${j.s === 3 ? 'Under construction' : j.s === 0 ? j.y < END ? 'On the state’s project list, with no word that work has started' : 'Planned' : j.s === 1 ? 'Planned, with money for early design only' : 'Wanted, but not funded'}: ${lower(sentence(j))}${j.where ? ` ${j.where}${/[.]$/.test(j.where) ? '' : '.'}` : ''}${j.cost ? ` About ${money(j.cost)} left to pay for.` : ''} Project ${number(j)}.${left && i === some.length - 1 ? ` ${plural(left, 'smaller project')} on the list ${left === 1 ? 'isn’t' : 'aren’t'} shown.` : ''}` }));
}
const lower = t => /^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t;
export function only(jobs) { // in a story the map shows the road's own projects and no others
  const P = app.map.painter, dated = jobs.filter(j => j.s === 0 || j.s === 3), at = j => Math.min(AT(j), LAST - 1); P.dropNet('coming'); P.dropDots('coming'); if (!dated.length) return;
  const lines = dated.flatMap(j => j.xy.map(xy => [j, xy])), pts = dated.flatMap(j => j.pts.map(p => [j, p]));
  if (lines.length) P.addNet('coming', new Net({ lines: lines.map(l => l[1]), year: lines.map(([j]) => at(j)), cls: lines.map(([j]) => j.kind ? 1 : 0), how: lines.map(() => 0) })); if (pts.length) P.addDots('coming', pts.flatMap(p => p[1]), pts.map(([j]) => at(j)));
}

// --- finding one by its number, or by words in it ---
const NUMBER = /^(?:tip|stip|project)? ?(?!us|nc|sr|hwy|rt|rte)([a-z]{1,3})[- ]?(\d{2,5})([a-z]{0,3})$/;
export const numbered = q => { const m = q.toLowerCase().trim().match(NUMBER); return m && `${m[1]}-${m[2]}${m[3]}`.toUpperCase(); };
export function search(raw) {
  const id = numbered(raw); if (!D.plans) { if (id) plans().catch(() => {}); return []; }
  const row = (j, v) => ({ v, t: j.id, n: `${j.road}, ${j.s === 0 ? `due in ${j.y}` : ['', 'early design only', 'not funded', 'under construction', 'no year'][j.s]}`, icon: 'plan', act: { k: 'plan', v: j.id } });
  if (id) return D.plans.jobs.filter(j => j.id.startsWith(id)).slice(0, 8).map((j, i) => row(j, (j.id === id ? 118 : 90) - i * .1));
  const words = raw.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2); if (words.length < 2) return [];
  return D.plans.jobs.filter(j => { const t = `${j.road} ${j.where} ${j.what}`.toLowerCase(); return words.every(w => t.includes(w)); }).sort((a, b) => b.cost - a.cost).slice(0, 3).map((j, i) => row(j, 31 - i));
}
