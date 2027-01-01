// The drive: two places, and the quickest way between them in the year on the slider. The line can be dragged, and it can go by way of other places.
// This file is fetched the first time the panel is opened, with data/drive.json. way.js finds the way and the time, in the background (wayworker.js).
import { $, el, S, D, app, END, year as shown, num, busy, say, hear, pull, townNear } from './core.js';
import { Net } from './net.js';
import { shield } from './shield.js';
import { pick, tidy } from './card.js';
import { spotOf } from './search.js';

const FIRST = 1921, NOW = END - 1, main = $('main'), box = $('#drive'), pins = $('#pins'), q = $('#q'), PLAIN = q.placeholder;
const BOAT = '<svg viewBox="0 0 28 24" aria-hidden="true"><path d="M3 14h22l-3 6H6zM7 14V9h9l3 5M10 9V5"/></svg>';
const ARROWS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 20V5M4 9l4-4 4 4M16 4v15M12 15l4 4 4-4"/></svg>', CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>', PLUS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
let T = null, crew = null, closed = 0; // T: { places: [start, …stops, end], wants: which one is being asked for, trip, now, times, … }; a place is { t: name, at: [x, y] }

// --- the background half, which keeps the roads for as long as the page is open ---
function start() {
  if (crew) return crew; busy('Loading the roads to drive'); const waiting = new Map(); let id = 0, w = null, here = null;
  const local = async d => { const m = await import('./way.js'); here ||= m.read(JSON.parse(await (await file).text())); const way = y => m.hours(here, y); if (d.all) { for (const y of d.all) { await new Promise(r => setTimeout(r, 30)); if (!waiting.has(d.id)) return; const r = m.trip(here, way(y), d.spots); waiting.get(d.id)?.({ y, h: r ? r.h : 0 }); } } else { const H = way(d.y), r = m.trip(here, H, d.spots); answer({ id: d.id, trip: r && m.describe(here, H, r) }); } }; // a browser that won't have it in the background runs it here
  const answer = d => { const f = waiting.get(d.id); if (!f) return; if (d.y === undefined) waiting.delete(d.id); f(d); }, file = pull('drive.json');
  const ready = file.then(b => new Promise(ok => {
    const give = () => { w?.terminate(); w = null; ok(); }; try { w = new Worker(new URL('./wayworker.js', import.meta.url), { type: 'module' }); } catch { return give(); }
    w.onerror = e => { e.preventDefault?.(); give(); }; w.onmessage = ({ data: d }) => { if (d.ready) ok(); else if (d.id) answer(d); else give(); }; w.postMessage({ load: b });
  }));
  const send = (d, f) => { d.id = ++id; waiting.set(id, f); w ? w.postMessage(d) : local(d); return id; };
  crew = ready.then(() => { busy(''); return { way: (y, spots) => new Promise(ok => send({ y, spots }, d => ok(d.trip))), all: (years, spots, each) => { for (const [k, f] of waiting) if (f.all) waiting.delete(k); const f = d => each(d.y, d.h); f.all = true; send({ all: years, spots }, f); } }; });
  crew.catch(() => { crew = null; say('The roads to drive did not load. Open it again to retry.'); }); return crew;
}

// --- opening and closing ---
export async function open({ places = null, to = null, push = true, fit = true } = {}) {
  if (T) { if (to) { T.places[T.places.length - 1] = to; changed(true); if (!T.places[0]) want(0); } return; }
  const was = { time: S.time, cam: { ...app.map.cam }, moved: app.map.moved }; app.clear(); pick(null); if (S.playing) app.play(false);
  T = { places: places || [null, to], wants: null, trip: null, now: null, times: new Map(), was, key: '' }; S.drive = api; main.classList.add('drive'); box.hidden = false; $('#t-drive').setAttribute('aria-pressed', 'true'); $('#side').setAttribute('aria-label', 'A drive'); $('#side').scrollTop = 0;
  if (S.time > END || S.time < FIRST + 1) { S.time = Math.min(END, Math.max(FIRST + 1, S.time)); } api.year(); panel(); app.tell(); app.chart(); app.map.ask();
  if (push && !history.state?.drive) try { history.pushState({ drive: 1 }, ''); } catch {}
  start().then(() => { if (T) changed(fit && !!T.places[0] && !!T.places.at(-1)); }, () => {}); if (!places) want(T.places[0] ? 1 : 0, false); app.link();
}
export function leave(back = true) {
  if (!T) return; const { was } = T; T = null; S.drive = null; closed = performance.now(); q.placeholder = PLAIN; q.value = ''; $('#clear').hidden = true; main.classList.remove('drive', 'asking'); box.hidden = true; $('#t-drive').setAttribute('aria-pressed', 'false'); pins.replaceChildren(); app.map.painter.dropNet('way'); $('#side').setAttribute('aria-label', 'Layers and key dates');
  pick(null); app.chart(); app.tell(); app.map.ask(); app.link(); if (back) { app.map.moved = was.moved; $('#names').focus({ preventScroll: true }); }
}
export const shut = () => { if (history.state?.drive) history.back(); else leave(); }; // the phone's own back button does the same thing
addEventListener('popstate', () => { if (T && !history.state?.drive) leave(); });
export const justClosed = () => performance.now() - closed < 700;

// --- the places ---
const full = () => T.places[0] && T.places.at(-1), kind = i => i === 0 ? 'from' : i === T.places.length - 1 ? 'to' : 'stop';
const ASK = { from: 'Where does it start?', to: 'Where to?', stop: 'By way of where?' };
function want(i, focus = true) { // ask for one of the places, in the search box or with a tap on the map
  T.wants = i; main.classList.add('asking'); q.value = ''; $('#clear').hidden = !full(); q.placeholder = ASK[T.adding ? 'stop' : kind(i)]; if (focus) q.focus(); panel();
}
function unask() { if (!T) return; T.wants = null; T.adding = false; main.classList.remove('asking'); q.blur(); panel(); }
function settle(p) { // a place for the one being asked for, and on to the next one that is missing
  const i = T.wants ?? (T.places[0] ? T.places.length - 1 : 0); if (T.adding) T.places.splice(i, 0, p); else T.places[i] = p; T.adding = false; const gap = T.places.findIndex(k => !k);
  if (gap >= 0) want(gap); else unask(); changed(gap < 0);
}
function nameOf(x, y) { const t = townNear(x, y, 200000); return !t ? 'This spot' : Math.hypot(t.at[0] - x, t.at[1] - y) < Math.sqrt(t.p.at(-1)) * 14 + 2500 ? `In ${t.n}` : `Near ${t.n}`; }
const TRY = [['Raleigh', 'Asheville'], ['Murphy', 'Manteo'], ['New Bern', 'Charlotte']], town = n => { const t = D.towns.find(t => t.n === n); return t && { t: t.n, at: t.at }; };

function changed(fit) { // the places are different now, so everything is asked for again
  if (!T) return; T.trip = T.now = null; T.key = T.all = ''; T.times.clear(); T.fit = fit || T.fit; markers(); panel(); app.chart(); app.link(); if (full()) ask(); else { app.map.painter.dropNet('way'); app.map.ask(); }
}
const spots = () => T.places.filter(Boolean).map(p => [...p.at]), year = () => Math.max(FIRST, Math.min(NOW, shown()));
async function ask() { // one question at a time; if things have moved on by the time the answer is here, ask again
  if (!T || !full()) return; if (T.busy) { T.again = true; return; } T.busy = true; const my = T, y = year(), s = spots(), key = JSON.stringify(s);
  try { const c = await start(), r = await c.way(y, s); if (T !== my) return; if (JSON.stringify(spots()) === key || T.drag) { T.trip = r; T.key = key; draw(); } } catch {} finally { my.busy = false; }
  if (T !== my) return; if (T.again) { T.again = false; return ask(); } if (!T.drag && T.all !== key) rest(key, s);
}
async function rest(key, s) { // then today's drive, to set beside it, and the years one by one for the chart
  const my = T, c = await start(); T.all = key; const now = T.trip?.y === NOW ? T.trip : await c.way(NOW, s); if (T !== my || T.all !== key) return; T.now = now; panel(); hear(spoken());
  const list = []; for (const step of [15, 5, 1]) for (let y = FIRST; y <= NOW; y += step) if (!list.includes(y)) list.push(y); if (!list.includes(NOW)) list.unshift(NOW); let n = 0;
  c.all(list, s, (y, h) => { if (T !== my || T.all !== key) return; if (h) T.times.set(y, h); if (++n === 8 || n % 12 === 0 || n === list.length) app.chart(); });
}

// --- on the map ---
function draw() {
  const r = T.trip, P = app.map.painter; if (!r) { P.dropNet('way'); T.net = null; posts(); panel(); markers(); return app.map.ask(); }
  const lines = r.lines.slice(), cls = r.guess.slice(); [0, r.at.length - 1].forEach((j, k) => { const a = T.places[k ? T.places.length - 1 : 0].at, b = r.at[j]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 400) { lines.push(Float32Array.from([...a, ...b])); cls.push(1); } }); // and a thin line from the spot itself to the nearest road
  T.net = new Net({ lines, year: lines.map(() => 1), cls, how: lines.map(() => 0) }); P.addNet('way', T.net); if (!T.drag) { markers(); posts(); } panel();
  if (T.fit && !T.drag) { T.fit = false; let b = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < T.net.n; i++) { const k = T.net.box.subarray(i * 4, i * 4 + 4); b = [Math.min(b[0], k[0]), Math.min(b[1], k[1]), Math.max(b[2], k[2]), Math.max(b[3], k[3])]; } requestAnimationFrame(() => app.map.fit([b[0] - 9000, b[1] - 9000, b[2] + 9000, b[3] + 9000], 900)); }
  app.map.ask();
}
// the state's historical markers that the drive goes by, in order, and how far into it each one is
async function posts() {
  const my = T, r = T.trip, net = T.net, box = $('#d-signs'); if (!r || !net) { T.signs = null; box.hidden = true; return; } let m; try { m = await app.silver(); } catch { return; } if (T !== my || T.trip !== r || T.net !== net) return;
  const start = [0], len = (a, j) => Math.hypot(a[j] - a[j - 2], a[j + 1] - a[j - 1]); for (const a of r.lines) { let s = 0; for (let j = 2; j < a.length; j += 2) s += len(a, j); start.push(start.at(-1) + s); }
  const all = m.passed(net, Math.min(S.time, END), 300, i => i < r.lines.length).map(h => { // feet along the drive, then hours, road by road
    const a = r.lines[h.i]; let s = start[h.i], best = 1e9, at = s; for (let j = 2; j < a.length; j += 2) { const d = len(a, j), u = Math.max(0, Math.min(1, ((h.x - a[j - 2]) * (a[j] - a[j - 2]) + (h.y - a[j - 1]) * (a[j + 1] - a[j - 1])) / (d * d || 1))), q = Math.hypot(a[j - 2] + u * (a[j] - a[j - 2]) - h.x, a[j - 1] + u * (a[j + 1] - a[j - 1]) - h.y); if (q < best - 1) { best = q; at = s + u * d; } s += d; }
    let left = at / (start.at(-1) || 1) * r.m, t = 0; for (const k of r.steps) { if (left <= k.m) { t += k.h * left / (k.m || 1); break; } left -= k.m; t += k.h; } return { ...h, at, t }; }).sort((a, b) => a.at - b.at);
  T.signs = new Set(all.map(h => h.g.i)); app.map.ask(); box.hidden = !all.length; if (all.length) box.replaceChildren(el('h3', { textContent: `${all.length === 1 ? 'One historical marker' : `${num(all.length)} historical markers`} on the way` }), m.reader(), m.list(all, { note: h => `${h.t < .01 ? 'At the start' : dur(h.t)}, ${m.whereabouts(h.g).replace(/^(In|Near)/, k => k.toLowerCase())}` }));
}
function middle(l) { // halfway along one leg, for the handle
  const r = T.trip; let want = l.m * 5280 / 2; for (let i = l.from; i < l.to; i++) { const a = r.lines[i]; for (let j = 2; j < a.length; j += 2) { const d = Math.hypot(a[j] - a[j - 2], a[j + 1] - a[j - 1]); if (want <= d) { const u = want / (d || 1); return [a[j - 2] + (a[j] - a[j - 2]) * u, a[j - 1] + (a[j + 1] - a[j - 1]) * u]; } want -= d; } }
  const a = r.lines[l.to - 1]; return [a.at(-2), a.at(-1)];
}
function pin(cls, label, at, i) { const b = el('button', { type: 'button', className: `pin ${cls}` }, el('i', { textContent: cls === 'stop' ? i : '' })); b.setAttribute('aria-label', label); b.at = at; b.key = cls + i; hold(b, cls, i); return b; }
function markers() {
  if (T.drag) return; const held = pins.contains(document.activeElement) && document.activeElement.key, list = T.places.map((p, i) => p && pin(kind(i), `${{ from: 'Start', to: 'End', stop: `Stop ${i}` }[kind(i)]}: ${p.t}. Drag to move it.`, p.at, i)).filter(Boolean);
  if (T.trip && full()) T.trip.legs.forEach((l, k) => { if (l.to > l.from) list.push(pin('mid', 'Drag to send the drive another way', middle(l), k)); });
  T.ghost = pin('mid ghost', '', [0, 0], 0); T.ghost.hidden = true; T.ghost.tabIndex = -1; T.ghost.addEventListener('pointerleave', () => { if (!T?.drag) T.ghost.hidden = true; }); pins.replaceChildren(...list.reverse(), T.ghost); place(); if (held) list.find(b => b.key === held)?.focus({ preventScroll: true });
}
function place() { if (!T) return; for (const b of pins.children) { const [x, y] = app.map.toScreen(...b.at); b.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`; } }
function hold(b, cls, n) { // a pin under a finger or the mouse: the ends and stops move, and a handle on the line becomes a new stop
  const at = e => { const r = $('#stage').getBoundingClientRect(); return app.map.toWorld(e.clientX - r.left, e.clientY - r.top); }; let from = null;
  const take = () => { if (T.drag) return T.drag.i; let i = n; if (cls.startsWith('mid')) { i = (cls === 'mid' ? n : b.leg) + 1; T.places.splice(i, 0, { t: '', at: b.at }); b.className = 'pin stop'; } T.drag = { i }; pins.classList.add('moving'); return i; };
  const drop = () => { const i = T.drag.i, p = T.places[i]; p.t = nameOf(...p.at); T.drag = null; T.moved = true; pins.classList.remove('moving'); changed(false); };
  b.addEventListener('pointerdown', e => { if (e.button || !T) return; e.preventDefault(); b.setPointerCapture(e.pointerId); from = [e.clientX, e.clientY]; b.focus({ preventScroll: true }); });
  b.addEventListener('pointermove', e => { if (!from || (!T.drag && Math.hypot(e.clientX - from[0], e.clientY - from[1]) < 5)) return; const i = take(), to = at(e); T.places[i] = { ...T.places[i], at: to }; b.at = to; place(); ask(); });
  const up = e => { if (!from) return; from = null; if (T?.drag) drop(); else if (e.type === 'pointerup') { if (cls === 'stop') say('Drag it to move it. The cross beside it in the list takes it out.'); else if (cls !== 'mid') want(n === 0 ? 0 : T.places.length - 1); else say('Drag the dot to send the drive another way.'); } }; b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up);
  b.addEventListener('keydown', e => { const s = 24, go = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key]; if (go) { e.preventDefault(); e.stopPropagation(); const [x, y] = app.map.toScreen(...b.at), i = take(), to = app.map.toWorld(x + go[0], y + go[1]); T.places[i].at = to; drop(); [...pins.children].find(k => k.at === T.places[i].at)?.focus(); } else if ((e.key === 'Delete' || e.key === 'Backspace') && cls === 'stop') { T.places.splice(n, 1); changed(false); } });
}

// --- the panel ---
export const dur = h => { const m = Math.max(1, Math.round(h * 60)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`; };
function steps(r) { // the numbered roads in the order they are driven, with the short hops folded in
  const of = s => s.n && !s.boat && s.n[0] !== 'S' ? s.n.split('/').slice(0, 2) : [], join = list => { const out = []; for (const s of list) { const a = out.at(-1), both = a && !a.boat && !s.boat && (s.n.length ? a.n.filter(n => s.n.includes(n)) : a.n.length ? [] : null); if (a && !a.boat && !s.boat && (!both || both.length)) { a.m += s.m; a.h += s.h; if (both) a.n = both; } else out.push({ ...s }); } return out; };
  let list = join(r.steps.map(s => ({ ...s, n: of(s), boat: s.boat && s.n }))); for (let least = Math.max(1, r.m * .01); ; least *= 1.4) { for (;;) { let k = -1, low = least; list.forEach((s, i) => { if (s.m < low && !s.boat && [list[i - 1], list[i + 1]].some(a => a && !a.boat)) { low = s.m; k = i; } }); if (k < 0) break; const [s] = list.splice(k, 1), before = list[k - 1] && !list[k - 1].boat, a = list[before ? k - 1 : k]; a.m += s.m; a.h += s.h; if (!before) a.at = s.at; list = join(list); } if (list.length <= 14) return list; }
}
const num1 = m => m < 10 ? m.toFixed(1) : num(m), share = r => r.m ? Math.round((1 - r.dirt / r.m) * 100) : 100;
const spoken = () => { const r = T?.trip; return r ? `${T.places[0].t} to ${T.places.at(-1).t} in ${r.y}: ${dur(r.h)}, ${num(r.m)} miles.${T.now && r.y !== NOW ? ` Today: ${dur(T.now.h)}.` : ''}` : ''; };

function panel() {
  if (!T) return; const r = T.trip, rows = T.places.map((p, i) => { const k = kind(i), b = el('button', { type: 'button', className: 'p' }, el('i'), el('span', { textContent: p ? p.t : ASK[k] })); b.setAttribute('aria-label', p ? `${{ from: 'Start', to: 'End', stop: `Stop ${i}` }[k]}: ${p.t}. Change it` : ASK[k]); if (!p) b.classList.add('none'); if (T.wants === i && !T.adding) b.setAttribute('aria-current', 'true'); b.addEventListener('click', () => { T.adding = false; want(i); });
    const li = el('li', { className: k }, b); if (k === 'stop') { const x = el('button', { type: 'button', className: 'side', innerHTML: CROSS }); x.setAttribute('aria-label', `Take out ${p.t}`); x.addEventListener('click', () => { T.places.splice(i, 1); changed(false); }); li.append(x); } return li; });
  $('#d-places').replaceChildren(...rows); $('#d-swap').disabled = !T.places.some(Boolean); $('#d-add').hidden = !full() || T.places.length > 6;
  const cell = (t, tag = 'td') => el(tag, { textContent: t }), line = (name, t, cls) => el('tr', { className: cls }, el('th', { textContent: name, scope: 'row' }), cell(dur(t.h)), cell(num(t.m)), cell(`${num(t.m / t.h)} mph`), cell(`${share(t)}%`)), sum = $('#d-sum'), y = shown();
  sum.hidden = !r; if (r) sum.replaceChildren(el('thead', {}, el('tr', {}, el('td'), ...['Time', 'Miles', 'Average', 'Paved'].map(t => el('th', { textContent: t, scope: 'col' })))), el('tbody', {}, line(r.y === NOW ? 'Today' : r.y, r, 'then'), ...(r.y !== NOW && T.now ? [line('Today', T.now, '')] : [])));
  const notes = []; if (T.trip === null && full() && T.key) notes.push(y >= NOW ? 'There is no way there by road inside North Carolina.' : `There was no way there by road in ${Math.max(y, FIRST)}.`); if (y < FIRST) notes.push(`The state had no highways of its own before ${FIRST}, so this is the drive in ${FIRST}.`); if (y > NOW) notes.push('This is today’s drive. What NCDOT plans to build is not in it.');
  if (r?.late >= 1) notes.push(`${r.late < 1.95 ? 'About a mile' : `About ${num(r.late)} miles`} of this, in the paler line, ${r.late < 1.95 ? 'has' : 'have'} no road on file for ${r.y}, so the drive follows a newer road there.`); if (r?.steps.some(s => s.boat)) notes.push('The ferry crossing is in the time. The wait for it is not.'); $('#d-note').textContent = notes.join(' '); $('#d-note').hidden = !notes.length;
  $('#d-hint').hidden = !r || T.moved; $('#d-steps').replaceChildren(...(r ? steps(r).map(s => { const t = townNear(...s.at, 90000), sh = el('span', { className: 'sh' }, ...s.n.map(n => shield(n, 1.25))); if (s.boat) sh.innerHTML = BOAT; return el('li', {}, sh, el('span', {}, el('b', { textContent: s.boat || (s.n.length ? s.n.map(tidy).join(' and ') : 'Local roads') }), t && !s.boat ? ` from ${t.n}` : '', el('small', { textContent: `${num1(s.m)} miles, ${dur(s.h)}` }))); }) : []));
  $('#d-way').hidden = !r; $('#d-try').hidden = T.places.some(Boolean);
}
$('#d-try').append(...TRY.map(([a, b]) => { const k = el('button', { type: 'button', className: 'as-link', textContent: `${a} to ${b}` }); k.addEventListener('click', () => { T.places = [town(a), town(b)]; unask(); changed(true); }); return k; }));
$('#d-swap').innerHTML = ARROWS; $('#d-swap').addEventListener('click', () => { T.places.reverse(); changed(false); });
$('#d-add').innerHTML = PLUS; $('#d-add').addEventListener('click', () => { T.adding = true; want(T.places.length - 1); });
$('#d-back').addEventListener('click', shut);

// --- what the rest of the page asks of it, as S.drive ---
const api = {
  get wants() { return T?.wants ?? null; }, get ends() { return T ? [T.places[0], T.places.at(-1)].filter(Boolean).map(p => p.at) : []; }, get times() { return T?.times; }, get signs() { return T?.signs || null; }, get panel() { return !!T; },
  async take(act, t) { const n = T.wants; try { const at = await spotOf(act); if (T) { T.wants = n ?? T.wants; settle({ t, at }); } } catch { say('That place did not come up. Try it again.'); } }, // a pick from the search box
  tap(x, y, px) {
    const ft = app.map.feet(); let t = null, near = px * ft; for (const k of D.towns) { const d = Math.hypot(k.at[0] - x, k.at[1] - y); if (k.from <= S.time && d < near) { near = d; t = k; } } const p = t ? { t: t.n, at: t.at } : { t: nameOf(x, y), at: [x, y] };
    if (T.wants !== null || !full()) return settle(p); const put = (i, add) => () => { pick(null); if (add) T.places.splice(i, 0, p); else T.places[i] = p; changed(false); }, b = (text, go) => { const k = el('button', { type: 'button', textContent: text }); k.addEventListener('click', go); return k; };
    pick({ pin: p.at, t: p.t, extra: el('div', { className: 'row' }, b('Start here', put(0)), b('Go this way', put(nearest(p.at), true)), b('End here', put(T.places.length - 1))) });
  },
  hover(x, y) { if (!T || T.drag || !T.net || !T.ghost) return; const g = T.ghost; if (x === undefined) { if (!g.matches(':hover')) g.hidden = true; return; } const h = T.net.within(x, y, 11 * app.map.feet(), () => true)[0], k = h ? T.trip.legs.findIndex(l => h.i >= l.from && h.i < l.to) : -1; if (k < 0) { g.hidden = true; return; } g.at = [h.x, h.y]; g.leg = k; g.hidden = false; place(); },
  place, cancel: () => { if (full()) unask(); }, year() { if (!T) return; const y = shown(); $('#d-year').textContent = y; if (T.y !== y) { T.y = y; if (full()) { panel(); ask(); } } },
  code: () => T && T.places.some(Boolean) ? `-d${T.places.map(p => p ? p.at.map(v => Math.max(0, Math.round(v / 20))).join('.') : '').join('_')}` : ''
};
function nearest(at) { // where in the list a new stop belongs: on the leg that runs closest to it
  const h = T.net?.within(...at, 4e6, () => true)[0], k = h ? T.trip.legs.findIndex(l => h.i >= l.from && h.i < l.to) : -1; return k < 0 ? T.places.length - 1 : k + 1;
}
export const fromCode = s => s.split('_').map(k => { const [x, y] = k.split('.').map(v => v * 20); if (!x) return null; const t = D.towns.find(t => Math.hypot(t.at[0] - x, t.at[1] - y) < 60); return { t: t ? t.n : nameOf(x, y), at: t ? t.at : [x, y] }; });
