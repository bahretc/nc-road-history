// The pop-up for whatever was tapped or found: a road, a town, a bridge, a railroad, a county, or a searched place.
import { $, el, S, D, app, DESK, COUNTIES, TAKEOVER, END, num, mi, plural, hear, say, names, trails, CHEROKEE, bridges, rings, unitAt, townNear, boxOf } from './core.js';
import { Net } from './net.js';
import { toLonLat } from './geo.js';
import { shield } from './shield.js';
import { stories, route, secondary, summary, eventFor, meanwhile, mainOf, lengthOf, span } from './stories.js';
import { clues, clue, facts, because, projects } from './clues.js';
import { why } from './why.js';
import * as plan from './plan.js';
import * as gone from './gone.js';

const CLASS = { i: 0, us: 1, nc: 2, sr: 3 };
let turn = 0, spot = null, side = '', size = [340, 200];

// --- lighting up a whole road on the map ---
export function light(road, alone = false, fix = null) { // fix: years to use in place of the ones on file, for some pieces
  const P = app.map.painter; if (road && !fix && S.focus?.road === road) { S.focus.alone = alone; return app.map.ask(); }
  P.dropNet('focus'); P.dropNet('part'); S.focus = null; if (!road) return app.map.ask();
  const { net, ids } = road, marks = [];
  const o = D.olds, old = o && road.kind !== 'sr' ? o.n.flatMap((n, i) => n === road.name ? [i] : []) : []; // and the stretches it has left since
  P.addNet('focus', new Net({ lines: [...ids.map(i => net.points(i)), ...old.map(i => o.net.points(i))], year: [...ids.map(i => fix?.get(i) ?? net.year[i]), ...old.map(i => o.from[i])], cls: [...ids.map(i => road.kind === 'sr' ? net.cls[i] : CLASS[road.kind]), ...old.map(() => CLASS[road.kind])], how: [...ids.map(i => net.how[i]), ...old.map(() => 0)], until: [...ids.map(() => 0), ...old.map(i => o.until[i])] }));
  for (const i of ids) { const p = net.points(i), j = (p.length >> 2) * 2, b = net.box.subarray(i * 4, i * 4 + 4); marks.push({ n: road.name, own: true, y: net.year[i], x: p[j], y0: p[j + 1], len: Math.hypot(b[2] - b[0], b[3] - b[1]) }); }
  S.focus = { road, alone, marks: marks.sort((a, b) => b.len - a.len) }; app.map.ask();
}

// a yellow edge on one section: 'part' for the one that was tapped, 'over' for the one under the mouse
export function mark(net, ids, key = 'part', what) { app.map.painter.dropNet(key); app.map.painter.addNet(key, new Net({ lines: ids.map(i => net.points(i)), year: ids.map(() => 1), cls: ids.map(i => net.cls[i]), how: ids.map(() => 0) })); app.map.ask(what); }

// --- the words ---
const ABBR = /(?:^|\s)(?:St|Mt|Dr|Jr|Sr|No|Gov|U\.S|N\.C)\.$/;
export function opening(t) { // the first sentence, or two short ones
  const parts = t.split(/(?<=[.!?][”"]?) (?=[A-Z“])/); let s = ''; for (const p of parts) { s += (s && ' ') + p; if (!ABBR.test(s) && s.length > 60) break; } return s;
}
export const tidy = t => t.replace(/\b(I|US|NC|SR)([- ])(?=\d)/g, (_, a, b) => b === '-' ? `${a}-\u2060` : `${a}\u00a0`); // keeps “I-85” and “NC 12” on one line
function whence(road, i, c) { // where a section's own year comes from; c is what else shows its age
  const h = road.net.how[i], y = road.net.year[i], none = c ? '' : 'This section has no date on file. ';
  if (c?.why !== '.' && because(c || {}, y) !== undefined) return because(c, y);
  if (road.kind === 'sr') return h > 1 ? c ? c.has === 1930 ? 'No date on file, but the survey of 1930 has it, so it came with the county roads in 1931.' : c.lacks === 1930 && c.has === 1936 ? 'The survey of 1930 leaves it out and the map of 1936 has it. NCDOT dates most roads like that to the takeover, so it is drawn from 1931.' : 'It was most likely one of the county roads the state took over in 1931, so it is drawn from then.' : `${none}It is drawn from 1931, when the state took over the county roads.` : y === TAKEOVER ? 'On file from the end of 1930, just before the takeover.' : '';
  const d = D.main, doc = d.doc[d.d[i]];
  if (h === 0) return `NCDOT’s file dates this section ${y}${doc ? `, project ${doc}` : ''}.`;
  if (h === 1) return 'That is a published opening date. NCDOT’s file has none here, or one that is years off.';
  if (h === 2) return `${none}It is drawn from ${y}, like the nearest dated freeway on the route.`;
  return `${none}It is drawn from ${y}, ${road.kind === 'us' ? 'when the state highway system began' : y < TAKEOVER ? 'when the number was first used' : 'when the state took over the county roads'}.`;
}
const oldMaps = (x, y, yr) => { const [lo, la] = toLonLat(x, y), q = `${la.toFixed(5)},${lo.toFixed(5)}`; return el('a', { href: `https://bahretc.github.io/old-maps/#${q},15,${Math.max(1895, yr)},${q}`, target: '_blank', rel: 'noopener', textContent: 'Old maps here' }); };
const toHere = (t, at) => S.drive ? '' : button('Drive to here', () => app.drive({ to: { t, at } }), { className: 'as-link' });
export const source = s => el('a', { href: s.href, target: '_blank', rel: 'noopener', textContent: s.t });
const button = (text, go, props = {}) => { const b = el('button', { type: 'button', textContent: text, ...props }); b.addEventListener('click', go); return b; };
const countyButton = (name, x, y) => button(`${name} County`, async () => { await rings().catch(() => {}); const u = unitAt(x, y, S.time) || unitAt(x, y); if (u) pick({ unit: u, T: S.time }, [x, y]); }, { className: 'as-link' });
export const chip = (name, go, label = name) => { const b = el('button', { type: 'button', className: 'chip' }, shield(name, 1.15)); b.setAttribute('aria-label', label); b.addEventListener('click', go); return b; };
export function alsoList(items) { return el('ul', {}, ...items.map(m => el('li', {}, m.src ? el('a', { href: m.src, target: '_blank', rel: 'noopener', textContent: tidy(m.t) }) : tidy(m.t)))); }

// --- filling it in ---
function show(title, body, { at = null, badge = null, told = '' } = {}) {
  const card = $('#card'), top = el('div', { className: 'top' }); if (badge) top.append(badge); top.append(el('h2', { textContent: title }));
  card.querySelector('.in').replaceChildren(top, ...body.filter(Boolean)); card.hidden = false; card.scrollTop = 0; spot = at; side = ''; card.classList.toggle('dock', !at);
  size = [card.offsetWidth, card.offsetHeight]; hear(told || card.querySelector('.in').textContent); uncover(); follow(); app.map.ask();
}
const p = (cls, ...kids) => el('p', { className: cls }, ...kids);

export function pick(what, at) {
  const card = $('#card'), my = ++turn; S.pick = null; $('tr[aria-selected=true]')?.removeAttribute('aria-selected');
  if (!what) { card.hidden = true; spot = null; light(null); app.link(); return; }
  if (what.main !== undefined || what.back !== undefined || what.road) return road(what, at, my);
  light(null);
  if (what.town) {
    const t = what.town, T = what.T ?? S.time, y = Math.min(2020, Math.floor((T - 1) / 10) * 10), n = y >= t.q ? t.count(y) : 0; S.pick = { at: t.at };
    show(t.n, [p('sub', countyButton(t.c, ...t.at)), p('', `${t.y ? `Incorporated in ${t.y}.` : 'NCDOT’s file has no year of incorporation, so it appears at its first head count.'} ${n ? `${num(n)} people in ${y}.` : ''}`), nearby(...t.at, what), p('foot', toHere(t.n, t.at), oldMaps(t.at[0], t.at[1], T - 1 | 0))], { at: at || t.at });
  } else if (what.bridge !== undefined) {
    const i = what.bridge; bridges().then(b => { if (my !== turn) return; const xy = [b.xy[i * 2], b.xy[i * 2 + 1]]; S.pick = { at: xy }; show(b.on[i], [p('sub', `Over ${b.over[i]}`), p('', `Built in ${b.year[i]}.${b.len[i] ? ` ${num(b.len[i])} feet long.` : ''}`), nearby(...xy, what), p('foot', oldMaps(xy[0], xy[1], b.year[i]))], { at: xy }); });
  } else if (what.rail) {
    const r = what.rail; S.pick = { xy: D.rail.filter(k => k.n === r.n && k.y <= r.y).map(k => k.xy) }; show(r.n ? `${r.n} Railroad` : 'Railroad', [p('', `Running by ${r.y}, the date of the first map that shows this piece.`)], { at });
  } else if (what.trail) { // an old trail or wagon road
    const t = what.trail; S.pick = { xy: t.xy }; if (S.time > 1921 && !S.on.trails) app.layer?.('trails');
    show(t.n, [p('sub', t.when), p('', tidy(t.t)), p('note', t.rough ? `A rough line. It joins the places the source names: ${[...new Set(t.by.map(b => b[0]))].filter(n => !/^The fork| line$/.test(n)).join(', ')}.` : 'This line is from the Army’s survey of 1837, as the National Park Service has mapped it. Some of today’s roads still run on it.'), p('foot', source({ t: t.s[0], href: t.s[1] }))], { at });
  } else if (what.unit) {
    const u = what.unit, T = what.T ?? S.time, y = app.map.census(T), n = app.map.people(u, T); S.pick = {};
    show(/Precinct/.test(u.n) ? u.n : `${u.n} County`, [p('sub', `${num(u.a)} square miles`), p('', `${n ? `${num(n)} people in ${y}, ${num(n / u.a)} to the square mile. ` : ''}These lines date from ${Math.floor(u.s)}${u.e < 9000 ? ` and changed in ${Math.floor(u.e + .01)}` : ''}.`)], { at });
  } else if (what.plan) { // something NCDOT plans to build
    const j = what.plan, one = j.pts[0] || null; S.pick = { xy: j.xy, at: j.xy.length ? null : one, plan: j }; if (S.time <= END) app.set(j.s === 0 ? Math.max(END, j.y) : END);
    const sign = j.on.find(n => n[0] !== 'S' && j.road.includes(n)) || (j.on[0]?.[0] === 'S' ? j.on[0].replace(/ \d+$/, '') : ''), go = n => n[0] === 'S' ? async () => { const [, no, k] = n.split(' '), d = await names().catch(() => null), r = d && secondary(d, +no, +k + 1); if (r) pick({ road: r, T: S.end }); } : () => pick({ road: route(n), T: S.end });
    const chips = el('div', { className: 'chips' }); if (j.on.length) chips.append(el('span', { textContent: 'On' }), ...j.on.map(n => chip(n.replace(/^(SR \d+) \d+$/, '$1'), go(n)))); const more = (what.also || []).filter(k => k !== j);
    show(plan.title(j), [
      p('sub', `${plan.kind(j)} project ${plan.number(j)}${plan.counties(j) ? `, ${plan.counties(j)}` : ''}`), p('what', tidy(plan.sentence(j))), j.where && p('why', tidy(j.where + (/[.]$/.test(j.where) ? '' : '.'))),
      el('div', { className: 'then ahead' }, el('b', { textContent: plan.when(j) }), p('', plan.status(j), ' ', plan.land(j))), j.cost ? p('why', `About ${plan.money(j.cost)} left to pay for, by NCDOT’s estimate.`) : null,
      more.length ? p('why', 'Also here: ', ...more.flatMap((k, i) => [i ? ', ' : '', button(plan.number(k), () => pick({ ...what, plan: k, also: [j, ...more] }, at), { className: 'as-link' })])) : null,
      chips.childNodes.length ? chips : null, p('foot', button('Zoom to it', () => app.map.fit(wide(j.box), 700), { className: 'as-link' }), source(plan.LIST))
    ], { at, badge: sign ? shield(sign, 1.9) : null });
  } else if (what.old !== undefined) { // a highway that is another road now, or a road that is gone
    const i = what.old, o = D.olds, T = what.T ?? S.time, g = o.gone.has(i) ? o.roads[o.gone.get(i)] : null, all = g ? gone.pieces(o.gone.get(i)) : [i], y = o.to[i], live = o.live(i, T), rows = gone.years(i), name = gone.title(i, T), n = o.n[i]; S.pick = { xy: all.map(k => o.net.points(k)), old: i };
    const chips = el('div', { className: 'chips' }), on = [...new Set([...(what.also || []), n])].filter(k => D.main?.routes.has(k)), sr = o.sr[i] ? `SR ${o.sr[i]}` : ''; if (sr) on.unshift(sr);
    if (on.length) chips.append(el('span', { textContent: 'Today' }), ...on.slice(0, 5).map(k => chip(k, async () => { if (k !== sr) return pick({ road: route(k), T: S.end }); const d = await names().catch(() => null), r = d && secondary(d, o.sr[i], o.k[i] + 1); if (r) pick({ road: r, T: S.end }); })));
    const list = el('ol', {}, ...rows.map(([y, t, src]) => { const [a, w, z] = t.split(/[{}]/); return el('li', {}, el('b', { textContent: y }), el('span', {}, tidy(a), ...(w ? [src ? source({ t: w, href: src.href }) : w, tidy(z)] : []))); })), from = g ? gone.sources(g) : [];
    show(g ? g.name : name, [
      p('sub', `${g ? `${gone.kind(g)}, ` : `Now ${gone.today(i)}, `}${gone.place(i)}, ${mi(gone.miles(i))}`), g ? el('div', { className: 'then' }, el('b', { textContent: o.since[i] ? `${o.since[i]} to ${y}` : y }), p('', tidy(g.t))) : null,
      rows.length ? el('div', { className: 'proof' }, el('h3', { textContent: 'What it was' }), list) : null,
      g?.seen || from.length ? p('note', ...(g?.seen ? [`Drawn from ${g.seen}. `] : []), ...from.flatMap((s, k) => [k ? ', ' : from.length && !k ? 'From ' : '', source(s)]), ...(from.length ? ['.'] : [])) : null,
      g && g.kind !== 'lake' ? air(o.net.points(i)) : null,
      el('div', { className: 'row' }, ...(live || !y ? [] : [button(`See it in ${y - 1}`, () => { app.set(y - 1); pick({ old: i, T: y, also: what.also }, at); }, { className: 'main' })]), ...(live && y ? [button(`See it in ${Math.min(END - 1, y)}`, () => { app.set(Math.min(END - 1, y)); pick({ old: i, T: Math.min(END - 1, y) + 1, also: what.also }, at); }, { className: 'main' })] : [])),
      chips.childNodes.length ? chips : null, p('foot', button('Zoom to it', () => app.map.fit(wide(gone.boxOf(all), 800), 700), { className: 'as-link' }), ...(at ? [oldMaps(...at, Math.min(1993, y ? y - 1 : 1936))] : []))
    ], { at, badge: gone.sign(i, T)[0] === 'S' || !gone.sign(i, T) ? null : shield(gone.sign(i, T), 1.9) });
  } else if (what.lost !== undefined) { // a local road that only the old maps have
    const i = what.lost, o = D.lost, w = gone.lostWords(i), T = what.T ?? S.time, live = o.live(i, T), y = live ? Math.min(END - 1, o.until[i] + 1) : o.until[i]; S.pick = { xy: [o.net.points(i)], lost: i };
    show(w.title, [
      p('sub', w.sub), w.when ? el('div', { className: 'then' }, el('b', { textContent: w.when }), p('', tidy(w.what))) : p('lead', tidy(w.what)), p('why', w.seen), p('why', w.now), o.lane[i] < 3 ? air(o.net.points(i), o.shot[i]) : null, p('note', w.note),
      el('div', { className: 'row' }, button(`See it in ${y}`, () => { app.set(y); pick({ lost: i, T: y + 1 }, at); }, { className: 'main' }), el('a', { className: 'button', href: oldMaps(...at, o.last[i]).href, target: '_blank', rel: 'noopener', textContent: 'The old map' })),
      p('foot', button('Zoom to it', () => app.map.fit(wide([...o.net.box.subarray(i * 4, i * 4 + 4)], 500), 700), { className: 'as-link' }))
    ], { at });
  } else if (what.past !== undefined) { // a number that is gone, on everything that carried it
    const o = D.olds, q = o.past[what.past], { mains, old } = gone.carried(q), P = app.map.painter, net = D.main.net, lines = [...mains.map(i => net.points(i)), ...old.map(i => o.net.points(i))], cls = lines.map(() => q.n[0] === 'U' ? 1 : 2), m = mains.reduce((s, i) => s + D.main.m[i] / 100, 0) + old.reduce((s, i) => s + o.m[i], 0);
    if (lines.length) P.addNet('focus', new Net({ lines, year: lines.map(() => q.first), cls, how: lines.map(() => 0) })); S.focus = lines.length ? { road: { name: q.n, past: true, last: q.last }, alone: false, marks: lines.map(l => { const j = (l.length >> 2) * 2; return { n: q.n, own: true, y: 0, x: l[j], y0: l[j + 1], len: Math.hypot(l.at(-2) - l[0], l.at(-1) - l[1]) }; }).sort((a, b) => b.len - a.len) } : null; S.pick = {};
    const now = new Map(); for (const i of mains) { const n = D.main.route[D.main.r[i]]; now.set(n, (now.get(n) || 0) + D.main.m[i]); } const top = [...now].sort((a, b) => b[1] - a[1]).map(([n]) => n).filter((n, i, l) => l.findIndex(k => k.replace(/ [A-Z].*/, '') === n.replace(/ [A-Z].*/, '')) === i).slice(0, 5);
    show(`Old ${q.n}`, [
      p('sub', `${q.n[0] === 'U' ? 'US' : 'State'} route number, ${q.first} to ${q.last}`), p('lead', tidy(gone.about(q))),
      lines.length ? p('why', `Lit up: ${num(m)} miles of road that carried it${gone.best(q) === 1930 || gone.best(q) === 1936 ? ` on the state’s county maps of ${gone.best(q)}` : ''}, as far as they could be matched to a road of today.`) : p('why', 'None of it is matched to a road of today.'),
      top.length ? el('div', { className: 'chips' }, el('span', { textContent: 'Now' }), ...top.map(n => chip(n, () => pick({ road: route(n), T: S.end })))) : null, p('foot', ...gone.from(q).map(source))
    ], { badge: shield(q.n, 1.9) });
  } else if (what.ferry !== undefined) {
    const f = D.ferries.list[what.ferry], c = app.ferry.card(f, what.T ?? S.time, at, { pick, wide, oldMaps, toHere, air }); S.pick = { ferry: f.i, ...(f.m > .4 ? { xy: [f.xy] } : { at: f.at }) }; show(c.title, c.body, { at: at || f.at, badge: c.badge });
  } else if (what.sign !== undefined) { // one of the state's historical markers
    const g = D.signs.list[what.sign]; S.pick = { sign: g.i, at: [g.x, g.y] }; app.map.ask(); app.signs.card(g, what.T ?? S.time, { pick, toHere }).then(c => { if (my === turn) { show(c.title, c.body, { at: [g.x, g.y] }); app.link(); } }, () => { if (my === turn) say('What it says did not load. Try it again.'); });
  } else if (what.pin) { // somewhere found by searching
    const [x, y] = what.pin; S.pick = { at: [x, y], pin: true };
    show(what.t, [what.n && p('sub', what.n), what.extra, ...(what.sea ? [] : [nearby(x, y, what), what.signs && app.signs?.around(x, y, what.T ?? S.time, pick), p('foot', toHere(what.t, [x, y]), oldMaps(x, y, 1950))])], { at: [x, y] });
  }
  app.link();
}

export const wide = (b, by = 1500) => [b[0] - by, b[1] - by, b[2] + by, b[3] + by];
// the state's newest aerial photo, with a line marked on it. It comes from the state's own server, and only once it is asked for.
function air(pts, year, what = 'The old road ran') {
  const box = el('div', { className: 'air' }), b = button('See the photo', () => {
    const f = gone.photo(pts), img = el('img', { src: f.src, alt: `The state’s aerial photo${year ? ` from ${year}` : ''}, with a line marked on it`, width: 800, height: 600, referrerPolicy: 'no-referrer' }), note = p('note', 'Getting the photo…'); b.remove(); box.append(el('figure', {}, img), note);
    img.addEventListener('load', () => { box.firstChild.insertAdjacentHTML('beforeend', f.over); note.textContent = `${what} between the pink lines. Photo: NC OneMap${year ? `, ${year}` : ''}.`; }); img.addEventListener('error', () => { box.replaceChildren(b); say('The photo did not load. Try it again.'); });
  }); box.append(b); return box;
}
// what NCDOT plans on a road, or near one section of it; it goes in once the list has come
function coming(r, i, my) {
  const box = el('div', { className: 'next' }), fill = () => {
    const near = i >= 0 ? plan.coming(r, r.net.box.subarray(i * 4, i * 4 + 4)) : plan.coming(r); if (!near.length) return box.remove(); const first = i >= 0 ? near.slice(0, 3) : near.filter(j => near.filter(k => k.cost > j.cost).length < 3).slice(0, 3); // the biggest, for a whole road
    box.replaceChildren(el('h3', { textContent: i >= 0 ? 'Planned here' : 'Planned on it' }), el('ol', {}, ...first.map(j => el('li', {}, el('b', { textContent: plan.when(j) }), el('span', {}, button(tidy(plan.sentence(j)), () => pick({ plan: j, T: S.time, also: near.slice(0, 6) }, null), { className: 'as-link' }), j.cost ? ` About ${plan.money(j.cost)}.` : '')))), ...(near.length > 3 ? [p('note', `${near.length - 3} more in the full story.`)] : []));
  };
  if (D.plans) fill(); else setTimeout(() => { if (my === turn) plan.plans().then(() => { if (my === turn) fill(); }, () => box.remove()); }, 300); return box;
}

// the closest state roads to a spot, each one a button
export function roadsNear(x, y, reach, T = END, sr = true) {
  const seen = new Map(), d = D.main; if (!d) return [];
  for (const h of d.net.within(x, y, reach, i => d.net.year[i] < T)) for (const n of [d.route[d.r[h.i]], ...d.shared[h.i]]) if (!seen.has(n)) seen.set(n, { ...h, n });
  const out = [...seen.values()]; if (sr && D.back) out.push(...D.back.net.within(x, y, reach, i => D.back.y[i] < T).map(h => ({ ...h, back: true })));
  return out.sort((a, b) => a.d - b.d);
}
function nearby(x, y, what) {
  const list = roadsNear(x, y, 12000), box = el('div', { className: 'near' }); if (!list.length) return null;
  const fill = d => {
    const seen = new Set(), rows = []; for (const h of list) { const n = h.back ? `SR ${d.num[h.i]}` : h.n; if (seen.has(n)) continue; seen.add(n); rows.push([h, n]); if (rows.length === 4) break; }
    const [h, n] = rows[0], far = h.d < 1000 ? `${num(Math.max(1, Math.round(h.d / 10)) * 10)} feet` : `${(h.d / 5280).toFixed(1)} miles`, how = h.back ? D.back.net.how[h.i] : D.main.net.how[h.i], yr = h.back ? D.back.y[h.i] : D.main.y[h.i], street = h.back ? d.s[d.n[h.i]] : '';
    box.replaceChildren(p('', tidy(`The nearest state road is ${n}${street ? `, ${street}` : ''}${h.d < 60 ? '' : `, ${far} away`}. ${how < 2 ? `It was built, or joined the system, in ${yr}.` : 'It has no date on file there.'}`)), el('div', { className: 'chips' }, el('span', { textContent: 'Nearby' }), ...rows.map(([h, n]) => chip(n, () => pick(h.back ? { back: h.i, T: S.end } : { main: h.i, as: h.n, T: S.end }, [h.x, h.y])))));
  };
  const d = list.some(h => h.back) ? null : {}; if (d) fill(d); else names().then(fill, () => box.remove()); return box;
}

async function road(what, at, my) {
  let i = what.main ?? what.back ?? -1, r = what.road, d = D.main;
  if (what.main !== undefined) r = route(what.as || d.route[d.r[i]]);
  else if (what.back !== undefined) {
    light(null); S.pick = { xy: [D.back.net.points(i)] }; app.map.ask();
    const n = await names().catch(() => null); if (my !== turn) return; if (!n) return show('Secondary road', [p('', 'Its number did not load. Tap it again to retry.')], { at });
    r = secondary(n, n.num[i], n.k[i]);
  }
  if (!r) return; if (i < 0 && r.kind === 'sr') i = r.ids.reduce((a, b) => D.back.m[b] > D.back.m[a] ? b : a); // found by name: its longest section speaks for it
  light(r); app.map.painter.dropNet('part'); if (i >= 0) mark(r.net, [i]); S.pick = { road: r, i, spot: at }; app.link();
  const [st, cl, tr] = await Promise.all([stories().catch(() => null), clues().catch(() => null), i >= 0 && CHEROKEE.has(r.kind === 'sr' ? r.k : d.k[i] - 1) ? trails().catch(() => null) : null]); if (my !== turn) return;
  const s = st ? summary(r, st) : { lead: '', ev: [] }, k = i < 0 ? -1 : r.kind === 'sr' ? r.k : d.k[i] - 1, y = i < 0 || r.net.how[i] > 1 ? 0 : r.net.year[i], mid = i < 0 ? null : r.net.points(i), c = mid && [mid[(mid.length >> 2) * 2], mid[(mid.length >> 2) * 2 + 1]];
  // the year to show, and what happened to the road then
  const c1 = i >= 0 && r.net.how[i] > 1 ? clue(cl, r, i) : null, built = i >= 0 ? projects(cl, r, i) : [], proof = facts(c1, r, built);
  let e = i < 0 ? s.ev[0] : eventFor(r, s, i, c1, built);
  if (r.kind === 'sr' && !e) e = y > TAKEOVER ? { y, t: 'Built here, or handed over to the state.' } : { y: TAKEOVER, t: `The state takes over the county roads, about 47,000 miles of them, and this ${y ? 'is' : c1?.has === 1930 ? 'was' : 'was most likely'} one.` };
  const reason = e && (r.kind === 'sr' ? why(e.y, r) : c1?.why === 'k' && e.y === TAKEOVER && why(TAKEOVER)), path = tr?.on[r.kind === 'sr' ? 1 : 0].get(i); // why it joined then, and the old trail under it
  e ||= { y: i < 0 ? TAKEOVER : r.net.year[i], t: 'The first year it is drawn on this map.' };
  const len = i < 0 ? 0 : (r.kind === 'sr' ? D.back : d).m[i] / 100, also = st ? meanwhile(st, e.y) : [], ys = span(r), up = mainOf(r), counties = r.kind === 'sr' ? 1 : new Set(r.ids.map(q => d.k[q])).size;
  const sub = p('sub'); if (r.street) sub.append(`${r.street}, `); if (k >= 0) sub.append(countyButton(COUNTIES[k], ...(at || c)), ...(len ? [`, ${mi(len)} in this section`] : [])); else sub.append(`${mi(lengthOf(r))} in ${counties > 1 ? `${counties} counties` : `${COUNTIES[r.kind === 'sr' ? r.k : d.k[r.ids[0]] - 1]} County`}`);
  const chips = el('div', { className: 'chips' }), others = new Set([up, ...(i >= 0 && r.kind !== 'sr' ? [d.route[d.r[i]], ...d.shared[i]] : []), ...(what.also || [])].filter(n => n && n !== r.name));
  if (others.size) chips.append(el('span', { textContent: 'Also here' }), ...[...others].slice(0, 5).map(n => typeof n === 'string' ? chip(n, () => pick({ ...(i >= 0 && r.kind !== 'sr' && (d.route[d.r[i]] === n || d.shared[i].includes(n)) ? { main: i, as: n } : nearest(n, at || c)), T: what.T }, at)) : chip(n.n, () => pick({ back: n.i, T: what.T }, at), n.n)));
  const note = i >= 0 ? whence(r, i, c1) : ys ? `Dates on file run from ${ys[0]} to ${ys[1]}. Tap a section for its own.` : 'None of it has a date on file.';
  const play = el('button', { type: 'button', innerHTML: '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="f" d="M7 4.5v15l13-7.5z"/></svg>' }, 'Watch it get built'); play.addEventListener('click', () => app.tale(r, { play: true }));
  const links = []; if (c) links.push(button('Zoom to it', () => app.map.fit(boxOf(r.net, [i]), 700), { className: 'as-link' }), oldMaps(...(at || c), e.y)); if (r.kind !== 'sr') links.push(button('Sections', () => app.table(true, CLASS[r.kind] + 1, r.name), { className: 'as-link' }));
  const was = r.kind !== 'sr' && (i >= 0 ? D.old?.[i] === '1' : r.ids.some(q => D.old?.[q] === '1')); // there is an old map from before this stretch
  show(r.name, [
    sub, s.lead && p('lead', tidy(opening(s.lead))),
    el('div', { className: 'then' }, el('b', { textContent: e.when || e.y }), p('', tidy(e.t))),
    was_(r, i),
    reason ? p('why', el('b', { textContent: 'Why then:' }), ' ', tidy(reason.t), ...(reason.src ? [' ', source(reason.src)] : [])) : null,
    path ? p('why', el('b', { textContent: `Back in ${path.y}:` }), ' ', tidy(path.on), ' ', source({ t: path.s[0], href: path.s[1] })) : null,
    also.length ? el('div', { className: 'also' }, el('h3', { textContent: also[0].y === e.y ? `Also in ${e.y}` : `Also in ${also[0].y}` }), alsoList(also)) : null,
    el('div', { className: 'row' }, button('Full story', () => app.tale(r, { from: e }), { className: 'main' }), play, ...(was ? [button('What was here before', () => app.before(r, { spot: i >= 0 ? at || c : null }))] : [])),
    coming(r, i, my),
    proof.length ? el('div', { className: 'proof' }, el('h3', { textContent: c1 ? 'No date on file. What shows its age' : 'In the state’s own reports' }), el('ol', {}, ...proof.map(([, y, t, src]) => el('li', {}, el('b', { textContent: y }), el('span', {}, tidy(t), ...(src ? [' ', source(src)] : [])))))) : null,
    note && p('note', tidy(note)), chips.childNodes.length ? chips : null, p('foot', ...links)
  ], { at, badge: shield(r.name, 1.9), told: `${r.name}. ${sub.textContent}. ${s.lead ? opening(s.lead) : ''} ${e.when || e.y}. ${e.t} ${also.map(m => m.t).join(' ')}` });
}
// what the road used to be: the old highway a local road was part of, or the numbers a highway had in 1930 and 1936
function was_(r, i) {
  if (i < 0 || !D.olds) return null; if (r.kind === 'sr') { const list = gone.under(r.net, i); if (!list.length) return null; const o = D.olds, k = list[0], y = o.to[k]; return p('why', el('b', { textContent: `Used to be ${gone.and([...new Set(list.map(j => o.n[j]))].slice(0, 3))}${y ? `, until ${o.how[k] === 'log' ? '' : 'about '}${y}` : ''}.` }), ' ', button('More', () => pick({ old: k, T: S.time, also: [] }, S.pick?.spot), { className: 'as-link' })); }
  const [a, b] = gone.mapped(i), same = a.join() === b.join(), other = l => l.length && !(l.length === 1 && l[0] === r.name); if (!other(a) && !other(b)) return null; const say = (y, l) => `In ${y} it was ${gone.and(l)}.`;
  return p('why', el('b', { textContent: 'Number then:' }), ' ', tidy(same ? say('1930 and 1936', a) : [a.length ? say(1930, a) : '', b.length ? say(1936, b) : ''].filter(Boolean).join(' ')));
}
function nearest(name, at) { const r = route(name); if (!r) return {}; const ids = new Set(r.ids), h = at && r.net.within(...at, 60000, i => ids.has(i))[0]; return h ? { main: h.i, as: name } : { road: r }; }

// --- where it sits ---
// on a wide screen it stands beside the spot that was clicked and moves with the map; on a phone it is a sheet along the bottom
export function follow() {
  const card = $('#card'); if (card.hidden) return; if (!DESK.matches || !spot) { if (card.dataset.side !== '') { card.style.translate = ''; card.dataset.side = ''; } return; }
  const [W, H] = app.map.size, [ax, ay] = app.map.toScreen(...spot), [w, h] = size, L = 12, R = W - 12, T = 70, B = H - 12, gap = 18, room = { r: ax + gap + w <= R, l: ax - gap - w >= L };
  if (!side || (side === 'r' && !room.r) || (side === 'l' && !room.l)) side = room.r ? 'r' : room.l ? 'l' : 'n';
  const x = side === 'r' ? ax + gap : side === 'l' ? ax - gap - w : ax - w / 2, y = side === 'n' ? (ay - gap - h >= T ? ay - gap - h : ay + gap) : ay - 64, X = Math.max(L, Math.min(R - w, x)), Y = Math.max(T, Math.min(B - h, y)), tip = ay - Y;
  card.style.translate = `${Math.round(X)}px ${Math.round(Y)}px`; card.style.setProperty('--tip', `${tip}px`); card.dataset.side = side !== 'n' && Math.abs(X - x) < 1 && tip > 14 && tip < h - 14 ? side : '';
}
// what the pop-up hides of the map: pixels at the top, right, bottom and left
export function covered() {
  const card = $('#card'), s = $('#stage').getBoundingClientRect(), c = card.hidden ? null : card.getBoundingClientRect(); if (!c && S.ride) return [12, 0, 12, 0]; const top = S.focus?.alone && !DESK.matches ? 8 : 62;
  if (!c && S.drive) return DESK.matches ? [top, 66, 12, 0] : [S.drive.wants === null ? 14 : 62, 0, 62, 0]; // the pins have to stay clear of the buttons
  if (!c) return [top, 0, 12, 0]; if (DESK.matches) return spot ? [top, 0, 12, 0] : [top, c.width + 14, 12, 0];
  return c.left < s.left + 40 && c.top < s.bottom && c.right > s.left + 60 ? [top, 0, Math.max(12, s.bottom - c.top), 0] : [top, 0, 12, 0];
}
function uncover() { // on a phone, slide the map so the sheet doesn't sit on the road
  if (DESK.matches || !spot) return; const m = app.map, [x, y] = m.toScreen(...spot), [W, H] = m.size, [t, , b] = covered(), low = H - b - 26, high = t + 14; if (low <= high || (y <= low && y >= high && x > 0 && x < W)) return;
  const k = m.cam.k, to = Math.max(high, Math.min(low, y)); m.fly({ x: m.cam.x, y: m.cam.y + (to - y) / k, k }, 260);
}
new ResizeObserver(() => { const c = $('#card'); if (!c.hidden) { size = [c.offsetWidth, c.offsetHeight]; follow(); } }).observe($('#card'));
{ // pull the sheet down to close it, or up for the full story
  const card = $('#card'); let from = 0, by = 0, id = null;
  card.addEventListener('pointerdown', e => { if (DESK.matches || e.pointerType === 'mouse' || !e.target.closest('.grab, .top') || e.target.closest('button, a')) return; from = e.clientY; by = 0; id = e.pointerId; card.setPointerCapture(id); });
  card.addEventListener('pointermove', e => { if (e.pointerId !== id) return; by = e.clientY - from; card.style.translate = `0 ${Math.max(-12, by)}px`; });
  const end = e => { if (e.pointerId !== id) return; id = null; card.style.translate = ''; if (by > 60) pick(null); else if (by < -40 && S.pick?.road) app.tale(S.pick.road); };
  card.addEventListener('pointerup', end); card.addEventListener('pointercancel', end);
}
