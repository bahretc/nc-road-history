// The ferries, running and gone: which one is under a finger, and what its pop-up says. The facts come from data/ferries.json (see pipeline/ferries.py).
import { el, S, D, app, COUNTIES, END, ferries, along, mi, num } from './core.js';
import { tidy, source } from './card.js';

export const BOAT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="f" d="M3 13h18l-3.4 6H6.4zM7 8h8v4H7zM10 4.5h3V7h-3z"/></svg>';
const KINDS = { car: 'Car ferry', people: 'Ferry for people', cable: 'Small car ferry', park: 'Park ferry', spare: 'Emergency ferry', river: 'Ferry' };
const SCHEDULE = { t: 'Schedule and tolls', href: 'https://www.ncdot.gov/travel-maps/ferry-tickets-services/routes/Pages/default.aspx' }, STATE = new Set(['hatteras', 'cedarisland', 'swanquarter', 'bayview', 'cherrybranch', 'southport', 'knotts', 'express']);
export const named = f => /ferr|boat|express|^Oak Island/i.test(f.n) ? f.n : `${f.n} ferry`;
export const counties = f => { const k = f.k.map(i => COUNTIES[i]); return k.length > 2 ? '' : k.length > 1 ? `${k.join(' and ')} counties` : `${k[0]} County`; };
export const box = f => { let b = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < f.xy.length; i += 2) b = [Math.min(b[0], f.xy[i]), Math.min(b[1], f.xy[i + 1]), Math.max(b[2], f.xy[i]), Math.max(b[3], f.xy[i + 1])]; return b; };
export const rides = f => !f.z && (f.ride || (f.facts || []).length > 1); // enough to tell on the way

// the nearest spot on a ferry's line: s feet along it and d feet off it
export function onto(f, x, y) {
  const a = f.xy; let best = { d: Infinity, s: 0 }; for (let j = 2; j < a.length; j += 2) { const dx = a[j] - a[j - 2], dy = a[j + 1] - a[j - 1], u = Math.max(0, Math.min(1, ((x - a[j - 2]) * dx + (y - a[j - 1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(a[j - 2] + u * dx - x, a[j - 1] + u * dy - y); if (d < best.d) best = { d, s: f.run[j / 2 - 1] + u * (f.run[j / 2] - f.run[j / 2 - 1]) }; } return best;
}
export const reach = f => 5280 * (f.m < 1 ? .35 : Math.min(4, 1.5 + f.m / 10)); // how far off its line a boat can be and still be this one. On the open sound they wander.
export const around = (x, y) => D.ferries.list.filter(rides).map(f => ({ f, ...onto(f, x, y) })).sort((a, b) => a.d - b.d); // the ferries to ride, closest first
// the ferry under a spot, and how many pixels off. The boat mark in the middle is easier to hit than the line.
export function near(x, y, px, T) {
  if (!D.ferries || !S.on.ferries) return null; const ft = app.map.feet(); let best = null;
  for (const f of D.ferries.list) { if (!f.seen(T, ft)) continue; let d = Math.hypot(f.at[0] - x, f.at[1] - y) / ft - (f.live(T) ? 8 : 4), at = f.at; if (f.m * 5280 > 12 * ft) { const h = onto(f, x, y); if (h.d / ft < d) { d = h.d / ft; at = along(f, h.s); } } if (d < px && (!best || d < best.v)) best = { f, v: d, at }; } return best;
}
export const tip = f => `${named(f)}, ${f.z ? f.short ? `gone by ${f.z + 1}` : `to ${f.z}` : `since ${f.when && !/^Summers/.test(f.when) ? 'long ago' : f.a}`}`;

// --- words ---
const closest = f => { const [r, y, m] = f.near; return m < .4 ? `${r} crosses at about this spot now, on a bridge from ${y}.` : `The closest bridge over this water today is ${r}, ${m < 1 ? 'less than a mile' : m < 1.5 ? 'about a mile' : `about ${num(m)} miles`} away, from ${y}.`; };
function short(f) { // one of the many old river ferries that only a map or a name remembers
  const has = f.by || '', gone = f.z === 1929 ? 'Nobody wrote down when it stopped. It was gone by 1930, when the state surveyed its roads.' : `The county maps of 1930 and 1936 still have it, and the one of ${f.z + 1} does not.`;
  return `${has === 'mg' ? 'The state map of 1833 has this ferry, and the name is still on the federal list of places.' : has === 'm' ? 'The state map of 1833 has this ferry.' : has === 'g' ? 'The federal list of place names still has this ferry.' : f.road ? 'The name of a road is what’s left of it.' : ''} ${gone}`.trim();
}
const button = (text, go, props = {}) => { const b = el('button', { type: 'button', textContent: text, ...props }); b.addEventListener('click', go); return b; };
const p = (cls, ...kids) => el('p', { className: cls }, ...kids);

export function card(f, T, at, { pick, wide, oldMaps, toHere, air }) { // what card.js shows for it
  const live = f.live(T), now = !f.z, src = f.src.map(i => D.ferries.src[i]), from = [...new Map([...src, ...(f.facts || []).flatMap(([, ...k]) => k.map(i => D.ferries.src[i]))].map(s => [s[1], s])).values()];
  const badge = el('span', { className: `boat${now ? '' : ' gone'}`, innerHTML: BOAT }), years = now ? f.when || `Since ${f.a}` : f.short || /by \d{4}$/.test(f.when || '') ? `Gone by ${f.z + 1}` : f.when || `${f.a} to ${f.z}`;
  const facts = f.facts || [], list = el('ul', {}, ...facts.map(([t], i) => el('li', { textContent: tidy(t), hidden: i > 2 && facts.length > 4 }))), cost = f.toll ? (now ? f.toll : f.toll.replace(/^(.)/, c => c.toUpperCase())) : '';
  const nums = [now || f.min ? f.min ? `About ${f.min} minutes` : '' : '', f.m >= .5 ? mi(f.m) : f.m * 5280 > 90 && !f.about ? `${num(Math.round(f.m * 528) * 10)} feet of water` : '', f.season || ''].filter(Boolean);
  const go = () => app.ride({ id: f.id });
  return { title: f.n, badge, told: '', body: [
    p('sub', `${KINDS[f.kind]} over ${/River|Waterway/.test(f.w) ? 'the ' : ''}${f.w}${counties(f) ? `, ${counties(f)}` : ''}`),
    el('div', { className: 'then sea' }, el('b', { textContent: years.length < 14 ? years.replaceAll(' ', '\u00a0') : years }), p('', tidy(f.lead || short(f)))),
    nums.length || cost ? p('why', [nums.join(', '), cost].filter(Boolean).join('. ').replace(/\.?$/, '.')) : null,
    f.after ? p('why', el('b', { textContent: now ? '' : 'What took its place:' }), ' ', tidy(f.after)) : null, f.near ? p('why', tidy(closest(f))) : null,
    facts.length ? el('div', { className: 'also tales' }, el('h3', { textContent: 'Stories' }), list, facts.length > 4 ? button(`${facts.length - 3} more`, e => { list.querySelectorAll('[hidden]').forEach(li => { li.hidden = false; }); e.currentTarget.remove(); }, { className: 'as-link' }) : '') : null,
    f.road ? p('why', `${f.road.includes(' and ') || f.road.includes(',') ? 'Roads' : 'A road'} still named for it: ${f.road}.`) : null,
    f.about ? p('note', f.road && f.short ? 'The spot is where that road comes down to the water.' : f.m > 3 ? 'The line is about where it ran.' : 'The spot is a guess, good to a mile or two.') : null,
    f.m < .6 && !f.about ? air(f.xy, 0, now ? 'The boat crosses' : 'The boat crossed') : null,
    el('div', { className: 'row' }, rides(f) ? button(f.ride ? `Ride along, ${f.ride} stories` : 'Ride along', go, { className: 'main' }) : '', !now && !live ? button(`See it in ${f.z}`, () => { app.set(f.z); pick({ ferry: f.i, T: f.z + 1 }, at); }, { className: 'main' }) : '', !now && live && f.z < END - 1 ? button('See it today', () => { app.set(END - 1); pick({ ferry: f.i, T: END }, at); }, { className: 'main' }) : ''),
    p('note', 'From ', ...from.flatMap((s, i) => [i ? i === from.length - 1 ? ' and ' : ', ' : '', source({ t: s[0], href: s[1] })]), '.'),
    p('foot', button('Zoom to it', () => app.map.fit(wide(box(f), f.m > 1 ? 4000 : 2500), 700), { className: 'as-link' }), ...(STATE.has(f.id) ? [source(SCHEDULE)] : []), ...(f.m < 3 ? [oldMaps(f.at[0], f.at[1], now ? 1950 : Math.min(1950, f.z))] : []), ...(now && f.m < 3 ? [toHere(named(f), f.at)].filter(Boolean) : []))
  ] };
}
export const load = ferries;
