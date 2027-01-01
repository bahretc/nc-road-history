// The state's highway historical markers, the silver signs by the road: which one is under a finger, what its pop-up says, and which ones a road or a drive goes by.
// Where they stand is in data/signs.json and what they say in data/signwords.json (see pipeline/signs.py).
import { el, S, D, app, COUNTIES, num, mi, say, signwords, townNear } from './core.js';
import { source } from './card.js';

const PAGE = 'https://www.dncr.nc.gov/blog/', GIS = 'https://nc.maps.arcgis.com/apps/webappviewer/index.html?id=c53c699fdac146dbaccd215c986ac3d0';
export const tip = g => `${g.n}, ${g.from}`;
export const standing = (g, T) => g.from < T;

// the sign under a spot, and how many pixels off. What counts is the plate, which the map draws over the spot itself.
export function near(x, y, px, T) {
  if (!D.signs || !S.on.signs) return null; const ft = app.map.feet(); let best = null;
  for (const g of D.signs.list) {
    if (!g.px || !standing(g, T)) continue; const a = Math.abs(x - g.x) / ft, b = (y - g.y) / ft; if (a > 40 || Math.abs(b) > 50) continue;
    const s = g.px, d = s > .5 ? Math.hypot(Math.max(0, a - 6.5 * s), Math.max(0, Math.abs(b - 11.5 * s) - 7 * s)) : Math.hypot(a, b) - 3; if (d < (px > 20 ? 10 : 4) && (!best || d < best.v)) best = { g, v: d };
  } return best;
}

// --- the sign itself, line for line as it is cast ---
const caps = t => t.toUpperCase().replace(/\bMC(?=[A-Z])/g, 'Mc');
function wrap(t) { const n = Math.max(1, Math.round(t.length / (t.length > 230 ? 33 : 24))), most = Math.ceil(t.length / n) + 3, out = ['']; for (const w of t.split(' ')) { const l = `${out.at(-1)} ${w}`.trim(); if (l.length > most) out.push(w); else out[out.length - 1] = l; } return out; }
const sides = (g, w) => w.x[g.i].split(/\s+b\/w\s+/).map(s => { const m = s.match(/^([A-Z .]+) \/ (.*)$/s); return m ? { t: m[1], x: m[2] } : { t: g.n, x: s }; }); // the ones at the state line have another text on the back
export function plate(g, w) {
  const [letter, no] = g.id.split('-'), when = w.again[g.i].split(' ').at(-1) || g.from, box = el('div', { className: 'plates' });
  for (const { t, x } of sides(g, w)) {
    const cast = x.split('\n'), lines = cast.length > 1 && Math.max(...cast.map(l => l.length)) < 58 ? cast : wrap(cast.join(' ')), most = Math.max(...lines.map(l => l.length)), body = el('p', { className: 'say' }, ...lines.map((l, i) => el('span', { className: i < lines.length - 1 && l.length > most * .8 ? 'full' : '', textContent: `${l} ` }))); body.style.setProperty('--n', Math.max(most, 12));
    const name = el('strong', { className: t.length < 25 ? '' : 'long', textContent: caps(t) }); name.style.setProperty('--n', t.length < 25 ? t.length : Math.max(...t.split(' ').map(k => k.length), Math.ceil(t.length / (t.length > 50 ? 3 : 2)) + 3)); // letters to a line
    box.append(el('div', { className: 'plate' }, el('div', { className: 'cap' }, el('b', { textContent: letter }), el('i'), el('b', { textContent: no })), name, ...(w.life[g.i] && t === g.n ? [el('span', { className: 'life', textContent: w.life[g.i] })] : []), ...(x ? [body] : []), el('small', { textContent: when })));
  }
  return box;
}

// --- reading it out ---
const WAY = { N: 'north', S: 'south', E: 'east', W: 'west', NE: 'northeast', NW: 'northwest', SE: 'southeast', SW: 'southwest' }, PART = { '½': 'half a', '¼': 'a quarter', '¾': 'three quarters of a', '⅓': 'a third of a', '⅔': 'two thirds of a', '⅕': 'a fifth of a' };
const SHORT = [[/\bN\.\s?C\.?(?=[\s,;’]|$)/g, 'North Carolina'], [/\bS\.\s?C\.?(?=[\s,;’]|$)/g, 'South Carolina'], [/\bU\.\s?S\.?(?=[\s,;’]|$)/g, 'U S'], [/\bU\.\s?N\.\s?C\.?/g, 'U N C'], [/&/g, 'and'], [/\b(?:ca|c)\.\s?(?=\d)/gi, 'about '], [/\bEst\./g, 'Established'], [/\bGov\./g, 'Governor'], [/\bLt\./g, 'Lieutenant'], [/\bBrig\./g, 'Brigadier'], [/\bGen\./g, 'General'], [/\bMaj\./g, 'Major'], [/\bCol\./g, 'Colonel'], [/\bCapt\./g, 'Captain'], [/\bSen\./g, 'Senator'], [/\bRep\./g, 'Representative'], [/\bPres\./g, 'President'], [/\bRev\./g, 'Reverend'], [/\bWm\./g, 'William'], [/\bGeo\./g, 'George'], [/\bCo\./g, 'County'], [/\bUniv\./g, 'University'], [/\bJan\./g, 'January'], [/\bFeb\./g, 'February'], [/\bMar\./g, 'March'], [/\bApr\./g, 'April'], [/\bAug\./g, 'August'], [/\bSept\./g, 'September'], [/\bOct\./g, 'October'], [/\bNov\./g, 'November'], [/\bDec\./g, 'December'], [/(\d{4})[–-](\d{4})/g, '$1 to $2'], [/(\d{2})(\d{2})[–-](\d{2})\b/g, '$1$2 to $1$3']];
export function aloud(g, w) { // the words with the short forms written out, for a voice
  const far = t => t.replace(/(\d+)?([½¼¾⅓⅔⅕])? ?(mi(?:les?|\.)?|yds?\.?|yards|ft\.?|feet|bl(?:k|ks|oc?ks?)?s?\.?)(?: (N\.?E|N\.?W|S\.?E|S\.?W|N|S|E|W)\b\.?)?(?=[\s.,;]|$)/g, (all, n, f, unit, way) => {
    if (!n && !f) return all; const u = unit[0] === 'm' ? 'mile' : unit[0] === 'y' ? 'yard' : unit[0] === 'f' ? 'foot' : 'block', many = u === 'foot' ? 'feet' : `${u}s`, size = f && !n ? `${PART[f]} ${u}` : f ? `${n} and ${PART[f].replace(/ of a$/, '').replace(/^half a$/, 'a half')} ${many}` : `${n} ${n === '1' ? u : many}`; return `${size}${way ? ` ${WAY[way.replace(/\./g, '')]}` : ''}`; });
  return sides(g, w).map(({ t, x }) => `${t === g.n ? t : caps(t).toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase())}${w.life[g.i] && t === g.n ? `, ${w.life[g.i].replace('–', ' to ')}` : ''}. ${far(SHORT.reduce((s, [a, b]) => s.replace(a, b), x.replace(/-\n/g, '-').replace(/\n/g, ' ')))}`).join(' On the other side: ');
}
export function voice(text, done) { if (!window.speechSynthesis) return false; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(text); u.lang = 'en-US'; u.rate = .97; if (done) u.onend = u.onerror = done; speechSynthesis.speak(u); return true; }

// --- what the pop-up says ---
const p = (cls, ...kids) => el('p', { className: cls }, ...kids), button = (text, go, props = {}) => { const b = el('button', { type: 'button', textContent: text, ...props }); b.addEventListener('click', go); return b; };
function history(g, w) { // the sign's own years
  const again = w.again[g.i].split(' ').filter(Boolean), about = w.guess.includes(g.i); return again.length ? `The first one was made in ${g.from} and the newest in ${again.at(-1)}.` : `Made in ${about ? 'about ' : ''}${g.from}.`;
}
export function told(g, w) { // the sign and everything known about it, for the pop-up and for the lists
  const i = g.i, bare = !w.x[i], lines = [plate(g, w)]; if (bare) lines.push(p('', w.u[i] ? g.id.split('-')[0].length > 1 ? 'This is a big board with more on it than fits here. The state’s page has the words.' : 'The state’s page has what it says.' : 'The state has it on its map but hasn’t put its words online yet.'));
  lines.push(p('', w.at[i] ? `${w.at[i]}. ` : '', history(g, w))); for (const t of [w.note[i], w.rough[i]]) if (t) lines.push(p('note', t)); return lines;
}
const closest = (g, T) => D.signs.list.filter(k => k !== g && standing(k, T)).map(k => ({ g: k, d: Math.hypot(k.x - g.x, k.y - g.y) / 5280 })).sort((a, b) => a.d - b.d).slice(0, 3);
export async function card(g, T, { pick, toHere }) { // what card.js shows for it
  const w = await signwords(), read = 'speechSynthesis' in window && w.x[g.i] && button('Read it aloud', () => voice(aloud(g, w)), { className: 'as-link' });
  return { title: g.n, body: [p('sub', `Historical marker, ${COUNTIES[g.c]} County`), ...told(g, w),
    el('div', { className: 'next-signs' }, el('h3', { textContent: 'Closest ones' }), el('ul', {}, ...closest(g, T).map(k => el('li', {}, button(k.g.n, () => visit(k.g, T, pick), { className: 'as-link' }), ` ${k.d < .1 ? 'right here' : mi(k.d)}`)))),
    p('foot', ...[w.u[g.i] ? source({ t: 'The state’s write-up', href: PAGE + w.u[g.i] }) : source({ t: 'The state’s map of them', href: GIS }), read, toHere(g.n, [g.x, g.y])].filter(Boolean))] };
}
export function around(x, y, T, pick) { // the closest ones to a spot, for “You are here”
  const all = D.signs.list.filter(g => standing(g, T)).map(g => ({ g, d: Math.hypot(g.x - x, g.y - y) / 5280 })).sort((a, b) => a.d - b.d).slice(0, 3); if (!all.length || all[0].d > 25) return null;
  return el('div', { className: 'next-signs' }, el('h3', { textContent: 'Closest historical markers' }), el('ul', {}, ...all.map(k => el('li', {}, button(k.g.n, () => visit(k.g, T, pick), { className: 'as-link' }), ` ${k.d < .05 ? 'right here' : mi(k.d)}`))), reader());
}
export async function visit(g, T, pick) { pick({ sign: g.i, T }); await new Promise(requestAnimationFrame); const ft = Math.min(60, Math.max(14, app.map.feet())); app.map.fly({ x: g.x, y: g.y, k: 1 / ft }, 800); }

export const reader = () => button('Read them out loud as I drive', () => app.road(), { className: 'as-link reader' });

// --- the ones along a line, and a list of them that opens in place ---
export const passed = (net, T, reach, ok = () => true) => D.signs.list.filter(g => standing(g, T)).flatMap(g => { const h = net.within(g.x, g.y, reach, ok)[0]; return h ? [{ g, ...h }] : []; });
export function alongRoad(road, T = S.end) { // in order from one end to the other, west to east or south to north
  const set = new Set(road.ids), all = passed(road.net, T, 200, i => set.has(i)), span = k => Math.max(...all.map(h => h.g[k])) - Math.min(...all.map(h => h.g[k])), k = all.length && span('x') >= span('y') ? 'x' : 'y'; return all.sort((a, b) => a.g[k] - b.g[k]);
}
export function list(items, { first = 6, note = null } = {}) { // items: [{ g }]; note(item) is the small line under a name
  const ol = el('ol', { className: 'signs' }), rows = items.map(h => {
    const b = el('button', { type: 'button' }, el('span', { textContent: h.g.n }), el('small', { textContent: note ? note(h) : whereabouts(h.g) })), li = el('li', {}, b); b.setAttribute('aria-expanded', 'false');
    b.addEventListener('click', async () => {
      const open = li.classList.toggle('open'); b.setAttribute('aria-expanded', open); if (!open) return li.querySelector('.told')?.remove(); app.sign = h.g.i;
      try { const w = await signwords(); if (li.classList.contains('open')) li.append(el('div', { className: 'told' }, ...told(h.g, w), p('foot', ...(w.u[h.g.i] ? [source({ t: 'The state’s write-up', href: PAGE + w.u[h.g.i] })] : [])))); app.map.fly({ x: h.g.x, y: h.g.y, k: 1 / Math.min(app.map.feet(), 90) }, 800); } catch { li.classList.remove('open'); say('What it says did not load. Try it again.'); }
    }); return li; });
  const show = n => { ol.replaceChildren(...rows.slice(0, n)); if (rows.length > n) { const more = el('li', { className: 'more' }, button(`Show all ${num(rows.length)}`, () => show(rows.length), { className: 'as-link' })); ol.append(more); } }; show(rows.length > first + 2 ? first : rows.length); return ol;
}
export const whereabouts = g => { const t = townNear(g.x, g.y, 90000); return `${t ? `${Math.hypot(t.at[0] - g.x, t.at[1] - g.y) < Math.sqrt(t.p.at(-1)) * 14 + 2500 ? 'In' : 'Near'} ${t.n}` : `${COUNTIES[g.c]} County`}`; };
