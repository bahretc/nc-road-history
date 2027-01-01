// The full story of a road: a timeline beside the map. Reading down it, or pressing play, runs the year and moves the map along.
import { $, el, S, D, app, DESK, CALM, END, hear, say, boxOf, loaded } from './core.js';
import { shield } from './shield.js';
import { stories, full, route, meanwhile, placeOf, mainOf, eventFor, yearsFrom } from './stories.js';
import { light, pick, tidy, alsoList, chip, source } from './card.js';
import { clue, projects, REPORTS } from './clues.js';
import * as plan from './plan.js';

const box = $('#side'), main = $('main'), PLAY = 'M7 4.5v15l13-7.5z', PAUSE = 'M6 4.5h4.5v15H6zM13.5 4.5H18v15h-4.5z';
let T = null, frame = 0, closed = 0; // T: { road, ev, rows, at, playing, was, card }
export const open = () => T?.road || null;
export const justClosed = () => performance.now() - closed < 700;

export async function tale(road, { from = null, play = false, push = true, upTo = 0 } = {}) { // upTo: open it at the event of that year, for a link
  let st, s; try { st = await stories(); s = await full(road, st); await Promise.race([plan.plans().catch(() => {}), new Promise(r => setTimeout(r, 2500))]); s = { ...s, ev: [...s.ev, ...plan.events(road)] }; } catch { return say('The story did not load. Try it again.'); }
  if (!s.ev.length) return say('There is no story for this road yet.');
  const was = T?.was || { time: S.time, cam: { ...app.map.cam }, moved: app.map.moved }, card = T?.card || S.pick; if (T) stop();
  app.clear(); $('#card').hidden = true; S.pick = null;
  light(road, true, yearsFrom(road, s)); plan.only(s.ev.filter(e => e.job).map(e => e.job));
  const used = new Set(), rows = s.ev.map((e, i) => {
    const b = el('button', { type: 'button' }, el('b', { textContent: e.when }), el('span', { textContent: tidy(e.t) })), li = el('li', { className: e.job ? 'ahead' : '' }, b), also = e.job ? [] : meanwhile(st, e.y, 1, used, i % 2 === 1);
    if (from && e.y === from.y && (e.t === from.t || (from.key && e.key === from.key))) b.append(el('small', { textContent: 'The part you tapped' }));
    b.addEventListener('click', () => { stop(); go(i); }); if (e.src) li.append(el('p', { className: 'from' }, 'From ', source(e.src))); if (also.length) { const u = alsoList(also); u.className = 'also'; if (also[0].y !== e.y) u.firstChild.prepend(`${also[0].y}: `); li.append(u); } return li;
  });
  const kin = new Set([mainOf(road)]); if (road.kind !== 'sr') { const d = D.main; for (const i of road.ids) for (const n of [d.route[d.r[i]], ...d.shared[i]]) if (n !== road.name) kin.add(n); }
  const others = [...kin].filter(Boolean).slice(0, 8), from_ = el('p', { className: 'src' });
  if (s.src) from_.append('Most of this comes from ', el('a', { href: s.src, target: '_blank', rel: 'noopener', textContent: `Wikipedia’s article on ${road.name}` }), ', checked against NCDOT’s road file. The gray lines link to their own articles.');
  else from_.append(road.kind === 'sr' ? 'Put together from NCDOT’s road file and old county maps, the National Bridge Inventory and the census. The gray lines link to Wikipedia.' : 'Put together from NCDOT’s road file. The gray lines link to Wikipedia.');
  if (s.ev.some(e => e.src?.href.includes('archive.org'))) from_.append(' North Carolina Roadways, and the newsletter before it, were the State Highway Commission’s own. The State Library of North Carolina put them online.');
  if (s.ev.some(e => !e.src && /^The state (finishes|has finished|is building|is grading) /.test(e.t))) from_.append(' The 1920s projects are from the State Highway Commission’s reports of ', ...Object.entries(REPORTS).flatMap(([y, id], i) => [['', ', ', ' and '][i], el('a', { href: `https://archive.org/details/${id}`, target: '_blank', rel: 'noopener', textContent: y })]), '.');
  $('#s-name').replaceChildren(shield(road.name, 1.5), el('span', { textContent: road.name })); $('#s-lead').textContent = tidy(`${road.street ? `${road.street}. ` : ''}${s.lead}`);
  $('#s-list').replaceChildren(...rows); $('#s-end').replaceChildren(...(others.length ? [el('div', { className: 'chips' }, el('span', { textContent: 'Shares road with' }), ...others.map(n => chip(n, () => tale(route(n)))))] : []), from_);
  T = { road, ev: s.ev, rows, at: -1, playing: false, was, card, quiet: 0 };
  main.classList.add('story', 'sheet'); $('#story').hidden = false; box.scrollTop = 0; box.setAttribute('aria-label', `The story of ${road.name}`);
  if (push && !history.state?.story) try { history.pushState({ story: 1 }, ''); } catch {}
  app.silver().then(m => { // and the state's historical markers along it, from one end to the other
    if (T?.road !== road) return; const all = m.alongRoad(road); if (!all.length) return; if (S.focus) S.focus.signs = new Set(all.map(h => h.g.i)); app.map.ask();
    $('#s-end').prepend(el('div', { className: 'tale-signs' }, el('h3', { textContent: `${all.length === 1 ? 'One historical marker' : `${all.length} historical markers`} along it` }), m.list(all)));
  }, () => {});
  for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame); // let the map take its new size
  if (T?.road !== road) return;
  mark(0); year(s.ev[0].y, 0); app.map.fit(boxOf(road.net, road.ids), 900); app.ticks(s.ev.map(e => e.y)); app.link();
  const k = T.ev.findLastIndex(e => e.y <= upTo); if (k > 0) go(k); else if (play) start(); if (!play) $('#s-name').focus({ preventScroll: true });
}

export function leave(back = true) { // close it and put things back the way they were
  if (!T) return; const { was, card, road } = T; stop(); cancelAnimationFrame(T.run); clearTimeout(T.fly); T = null; closed = performance.now();
  S.gliding = false; light(null); main.classList.remove('story', 'sheet'); $('#story').hidden = true; box.setAttribute('aria-label', 'Layers and key dates'); app.ticks([]); if (!back) return;
  S.time = was.time; app.tell(); app.map.fly({ ...was.cam }, 600); app.map.moved = was.moved;
  if (card?.road) requestAnimationFrame(() => pick(card.i >= 0 ? { [road.kind === 'sr' ? 'back' : 'main']: card.i, as: road.name, T: was.time } : { road }, card.spot)); $('#names').focus({ preventScroll: true });
}
const shut = () => { if (history.state?.story) history.back(); else leave(); }; // the phone's own back button does the same thing
addEventListener('popstate', () => { if (T && !history.state?.story) leave(); });

// --- moving through it ---
function mark(i) { T.rows[T.at]?.querySelector('button').removeAttribute('aria-current'); T.at = i; T.rows.forEach((li, k) => li.classList.toggle('done', k <= i)); T.rows[i].querySelector('button').setAttribute('aria-current', 'true'); }
function year(y, ms) { // run the clock forward to a year, or jump back to it
  cancelAnimationFrame(T.run); if (S.playing) app.play(false); const from = S.time, to = y + 1, my = T, end = () => { S.time = to; S.gliding = false; app.tell(); app.map.ask(); app.link(); };
  if (!ms || CALM.matches || to <= from || to - from > 80) return end();
  S.gliding = true; let t0 = 0; const step = now => { if (T !== my) return; t0 ||= now; const u = Math.min(1, (now - t0) / ms); if (u >= 1) return end(); S.time = from + (to - from) * u; app.tell(); app.map.ask(); T.run = requestAnimationFrame(step); }; T.run = requestAnimationFrame(step);
}
function go(i, { scroll = true, wait = 0, ms = 900 } = {}) {
  const e = T.ev[i], my = T; mark(i); year(e.y, Math.min(1500, 450 + Math.max(0, e.y + 1 - S.time) * 60)); clearTimeout(T.fly);
  T.fly = setTimeout(() => { if (T === my) app.map.fit(placeOf(T.road, e), ms, 1 / { i: 240, us: 220, nc: 170, sr: 80 }[T.road.kind]); }, wait); if (scroll) bring(T.rows[i]); hear(`${e.when}. ${e.t}`);
}
const top = () => $('#story > header').offsetHeight;
function bring(li) { const r = box.getBoundingClientRect(), by = li.getBoundingClientRect().top - r.top - top() - (r.height - top()) * .2; if (Math.abs(by) < 3) return; T.quiet = performance.now() + (CALM.matches ? 300 : 900); box.scrollBy({ top: by, behavior: CALM.matches ? 'auto' : 'smooth' }); }
box.addEventListener('scroll', () => { if (T && !frame) frame = requestAnimationFrame(() => {
  frame = 0; if (!T || performance.now() < T.quiet) return; const r = box.getBoundingClientRect(), line = r.top + top() + (r.height - top()) * .32; let k = 0; // bring() leaves an event just above this line
  T.rows.forEach((li, i) => { if (li.getBoundingClientRect().top <= line) k = i; }); if (box.scrollTop + box.clientHeight >= box.scrollHeight - 3) k = T.rows.length - 1; if (k !== T.at) go(k, { scroll: false, wait: 170 });
}); }, { passive: true });

// --- play ---
const words = t => t.split(' ').length, reading = i => 1100 + words(T.ev[i].t) * 230 + words(T.rows[i].querySelector('.also')?.textContent || '') * 130;
function start() { if (T.at >= T.ev.length - 1) mark(0); T.playing = true; button(); box.scrollTop < 5 && T.at === 0 ? (year(T.ev[0].y, 0), bring(T.rows[0])) : go(T.at); T.next = setTimeout(step, reading(T.at)); }
function step() { if (!T?.playing) return; if (T.at + 1 >= T.ev.length) { stop(); year(END - 1, 900); return app.map.fit(boxOf(T.road.net, T.road.ids), 1100); } go(T.at + 1, { ms: 1400 }); T.next = setTimeout(step, reading(T.at)); }
export function stop() { if (!T) return; clearTimeout(T.next); T.playing = false; button(); }
function button() { const b = $('#s-play'); b.setAttribute('aria-label', T.playing ? 'Pause' : 'Play the story'); b.querySelector('path').setAttribute('d', T.playing ? PAUSE : PLAY); }
export const toggle = () => { if (T) T.playing ? stop() : start(); };
$('#s-play').addEventListener('click', toggle); $('#s-back').addEventListener('click', shut);
for (const [q, e] of [['#side', 'wheel'], ['#side', 'touchmove'], ['#names', 'pointerdown'], ['#names', 'wheel']]) $(q).addEventListener(e, () => { if (T?.playing) stop(); }, { passive: true }); // your hand on it stops the play
export { shut };
export function jump(i) { if (!T) return; const cl = loaded('clues.json'), e = eventFor(T.road, T, i, T.road.net.how[i] > 1 ? clue(cl, T.road, i) : null, projects(cl, T.road, i)) || T.ev[0], far = q => Math.abs(q.y - e.y) + (q.at.some(k => e.at.includes(k)) ? 0 : 30); stop(); go(T.ev.includes(e) ? T.ev.indexOf(e) : T.ev.reduce((a, q, j) => far(q) < far(T.ev[a]) ? j : a, 0)); } // a tap on the road, on the map, goes to that part of its story
