// On the road: reads each of the state's historical markers out loud as it comes up, by the device's own location, so nobody has to slow down to read one.
// The location is used on this page and nowhere else (here.js). Once the page has been opened it needs no signal.
import { $, el, S, D, app, END, CALM, signwords, mi, num, hear, say } from './core.js';
import { toPlane } from './geo.js';
import * as here from './here.js';
import { aloud, plate, told, voice, list, standing } from './sign.js';

const MILE = 5280, main = $('main'), box = $('#ride'), SVG = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const BACK = SVG('<path d="M14 5l-7 7 7 7"/>'), VOICE = SVG('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 010 6M18 6.5a8 8 0 010 11"/>'), AGAIN = SVG('<path d="M5 12a7 7 0 107-7H7M10 1.5L6.5 5 10 8.5"/>');
let T = null, closed = 0; // T: { words, live, at: [x, y], v: feet a second, dir: [east, north], fixes, done: when each was read, now: the one on show, past: [], line: waiting to be read, talking }

const button = (html, go, props = {}) => { const b = el('button', { type: 'button', ...props }); b.insertAdjacentHTML('beforeend', html); b.addEventListener('click', go); return b; };
const note = t => { const n = $('#r-note'); if (n) n.textContent = t; };
export async function open({ push = true } = {}) {
  let words; try { [words] = await Promise.all([signwords(), app.silver()]); } catch { return say('The markers did not load. Try it again when there is a signal.'); } if (T) return;
  const was = { time: S.time, cam: { ...app.map.cam }, moved: app.map.moved, on: S.on.signs }; app.clear(); app.pick(null); if (S.playing) app.play(false); if (!S.on.signs) app.layer('signs');
  T = { words, was, live: false, at: null, v: 0, dir: null, fixes: [], done: new Map(), now: null, past: [], line: [], talking: false }; S.ride = api; main.classList.add('ride'); box.hidden = false; $('#side').setAttribute('aria-label', 'Markers on the road'); $('#side').scrollTop = 0; S.time = END; app.tell(); app.map.ask();
  if (push && !history.state?.ride) try { history.pushState({ ride: 1 }, ''); } catch {} idle(); app.link();
}
export function leave(back = true) {
  if (!T) return; const { was } = T; here.stop(); window.speechSynthesis?.cancel(); T = null; S.ride = null; S.me = null; closed = performance.now(); main.classList.remove('ride'); box.hidden = true; $('#side').setAttribute('aria-label', 'Layers and key dates');
  S.time = was.time; app.tell(); app.map.ask(); app.link(); if (back) $('#names').focus({ preventScroll: true });
}
export const shut = () => { if (history.state?.ride) history.back(); else leave(); };
addEventListener('popstate', () => { if (T && !history.state?.ride) leave(); });
export const justClosed = () => performance.now() - closed < 700;

// --- the panel ---
const head = () => { const b = button(BACK, shut); b.setAttribute('aria-label', 'Close this'); return el('header', {}, b, el('h2', { id: 'r-name', textContent: 'Markers on the road', tabIndex: -1 })); };
function idle(words = '') { // before it starts
  box.replaceChildren(head(), el('p', { className: 'lead', textContent: 'This reads each historical marker out loud as you come up to it, so nobody has to slow down or look away from the road.' }), el('div', { className: 'row' }, button(`${VOICE}Start`, begin, { className: 'main' })),
    el('p', { className: 'note', id: 'r-note', textContent: words || `Start it before you drive and keep this page on the screen, because it stops when another app covers it. ${here.PRIVATE}` }));
}
function begin() {
  if (!navigator.geolocation) return note('This browser won’t give your location.'); Object.assign(T, { live: true, fixes: [], at: null }); tell('I’ll read each marker as you come up to it.'); panel(); note('Finding you…');
  here.start(fix, (words, over) => { if (!T) return; if (over) { T.live = false; return idle(words); } note(words); });
}
function panel() {
  const quiet = button(VOICE, mute, { id: 'o-voice' }), same = button(`${AGAIN}<span>Say it again</span>`, () => { if (T.now) read(T.now, true); }, { id: 'o-again' });
  box.replaceChildren(head(), el('p', { className: 'up', id: 'o-next' }), el('article', { id: 'o-sign' }), el('div', { className: 'row go' }, same, quiet), el('p', { className: 'note', id: 'r-note' }), el('div', { id: 'o-past' })); show(); next();
}
function mute() { T.mute = !T.mute; if (T.mute) { window.speechSynthesis?.cancel(); T.talking = false; T.line = []; } else tell('Sound on.'); show(); }
function show() { // the sign being read, or the last one that was
  const art = $('#o-sign'), g = T.now; if (!art) return; art.replaceChildren(...(g ? [el('h3', { textContent: !T.talking ? 'The last one' : T.behind ? 'Just passed' : 'Coming up' }), plate(g, T.words)] : [el('p', { className: 'wait', textContent: 'The first one shows up here when you get close to it.' })]));
  $('#o-again').disabled = !g; const q = $('#o-voice'); q.setAttribute('aria-pressed', !T.mute); q.setAttribute('aria-label', T.mute ? 'Sound is off' : 'Sound is on'); q.title = T.mute ? 'Sound is off' : 'Sound is on';
}
function past() { const p = $('#o-past'), all = T.past.filter(g => g !== T.now); if (p) p.replaceChildren(...(all.length ? [el('h3', { textContent: 'Before that' }), list(all.map(g => ({ g })), { first: 5 })] : [])); }
const ahead = g => { const dx = g.x - T.at[0], dy = g.y - T.at[1], d = Math.hypot(dx, dy); return T.dir ? { d, on: dx * T.dir[0] + dy * T.dir[1], off: Math.abs(dx * T.dir[1] - dy * T.dir[0]) } : { d, on: d, off: 0 }; };
function next() { // the closest one the way it is going
  const line = $('#o-next'); if (!line) return; if (!T.at) { line.textContent = ''; return; } let best = null;
  for (const g of D.signs.list) { if (T.done.has(g.i) || !standing(g, END)) continue; const a = ahead(g); if (a.d < 12 * MILE && a.on > 0 && a.off < 400 + a.on * .45 && (!best || a.d < best.d)) best = { g, d: a.d }; }
  T.next = best?.g || null; line.replaceChildren(...(best ? [el('b', { textContent: best.g.n }), ` ${best.d < 1000 ? 'right ahead' : `about ${best.d < 9.5 * MILE ? mi(Math.round(best.d / MILE * 2) / 2 || .5).replace('.0 ', ' ') : `${num(best.d / MILE)} miles`} ahead`}`] : [T.dir ? 'None in the next 12 miles the way you’re going.' : 'None within 12 miles of you.']));
}

// --- talking ---
function tell(text, done) { if (T.mute || !voice(text, done)) done?.(); }
function read(g, again) {
  T.now = g; T.talking = true; T.behind = again || ahead(g).on < -200; if (!again) { T.past.unshift(g); T.done.set(g.i, Date.now()); try { navigator.vibrate?.(70); } catch {} } show(); past(); const words = aloud(g, T.words); hear(words); const my = T, turn = T.turn = (T.turn || 0) + 1;
  const over = () => { if (T !== my || T.turn !== turn || !T.talking) return; clearTimeout(T.safe); T.talking = false; show(); pull(); }; clearTimeout(T.safe); T.safe = setTimeout(over, T.mute ? 9000 : 4000 + words.split(' ').length * 650); if (!T.mute) tell(`Historical marker. ${words}`, over); // some browsers never say that they are done talking
}
function pull() { // the next one waiting. One that is far behind by now only goes in the list, for where too many stand close together
  while (T.line.length && !T.talking) { const g = T.line.shift(); if (ahead(g).d < .6 * MILE) return read(g); T.past.unshift(g); T.done.set(g.i, Date.now()); past(); }
}

// --- where it is ---
function fix(p) {
  if (!T?.live) return; if (p.coords.accuracy > 300) return note(here.ROUGH); const at = toPlane(p.coords.longitude, p.coords.latitude), t = Date.now(), c = p.coords; T.at = at; const was = T.fixes.at(-1);
  if (was && Math.hypot(at[0] - was.at[0], at[1] - was.at[1]) > 800 + .3 * (t - was.t)) { T.fixes = []; T.dir = null; T.v = 0; } T.fixes.push({ t, at }); // farther than a car gets: the spot before was an old or a rough one
  while (T.fixes.length > 2 && t - T.fixes[1].t > 4000) T.fixes.shift();
  const a = T.fixes[0], gone = Math.hypot(at[0] - a.at[0], at[1] - a.at[1]), secs = (t - a.t) / 1000; // since a few seconds ago
  if (c.speed >= 0 && c.speed !== null) T.v = c.speed * 3.281; else if (secs > .5) T.v = Math.min(140, gone / secs);
  if (T.v > 5 && Number.isFinite(c.heading) && c.heading !== null) { const r = c.heading * Math.PI / 180; T.dir = [Math.sin(r), Math.cos(r)]; } else if (gone > 60) T.dir = [(at[0] - a.at[0]) / gone, (at[1] - a.at[1]) / gone];
  const far = Math.max(700, T.v * 14), due = []; // about as far as it goes while one is read
  for (const g of D.signs.list) { if (T.done.has(g.i) || T.line.includes(g) || !standing(g, END) || Math.abs(g.x - at[0]) > far || Math.abs(g.y - at[1]) > far) continue; const h = ahead(g); if (T.v > 12 && T.dir ? h.on > -150 && h.on < far && h.off < 130 + Math.max(0, h.on) * .17 : h.d < 220) due.push({ g, d: h.d }); }
  T.line.push(...due.sort((a, b) => a.d - b.d).map(h => h.g)); if (!T.talking) pull(); next(); note(`${here.PRIVATE} The screen stays on, and it works without a signal.`); follow(); app.map.ask(app.map.NAMES);
}

// --- on the map ---
let touched = -1e6; $('#names').addEventListener('pointerdown', () => { touched = performance.now(); });
function follow(now) { // keeps the car in view with room ahead of it, unless the map was just moved by hand
  if (!T?.at || (!now && performance.now() - touched < 20000)) return; const [w, h] = app.map.size, [x, y] = app.map.toScreen(...T.at); if (!now && T.seen && x > w * .18 && x < w * .82 && y > h * .2 && y < h * .8) return;
  const ft = T.seen && !now ? app.map.feet() : T.v > 30 ? 55 : 22, by = T.dir ? Math.min(w, h) * .24 * ft : 0; app.map.fly({ x: T.at[0] + (T.dir?.[0] || 0) * by, y: T.at[1] + (T.dir?.[1] || 0) * by, k: 1 / ft }, CALM.matches || !T.seen ? 0 : 900); T.seen = true;
}
function paint(c, { toScreen, C }) {
  if (!T?.at) return; const [x, y] = toScreen(...T.at); if (T.now && T.talking) { const [u, v] = toScreen(T.now.x, T.now.y); c.beginPath(); c.moveTo(x, y); c.lineTo(u, v); c.setLineDash([1, 6]); c.lineCap = 'round'; c.lineWidth = 2.5; c.strokeStyle = C.ink; c.stroke(); c.setLineDash([]); c.lineCap = 'butt'; }
  c.save(); c.translate(x, y); if (T.dir) c.rotate(Math.atan2(T.dir[0], T.dir[1])); c.beginPath(); if (T.dir) { c.moveTo(0, -13); c.lineTo(9, 10); c.lineTo(0, 5); c.lineTo(-9, 10); c.closePath(); } else c.arc(0, 0, 7, 0, 7); c.lineJoin = 'round'; c.lineWidth = 5; c.strokeStyle = '#fff'; c.stroke(); c.fillStyle = C.blue; c.fill(); c.restore();
}

// --- what the rest of the page asks of it, as S.ride ---
const api = { paint, all: true, get signs() { return T && new Set([T.next, T.talking && T.now].filter(Boolean).map(g => g.i)); }, get live() { return !!T?.live; }, get state() { return T && { road: true, live: T.live, v: T.v, now: T.now?.id, done: T.past.map(g => g.id), next: T.next?.id, talking: T.talking }; }, me() { if (!T) return; if (!T.live) return begin(); touched = -1e6; follow(true); }, code: () => T ? '-k' : '' };
