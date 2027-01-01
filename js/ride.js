// The ride: for somebody on a ferry. It finds the boat on its way by the phone's own location and tells what it is passing, and it can be taken from home too.
// The location is used on this page and nowhere else. This file and data/rides.json are kept on the device, so the ride works out on the water without a signal.
import { $, el, S, D, app, END, CALM, later, ferries, rivers, along, mi, num, plural, hear, say } from './core.js';
import { toPlane } from './geo.js';
import { pick, tidy, source } from './card.js';
import { onto, named, rides, reach as reachOf, around, BOAT } from './ferry.js';

const MILE = 5280, main = $('main'), box = $('#ride');
const SVG = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`, BACK = SVG('<path d="M14 5l-7 7 7 7"/>'), ON = SVG('<path d="M10 5l7 7-7 7"/>'), TURN = SVG('<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>'), VOICE = SVG('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11"/>'), HERE = SVG('<circle cx="12" cy="12" r="6"/><circle class="f" cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>');
let T = null, book = null, closed = 0, watch = null, again = 0, lock = null; // T: { f, dir, s (feet from the first landing), list, i (the story on show), now (the last one reached), live, … }

const stories = () => later('rides.json').then(d => { book = d; return d; });
const load = () => { rivers().catch(() => {}); return Promise.all([ferries(), stories()]); };

// --- opening and closing ---
export async function open({ id = null, push = true, find = false } = {}) {
  try { await load(); } catch { return say('The ride did not load. Try it again when there is a signal.'); }
  const f = id && D.ferries.by.get(id); if (T) { if (f) board(f); if (find) locate(); return; }
  const was = { time: S.time, cam: { ...app.map.cam }, moved: app.map.moved }; app.clear(); pick(null); if (S.playing) app.play(false);
  T = { f: null, was }; S.ride = api; main.classList.add('ride'); box.hidden = false; $('#me').setAttribute('aria-label', 'Find my ferry'); $('#side').setAttribute('aria-label', 'A ferry ride'); $('#side').scrollTop = 0; if (S.time !== END) { S.time = END; } app.tell(); app.map.ask();
  if (push && !history.state?.ride) try { history.pushState({ ride: 1 }, ''); } catch {}
  f ? board(f) : pier(); if (find) locate(); app.link();
}
export function leave(back = true) {
  if (!T) return; const { was } = T; off(); T = null; S.ride = null; S.me = null; closed = performance.now(); window.speechSynthesis?.cancel(); main.classList.remove('ride'); box.hidden = true; $('#me').setAttribute('aria-label', 'Roads around me'); $('#side').setAttribute('aria-label', 'Layers and key dates');
  S.time = was.time; app.tell(); app.map.ask(); app.link(); if (back) $('#names').focus({ preventScroll: true });
}
export const shut = () => { if (history.state?.ride) history.back(); else leave(); }; // the phone's own back button does the same thing
addEventListener('popstate', () => { if (T && !history.state?.ride) leave(); });
export const justClosed = () => performance.now() - closed < 700;

// --- on the pier: no boat picked yet ---
const button = (html, go, props = {}) => { const b = el('button', { type: 'button', ...props }); b.insertAdjacentHTML('beforeend', html); b.addEventListener('click', go); return b; };
const head = (title, ...more) => { const b = button(BACK, shut); b.setAttribute('aria-label', 'Close the ride'); return el('header', {}, b, el('h2', { id: 'r-name', textContent: title, tabIndex: -1 }), ...more); };
const PRIVATE = 'Your location stays on your device. It isn’t sent anywhere.';
function pier(note = '', found = null) {
  T.f = T.list = null; const all = found || D.ferries.list.filter(rides), list = all.map(f => { const b = button('', () => found ? begin(f, onto(f, ...T.first)) : board(f)); b.append(el('b', { textContent: f.n }), el('small', { textContent: `${f.min ? `${f.min} minutes, ` : ''}${plural(f.ride || f.facts.length, 'story', 'stories')}` })); return el('li', {}, b); });
  box.replaceChildren(head(found ? 'Which boat are you on?' : 'Ride a ferry'), ...(found ? [] : [
    el('p', { className: 'lead', textContent: 'On a ferry? This follows the boat and tells you what you’re passing: old forts, wrecks, pirates and an inlet that opened overnight.' }),
    ...(navigator.geolocation ? [el('div', { className: 'row' }, button(`${HERE}I’m on a ferry now`, () => locate(), { className: 'main' }))] : []), el('p', { className: 'note', id: 'r-note', textContent: note || `${PRIVATE} Open this page before you sail and it works out there without a signal.` }), el('h3', { textContent: 'Or ride from home' })]), el('ul', { className: 'boats' }, ...list));
  if (found) { S.me = T.first; requestAnimationFrame(() => app.map.fly({ x: T.first[0], y: T.first[1], k: 1 / 260 }, 700)); } else { const b = [1e9, 1e9, -1e9, -1e9]; for (const f of all) if (f.at[0] > 2e6) for (let i = 0; i < f.xy.length; i += 2) { b[0] = Math.min(b[0], f.xy[i]); b[1] = Math.min(b[1], f.xy[i + 1]); b[2] = Math.max(b[2], f.xy[i]); b[3] = Math.max(b[3], f.xy[i + 1]); } requestAnimationFrame(() => app.map.fit(b, 700)); }
}

// --- on board ---
function tales(f, dir) { // its stories in the order they are passed, going this way
  let list = book.list.filter(s => f.id in s.on && (!s.way || s.way === dir)).map(s => ({ ...s, p: dir > 0 ? s.on[f.id] / 1000 : 1 - s.on[f.id] / 1000, from: s.src.map(i => book.src[i]), at: s.at && [s.at[0] * 20, s.at[1] * 20] }));
  if (!list.length) list = (f.facts || []).map(([t, ...src], i, a) => ({ t: '', x: t, p: (i + .4) / a.length, from: src.map(k => D.ferries.src[k]) })); return list.sort((a, b) => a.p - b.p);
}
const feet = () => T.f.run.at(-1), part = () => T.dir > 0 ? T.s / feet() : 1 - T.s / feet(), spotAt = p => (T.dir > 0 ? p : 1 - p) * feet(), ends = f => book.ends[f.id] || ['this side', 'the other side'];
function board(f, live = T.live, s = null, dir = 1) {
  Object.assign(T, { f, live, dir, s: s ?? (dir > 0 ? 0 : f.run.at(-1)), list: tales(f, dir), i: 0, now: 0, fixes: [], lost: 0 }); if (!live) { off(); S.me = null; T.s = spotAt(T.list[0]?.p || 0); } panel(); app.link(); requestAnimationFrame(() => look(true)); hear(`${named(f)}. ${T.list[0] ? `${T.list[0].t}. ${T.list[0].x}` : ''}`);
}
function turn() { T.dir = -T.dir; T.list = tales(T.f, T.dir); T.fixes = []; if (T.live) { T.start = T.s; reach(true); } else { T.i = T.now = 0; T.s = spotAt(T.list[0].p); } panel(); look(true); app.link(); }

// where a story's place is, seen from the boat
function bearing(s) {
  if (!s.at) return ''; const [x, y] = boat(), dx = s.at[0] - x, dy = s.at[1] - y, d = Math.hypot(dx, dy), ahead = along(T.f, Math.max(0, Math.min(feet(), T.s + T.dir * 2000))), behind = along(T.f, Math.max(0, Math.min(feet(), T.s - T.dir * 2000)));
  const a = ((Math.atan2(dx, dy) - Math.atan2(ahead[0] - behind[0], ahead[1] - behind[1])) * 180 / Math.PI + 540) % 360 - 180, side = a < 0 ? 'left' : 'right', b = Math.abs(a), m = d / MILE;
  const far = m < .15 ? 'right here' : m < .4 ? 'a quarter mile' : m < .65 ? 'half a mile' : m < 1.4 ? 'a mile' : `${num(m)} miles`, where = b < 22 ? 'Straight ahead' : b < 65 ? `Ahead on the ${side}` : b < 115 ? `Off the ${side} side` : b < 158 ? `Behind you on the ${side}` : 'Straight behind'; return m < .15 ? 'Right here' : `${where}, about ${far}`;
}
const boat = () => T.live && T.me && T.me.d < 2 * reachOf(T.f) ? T.me.xy : along(T.f, T.s);
function left() { // how far and how long to go
  const m = (1 - part()) * feet() / MILE, speed = pace(), min = speed ? m / speed * 60 : (T.f.min || m / 10 * 60) * (1 - part()); return { m, min, speed };
}
function pace() { // miles an hour over the last few minutes, if that can be told
  const a = T.fixes[0], b = T.fixes?.at(-1); if (!T.live || !a || b.t - a.t < 60e3) return 0; const v = Math.abs(b.s - a.s) / MILE / ((b.t - a.t) / 36e5); return v > 2 && v < 60 ? v : 0;
}
const dur = m => { m = Math.max(1, Math.round(m)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`; };

// --- the panel ---
function panel() {
  const f = T.f, [a, b] = T.dir > 0 ? ends(f) : ends(f).slice().reverse(), flip = button(TURN, turn); flip.setAttribute('aria-label', `Going the other way, to ${a}`); flip.title = 'Going the other way';
  const dots = T.list.map((s, i) => { const d = button('<i></i>', () => show(i)); d.style.left = `${s.p * 100}%`; d.setAttribute('aria-label', s.t || `Story ${i + 1}`); return d; });
  box.replaceChildren(head(`To ${b}`, flip),
    el('div', { className: 'way' }, el('div', { className: 'line' }, el('span', { className: 'gone' }), ...dots, el('span', { className: 'me', innerHTML: BOAT })), el('p', { id: 'r-left' })),
    el('button', { type: 'button', id: 'r-new', hidden: true }), el('article', { id: 'r-story', 'ariaLive': 'off' }),
    el('div', { className: 'row go' }, button(BACK, () => show(T.i - 1), { id: 'r-prev' }), button(`${VOICE}<span>Read aloud</span>`, aloud, { id: 'r-say' }), button(ON, () => show(T.i + 1), { id: 'r-next' })),
    el('p', { className: 'note', id: 'r-note' }), ...(T.live ? [] : [el('div', { className: 'row last' }, ...(navigator.geolocation ? [button(`${HERE}I’m on it now`, () => locate(), {})] : []), button('Other ferries', () => { off(); T.live = false; pier(); }, {}))]));
  $('#r-prev').setAttribute('aria-label', 'The story before'); $('#r-next').setAttribute('aria-label', 'The next story'); $('#r-say').hidden = !('speechSynthesis' in window); $('#r-say').setAttribute('aria-pressed', !!T.aloud); $('#r-new').addEventListener('click', () => show(T.now)); tell(); progress();
}
function progress() {
  const p = part(), { m, min } = left(), q = `${p * 100}%`, wide = box.querySelector('.line').clientWidth; box.querySelector('.line .gone').style.width = q; box.querySelector('.line .me').style.left = q; [...box.querySelectorAll('.line button')].forEach((d, i) => { d.className = Math.abs(T.list[i].p - p) * wide < 18 ? 'under' : i === T.i ? 'on' : T.list[i].p <= p + .002 ? 'past' : ''; }); // under: the boat's own mark covers it
  const next = T.live && T.list[T.now + 1], soon = next && (next.p - p) * left().min / Math.max(.02, 1 - p); const car = /car|cable/.test(T.f.kind), near = T.live && min < 5 && p > .6; $('#r-left').replaceChildren(el('span', { textContent: m < .12 ? 'You’re there.' : `${mi(m)}, about ${dur(min)} to go` }), ...(near && car ? [el('b', { textContent: 'Time to get back to your car' })] : soon > .5 ? [el('span', { textContent: `Next story in ${dur(soon)}` })] : []));
}
function tell() { // the story on show
  const s = T.list[T.i], art = $('#r-story'); if (!s) return art.replaceChildren(); const w = bearing(s);
  art.replaceChildren(...(w ? [el('p', { className: 'where', textContent: w })] : []), ...(s.t ? [el('h3', { textContent: s.t })] : []), el('p', { className: 'x', textContent: tidy(s.x) }), el('p', { className: 'src' }, 'From ', ...s.from.flatMap((k, i) => [i ? ' and ' : '', source({ t: k[0], href: k[1] })])));
  $('#r-prev').disabled = T.i <= 0; $('#r-next').disabled = T.i >= T.list.length - 1; $('#r-new').hidden = true;
}
function show(i, auto) { // a story: from home the boat sails to it, and on board it is only something to read
  if (!T?.list?.[i]) return; T.i = i; if (!T.live) { T.now = i; sail(spotAt(T.list[i].p)); } tell(); progress(); look(); if (T.aloud) speak(); hear(`${bearing(T.list[i])}. ${T.list[i].t}. ${T.list[i].x}`); if (!auto) $('#side').scrollTop = 0;
}
let sailing = 0;
function sail(to) {
  cancelAnimationFrame(sailing); const from = T.s, t0 = performance.now(), ms = CALM.matches ? 0 : 900, step = now => { if (!T?.f || T.live) return; const u = ms ? Math.min(1, (now - t0) / ms) : 1; T.s = from + (to - from) * (1 - (1 - u) ** 3); progress(); app.map.ask(app.map.NAMES); if (u < 1) sailing = requestAnimationFrame(step); else { const w = $('#r-story .where'); if (w) w.textContent = bearing(T.list[T.i]); } }; T.to = to; step(t0);
}
function aloud() { T.aloud = !T.aloud; $('#r-say').setAttribute('aria-pressed', T.aloud); T.aloud ? speak() : speechSynthesis.cancel(); }
function speak() { const s = T.list[T.i]; if (!s || !window.speechSynthesis) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(`${bearing(s)}. ${s.t}. ${s.x}`.replace(/^\. /, '')); u.lang = 'en-US'; u.rate = .97; speechSynthesis.speak(u); }

// --- where the boat is ---
const note = t => { const n = $('#r-note'); if (n) n.textContent = t; };
function locate() { Object.assign(T, { live: true, sure: false, asked: false, at: 0, fixes: [] }); off(); hold(); note('Finding you…'); seek(); }
function seek() { // asks for the location, and asks again after a miss or a locked screen, because some browsers stop for good then
  off(true); watch = navigator.geolocation.watchPosition(fix, e => {
    if (!T) return; if (e.code === 1) { off(); T.live = false; return note('This page isn’t allowed to see your location. You can allow it in your browser’s settings for this site, or ride from home.'); }
    const ago = T.at ? (Date.now() - T.at) / 6e4 : 0; if (!T.at) note('Your device can’t tell where it is right now. It keeps trying.'); else if (ago > 1) note(`Your device last knew where it was ${Math.round(ago)} min ago. It keeps trying.`); clearTimeout(again); again = setTimeout(seek, 4000);
  }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
}
function off(soon) { clearTimeout(again); if (watch !== null) navigator.geolocation.clearWatch(watch); watch = null; if (!soon) { lock?.release?.().catch(() => {}); lock = null; } }
async function hold() { try { lock = await navigator.wakeLock?.request('screen'); } catch {} } // the screen stays on while the boat is being followed
document.addEventListener('visibilitychange', () => { if (!document.hidden && T?.live) { hold(); seek(); } });

const ROUGH = 'Your device only knows roughly where you are so far. If it stays that way, turn on precise location for your browser.';
function course(f, h, c) { // 1 or -1, the way the boat is heading on its line, where the phone can tell
  if (!(c.speed > 1) || !Number.isFinite(c.heading)) return 0; const a = along(f, Math.max(0, h.s - 1500)), b = along(f, Math.min(f.run.at(-1), h.s + 1500)), with_ = Math.cos(Math.atan2(b[0] - a[0], b[1] - a[1]) - c.heading * Math.PI / 180); return Math.abs(with_) < .35 ? 0 : Math.sign(with_);
}
const away = m => m < 10 ? mi(m) : `${num(m)} miles`;
function fix(p) {
  if (!T || !T.live) return; const xy = toPlane(p.coords.longitude, p.coords.latitude); S.me = null; T.at = Date.now(); const rough = p.coords.accuracy > 1500; // in meters
  if (!T.f) { // which boat is this?
    const all = around(...xy), close = all.filter(h => h.d < reachOf(h.f)); if (rough && all[0].d < 30 * MILE) return note(ROUGH);
    if (!close.length) { off(); T.live = false; S.me = xy; return pier(`You don’t seem to be on a ferry. The closest one is ${named(all[0].f)}, ${away(all[0].d / MILE)} from you.`); }
    T.me = { xy, d: close[0].d }; T.first = xy; const h = close[0]; if (close[1]?.d - h.d < .5 * MILE) { if (!T.asked) { T.asked = true; pier('', close.slice(0, 4).map(h => h.f)); } return; } return begin(h.f, h, course(h.f, h, p.coords)); // at a dock with two ferries only the rider knows, until the boat is on its way
  }
  const f = T.f, h = onto(f, ...xy), far = h.d / MILE; if (rough && far < 30) return note(ROUGH); 
  if (!T.sure && h.d > 2 * reachOf(f)) { const o = around(...xy)[0]; if (o.d < reachOf(o.f)) return begin(o.f, o, course(o.f, o, p.coords)); off(); T.live = false; return note(`You’re ${away(far)} from this ferry. You can still ride it from there.`); } // it is another boat, or none
  T.me = { xy, d: h.d }; if (!T.sure) return begin(f, h, course(f, h, p.coords));
  if (h.d > 2 * reachOf(f)) return note(`You’re ${away(far)} from this ferry’s way, so the boat on the map stands still.`);
  T.s = h.s; T.fixes.push({ t: T.at, s: h.s }); while (T.fixes.length > 2 && T.fixes.at(-1).t - T.fixes[0].t > 4 * 60e3) T.fixes.shift();
  const gone = h.s - T.start; if (Math.abs(gone) > Math.max(60, Math.min(.2 * MILE, feet() * .25))) { const way = Math.sign(gone); T.start = h.s; if (way !== T.dir) { T.dir = way; T.list = tales(f, way); reach(true); panel(); look(true); } } // the way it is going, once it has moved enough to tell
  note(`${PRIVATE} The screen stays on while you ride.`); const moved = reach(); progress(); if (!moved) follow(); app.map.ask(app.map.NAMES);
}
function begin(f, h, dir) { dir ||= h.s < f.run.at(-1) / 2 ? 1 : -1; T.sure = true; T.start = h.s; board(f, true, h.s, dir); T.fixes = [{ t: Date.now(), s: h.s }]; reach(true); panel(); look(true); note(`${PRIVATE} The screen stays on while you ride.`); }
function reach(quiet) { // the last story the boat has come to
  const p = part(); let k = 0; T.list.forEach((s, i) => { if (s.p <= p + .004) k = i; }); if (k === T.now && !quiet) return false; const reading = T.i !== T.now; T.now = k;
  if (quiet) { T.i = k; return true; } try { navigator.vibrate?.(70); } catch {} if (!reading) { show(k, true); return true; } const b = $('#r-new'); b.textContent = `New here: ${T.list[k].t || 'another story'}`; b.hidden = false; return false;
}

// --- on the map ---
let touched = -1e6; $('#names').addEventListener('pointerdown', () => { touched = performance.now(); }); $('#names').addEventListener('wheel', () => { touched = performance.now(); }, { passive: true });
function look(whole) { // the boat and what it is passing, or all of the way when there is nothing to point at
  if (!T?.f) return; const s = T.list[T.i], b = T.live ? boat() : along(T.f, T.to ?? T.s), pts = whole || !s?.at ? [along(T.f, 0), along(T.f, feet()), T.f.at, b] : [b, along(T.f, Math.max(0, Math.min(feet(), (T.to ?? T.s) + T.dir * Math.min(feet() * .2, 2.2 * MILE))))]; if (s?.at && Math.hypot(s.at[0] - b[0], s.at[1] - b[1]) < Math.max(9 * MILE, feet() * .5)) pts.push(s.at); T.to = null;
  const r = pts.reduce((r, [x, y]) => [Math.min(r[0], x), Math.min(r[1], y), Math.max(r[2], x), Math.max(r[3], y)], [1e9, 1e9, -1e9, -1e9]), pad = Math.max(1200, (r[2] - r[0] + r[3] - r[1]) * .09); app.map.fit([r[0] - pad, r[1] - pad, r[2] + pad, r[3] + pad], 800, 1 / 24);
}
function follow() { // keep the boat in view, unless the map was just moved by hand
  if (performance.now() - touched < 25000) return; const [w, h] = app.map.size, [x, y] = app.map.toScreen(...boat()); if (x > w * .15 && x < w * .85 && y > h * .15 && y < h * .85) return; const c = app.map.cam; app.map.fly({ x: boat()[0], y: boat()[1], k: c.k }, 600);
}
function paint(c, { toScreen, C }) {
  if (!T?.f) return; const trace = (from, to) => { c.beginPath(); const a = [from, ...T.f.run.filter(s => s > from && s < to), to]; a.forEach((s, i) => { const [x, y] = toScreen(...along(T.f, s)); i ? c.lineTo(x, y) : c.moveTo(x, y); }); }, n = feet(), here = boat(), [bx, by] = toScreen(...here);
  c.lineCap = c.lineJoin = 'round'; trace(0, n); c.strokeStyle = C.paper; c.lineWidth = 7; c.stroke(); c.strokeStyle = C.ferry; c.lineWidth = 3.5; c.globalAlpha = .45; c.stroke(); c.globalAlpha = 1; T.dir > 0 ? trace(0, T.s) : trace(T.s, n); c.stroke();
  const s = T.list[T.i]; if (s?.at) { const [x, y] = toScreen(...s.at); c.beginPath(); c.moveTo(bx, by); c.lineTo(x, y); c.setLineDash([1, 6]); c.lineWidth = 2.5; c.strokeStyle = C.ink; c.globalAlpha = .7; c.stroke(); c.setLineDash([]); c.globalAlpha = 1; c.beginPath(); c.arc(x, y, 7, 0, 7); c.fillStyle = C.mark; c.fill(); c.lineWidth = 2.2; c.strokeStyle = '#14171a'; c.stroke(); }
  for (const k of T.list) { const [x, y] = toScreen(...along(T.f, spotAt(k.p))); c.beginPath(); c.arc(x, y, 3.6, 0, 7); c.fillStyle = C.paper; c.fill(); c.lineWidth = 2; c.strokeStyle = C.ferry; c.stroke(); }
  const a = along(T.f, Math.max(0, Math.min(n, T.s + T.dir * 900))), b = along(T.f, Math.max(0, Math.min(n, T.s - T.dir * 900))), [ax, ay] = toScreen(...a), [qx, qy] = toScreen(...b), g = Math.atan2(ay - qy, ax - qx); c.save(); c.translate(bx, by); c.rotate(g); c.beginPath(); c.moveTo(17, 0); c.quadraticCurveTo(6, -9.5, -11, -7.5); c.lineTo(-11, 7.5); c.quadraticCurveTo(6, 9.5, 17, 0); c.closePath(); c.lineWidth = 5; c.strokeStyle = C.paper; c.stroke(); c.fillStyle = T.live ? C.blue : C.ferry; c.fill(); c.restore(); c.lineCap = 'butt';
}

// --- what the rest of the page asks of it, as S.ride ---
const api = { paint, get on() { return T?.f?.id; }, get live() { return !!T?.live; }, get state() { return T && { f: T.f?.id, dir: T.dir, s: T.s, i: T.i, now: T.now, n: T.list?.length, live: !!T.live }; }, me() { if (!T) return; if (!T.live) return locate(); touched = -1e6; look(); }, code: () => T ? `-w${T.f ? T.f.id : ''}` : '' };
