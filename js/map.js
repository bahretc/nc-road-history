// The map itself: where you are looking, touch and mouse, and the three layers of canvas (land, roads, names).
import { toPlane, line, pathOf } from './geo.js';
import { Painter, Flat } from './gl.js';
import { paintShield, shieldSize } from './shield.js';
import { END } from './core.js';
import { label } from './gone.js';

const STATE = { x: 1734000, y: 536000, w: 2700000, h: 1040000 }, LIMIT = { x0: 100000, x1: 3400000, y0: -250000, y1: 1350000 };
const NEAREST = 1 / 10; // px per foot at full zoom; NCDOT's lines are thinned to 45 ft here
const CLASSES = { i: 0, us: 1, nc: 2, sr: 3 };
export const DENSITY = [15, 30, 60, 120, 250, 500, 1000, 1e9]; // people per square mile; the colors are --d0 to --d7 in style.css
const WORDS = [ // [text, lon, lat, sea, show from this many feet a pixel down to that many]
  ['Atlantic Ocean', -76.15, 34.05, 1, 9000, 700], ['Pamlico Sound', -75.98, 35.3, 1, 2600, 90], ['Albemarle Sound', -76.12, 36.07, 1, 1700, 90], ['Virginia', -78.9, 37.12, 0, 9000, 500],
  ['South Carolina', -80.75, 34.35, 0, 9000, 500], ['Tennessee', -83.9, 36.05, 0, 9000, 500], ['Georgia', -83.75, 34.45, 0, 9000, 500], ['Kentucky', -84.2, 37.6, 0, 9000, 2000], ['West Virginia', -80.9, 38.4, 0, 9000, 2000]
].map(([t, lo, la, ...r]) => [t, ...toPlane(lo, la), ...r]);
const hex = (c, a = 1) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).concat(a);
const mix = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = t => t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
const CALM = matchMedia('(prefers-reduced-motion: reduce)');

const LAND = 2, ROADS = 4, NAMES = 8, ALL = LAND | ROADS | NAMES;
const sharpest = () => Math.min(2.25, Math.max(1, devicePixelRatio || 1)), margin = (w, h) => Math.round(clamp(Math.min(w, h) * .19, 60, 130)); // memory goes with the square of both

export function createMap(stage, S, D, on) {
  const [land, roads, words, names] = ['land', 'roads', 'words', 'names'].map(id => stage.querySelector('#' + id)), L = land.getContext('2d'), T = words.getContext('2d');
  { const r = stage.getBoundingClientRect(), d = sharpest(), m = 2 * margin(r.width, r.height); roads.width = Math.round((r.width + m) * d); roads.height = Math.round((r.height + m) * d); } // the right size before anything is set up on it
  let P = new Painter(roads); if (!P.gl) P = new Flat(roads);
  const cam = { x: STATE.x, y: STATE.y, k: 1e-4 };
  let w = 0, h = 0, M = 0, dpr = 1, dirty = 0, C = {}, hills = null, flight = 0, moved = false;
  P.onback = () => ask();

  // --- colors come from style.css, so the panel and the map always agree ---
  function colors() {
    const s = getComputedStyle(document.documentElement);
    for (const n of ['paper', 'ink', 'soft', 'sea', 'seaink', 'land', 'away', 'county', 'state', 'i', 'us', 'nc', 'sr', 'dirt', 'new', 'rail', 'trail', 'home', 'bridge', 'town', 'plan', 'mark', 'work', 'due', 'gone', 'route', 'blue', 'ferry', 'plate', 'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7']) C[n] = s.getPropertyValue('--' + n).trim();
    C.dark = s.colorScheme === 'dark'; chips.clear(); layers[1].key = ''; on.colors?.([1, 3, 5].map(i => parseInt(C.land.slice(i, i + 2), 16)), C.dark); ask();
  }

  // --- shapes, kept ready in state plane feet: thin copies at first, and the full ones once they are here ---
  const shape = {}; let railYears = [], cuts = [], plan = null;
  function fill({ base, rail, arcs }, q) { // q: feet per step in the packed lines
    if (base) { D.base = base; shape.nc = pathOf(base.nc.map(g => line(g, q)), true); shape.away = pathOf(Object.values(base.states).flat().map(g => line(g, q)), true); base.lakes.forEach(k => { k.path = pathOf(k.g.map(g => line(g, q)), true); }); }
    if (rail) { D.rail = rail; rail.forEach(r => { r.xy = line(r.g, q); }); rail.sort((a, b) => a.y - b.y); railYears = [...new Set(rail.map(r => r.y))]; tracks.i = -1; }
    if (arcs) { D.counties.arcs = arcs; arcs.forEach(a => { a.xy = line(a.g, q); }); cuts = [...new Set(arcs.flatMap(a => a.t.flat()))].sort((a, b) => a - b); lines.i = -1; }
    layers[1].key = ''; ask(LAND);
  }
  const since = (list, t) => { let i = 0; while (i < list.length && list[i] < t) i++; return i; };
  let lines = { i: -1 }, tracks = { i: -1 };
  const countyLines = t => { const i = since(cuts, t); if (lines.i !== i) lines = { i, path: pathOf(D.counties.arcs.filter(a => a.t.some(([s, e]) => s < t && e >= t)).map(a => a.xy)) }; return lines.path; };
  const railLines = t => { const i = since(railYears, t); if (tracks.i !== i) tracks = { i, path: pathOf(D.rail.filter(r => r.y < t).map(r => r.xy)) }; return tracks.path; };
  const paths = t => !D.trails || (!S.on.trails && t > 1921) ? [] : D.trails.filter(k => k.y < t); // the old trails: on their own before the state had roads, and in any year with the layer on
  const alive = t => D.counties.units.filter(u => u.s < t && u.e >= t);
  const census = t => clamp(Math.floor((t - .001) / 10) * 10, 0, 2020);
  const people = (u, t) => { const y = census(t); return y < 1790 ? null : D.counties.pop?.[y][u.n] ?? null; };

  // --- where you are looking ---
  const feet = () => 1 / cam.k, toScreen = (x, y) => [(x - cam.x) * cam.k + w / 2, h / 2 - (y - cam.y) * cam.k], toWorld = (x, y) => [cam.x + (x - w / 2) / cam.k, cam.y - (y - h / 2) / cam.k];
  const least = () => Math.min(w / STATE.w, h / STATE.h) * .8;
  function hold() { cam.k = clamp(cam.k, least(), NEAREST); cam.x = clamp(cam.x, LIMIT.x0, LIMIT.x1); cam.y = clamp(cam.y, LIMIT.y0, LIMIT.y1); }
  function ask(n = ALL) { dirty |= n; on.wake(); }
  let went = 0, pace = [0, 0], was = null; // when the map last moved, and how fast it goes in pixels a millisecond
  function look() {
    hold(); const now = performance.now(), dt = now - went; pace = was && dt < 120 ? [0, 1].map(i => mix(pace[i], (i ? was.y - cam.y : cam.x - was.x) * cam.k / Math.max(4, dt), .4)) : [0, 0]; went = now; was = { x: cam.x, y: cam.y }; ask(1); on.moved?.();
  }
  function zoomAt(sx, sy, f) { const [x, y] = toWorld(sx, sy); cam.k = clamp(cam.k * f, least(), NEAREST); cam.x = x - (sx - w / 2) / cam.k; cam.y = y + (sy - h / 2) / cam.k; look(); }
  function fly(to, ms = 700) {
    cancelAnimationFrame(flight); moved = true;
    const from = { ...cam }, end = { x: to.x, y: to.y, k: clamp(to.k, least(), NEAREST) };
    if (CALM.matches || !ms) { Object.assign(cam, end); return look(); }
    const t0 = performance.now(), step = now => {
      const t = Math.min(1, (now - t0) / ms), e = ease(t), k = from.k * (end.k / from.k) ** e, u = Math.abs(end.k / from.k - 1) < .01 ? e : (1 / k - 1 / from.k) / (1 / end.k - 1 / from.k);
      cam.k = k; cam.x = mix(from.x, end.x, u); cam.y = mix(from.y, end.y, u); look();
      if (t < 1) flight = requestAnimationFrame(step);
    };
    flight = requestAnimationFrame(step);
  }
  // bring a box into the part of the map that nothing covers: on.covered() gives the pixels taken at the top, right, bottom and left
  function fit([x0, y0, x1, y1], ms, most = NEAREST / 2) {
    let [a, b, c, d] = on.covered?.() || [0, 0, 0, 0]; if (h - a - c < 90) a = c = 0; if (w - b - d < 120) b = d = 0;
    const W = w - b - d - 48, H = h - a - c - 44, k = clamp(Math.min(most, W / Math.max(1, x1 - x0), H / Math.max(1, y1 - y0)), least(), NEAREST);
    fly({ x: (x0 + x1) / 2 - (d - b) / 2 / k, y: (y0 + y1) / 2 + (a - c) / 2 / k, k }, ms);
  }
  const home = ms => { fly({ x: STATE.x, y: STATE.y, k: Math.min(w / STATE.w, h / STATE.h) * .97 }, ms); moved = false; };

  // --- fingers, mouse, keys ---
  const down = new Map(); let start = null, trail = [], lastTap = 0, tapWait = 0;
  const spot = e => { const r = stage.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  names.addEventListener('pointerdown', e => {
    if (e.button) return;
    names.setPointerCapture(e.pointerId); cancelAnimationFrame(flight);
    const p = spot(e); down.set(e.pointerId, p); if (down.size === 1) { start = { ...p, t: e.timeStamp, far: false }; trail = []; } else if (start) start.far = true;
  });
  names.addEventListener('pointermove', e => {
    const p = spot(e), was = down.get(e.pointerId);
    if (!was) { if (e.pointerType === 'mouse') on.hover?.(...toWorld(p.x, p.y), p); return; }
    if (down.size === 1) {
      if (!start.far && Math.hypot(p.x - start.x, p.y - start.y) < 7) return;
      if (!start.far) { start.far = true; was.x = p.x; was.y = p.y; names.classList.add('drag'); }
      cam.x -= (p.x - was.x) / cam.k; cam.y += (p.y - was.y) / cam.k; trail.push({ ...p, t: e.timeStamp }); if (trail.length > 8) trail.shift();
      down.set(e.pointerId, p); moved = true; look();
    } else {
      const other = [...down].find(([id]) => id !== e.pointerId)[1], d0 = Math.hypot(was.x - other.x, was.y - other.y), d1 = Math.hypot(p.x - other.x, p.y - other.y), m0 = [(was.x + other.x) / 2, (was.y + other.y) / 2], m1 = [(p.x + other.x) / 2, (p.y + other.y) / 2];
      cam.x -= (m1[0] - m0[0]) / cam.k; cam.y += (m1[1] - m0[1]) / cam.k; down.set(e.pointerId, p); moved = true; if (d0 > 8) zoomAt(m1[0], m1[1], d1 / d0); else look();
    }
  });
  const lift = e => {
    if (!down.delete(e.pointerId)) return;
    names.classList.remove('drag');
    if (down.size || !start) return;
    const p = spot(e);
    if (!start.far && e.type === 'pointerup') {
      const twice = e.timeStamp - lastTap < 300; lastTap = twice ? 0 : e.timeStamp; clearTimeout(tapWait);
      if (twice) { on.touch?.(); const [x, y] = toWorld(p.x, p.y), k = cam.k * 2.2; fly({ k, x: x - (p.x - w / 2) / Math.min(k, NEAREST), y: y + (p.y - h / 2) / Math.min(k, NEAREST) }, 300); }
      else { const at = [...toWorld(p.x, p.y), e.pointerType === 'mouse' ? 12 : 26]; on.touch?.(...at); tapWait = setTimeout(() => on.tap(...at), 230); } // a second tap means zoom, so the answer waits a moment for it
      return;
    }
    const a = trail[0], b = trail.at(-1); // let go while moving: glide to a stop
    if (CALM.matches || !a || e.timeStamp - b.t > 60 || b.t - a.t < 8) return;
    let vx = (b.x - a.x) / (b.t - a.t), vy = (b.y - a.y) / (b.t - a.t), t0 = performance.now();
    const glide = now => { const dt = Math.min(40, now - t0), f = .995 ** dt; t0 = now; cam.x -= vx * dt / cam.k; cam.y += vy * dt / cam.k; vx *= f; vy *= f; look(); if (Math.hypot(vx, vy) > .02) flight = requestAnimationFrame(glide); };
    flight = requestAnimationFrame(glide);
  };
  names.addEventListener('pointerleave', () => on.hover?.());
  names.addEventListener('pointerup', lift); names.addEventListener('pointercancel', lift);
  names.addEventListener('wheel', e => { e.preventDefault(); cancelAnimationFrame(flight); moved = true; const p = spot(e), px = e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? 400 : 1); zoomAt(p.x, p.y, Math.exp(-clamp(px, -240, 240) * (e.ctrlKey ? .01 : .0018))); }, { passive: false });
  names.addEventListener('keydown', e => {
    const s = 90 / cam.k, go = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, s], ArrowDown: [0, -s] }[e.key];
    if (go) fly({ x: cam.x + go[0], y: cam.y + go[1], k: cam.k }, 160); else if (e.key === '+' || e.key === '=') zoomBy(1.6); else if (e.key === '-') zoomBy(1 / 1.6); else if (e.key === '0') home(400); else if (e.key === 'Enter') on.tap(cam.x, cam.y, 30); else return;
    e.preventDefault();
  });
  const zoomBy = f => fly({ x: cam.x, y: cam.y, k: cam.k * f }, 260);

  // --- drawing ---
  const flat = (c, d) => c.setTransform(d, 0, 0, d, M * d, M * d), world = (c, d) => c.setTransform(cam.k * d, 0, 0, -cam.k * d, (M + w / 2 - cam.x * cam.k) * d, (M + h / 2 + cam.y * cam.k) * d);
  const split = () => S.compare ? [[0, S.split * w, S.time], [S.split * w, w, S.end, true]] : [[-M, w + M, S.time]], room = (c, d) => { const W = Math.round((w + 2 * M) * d), H = Math.round((h + 2 * M) * d); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } };
  const landKey = () => split().map(([a, b, t]) => [a | 0, b | 0, since(cuts, t), since(railYears, t), paths(t).length, D.base.lakes.filter(k => k.y < t).length, S.on.people ? census(t) : 0, t >= S.end, t > S.end && !!D.plans, D.olds?.passed(t), D.ferries && D.ferries.list.reduce((n, f) => n + (f.a < t) + (f.live(t) ? 1000 : 0), 0)]).join() + [w, h, dpr, JSON.stringify(S.on), !!hills, !!D.counties.pop, S.before?.key];

  function drawLand() {
    const d = Math.min(dpr, S.before ? 2.25 : 1.75), ft = feet(); room(land, d);
    flat(L, d); L.fillStyle = C.sea; L.fillRect(-M, -M, w + 2 * M, h + 2 * M); L.lineJoin = 'round';
    world(L, d); L.fillStyle = C.away; L.fill(shape.away); L.strokeStyle = C.state; L.globalAlpha = .45; L.lineWidth = .8 * ft; L.stroke(shape.away); L.globalAlpha = 1;
    for (const [x0, x1, t, now] of split()) {
      L.save(); flat(L, d); L.beginPath(); L.rect(x0, -M, x1 - x0, h + 2 * M); L.clip();
      if (S.before && !now) { L.fillStyle = S.before.paper; L.fillRect(x0, -M, x1 - x0, h + 2 * M); S.before.paint(L, { ...cam, d, ox: M + w / 2, oy: M + h / 2, box: [...toWorld(x0, h + M), ...toWorld(x1, -M)] }); L.restore(); continue; } // before.js puts the old maps here
      world(L, d);
      L.save(); L.clip(shape.nc, 'evenodd');
      flat(L, d); L.fillStyle = C.land; L.fillRect(x0, -M, x1 - x0, h + 2 * M);
      if (hills && S.on.relief) { const m = hills.m, [rx, ry] = toScreen(m.x, m.y); L.globalAlpha = clamp((ft - 60) / 440, .2, 1); L.imageSmoothingQuality = 'medium'; L.drawImage(hills.b, rx, ry, m.w * m.step * cam.k, m.h * m.step * cam.k); L.globalAlpha = 1; } // it blurs up close, so it steps back
      world(L, d);
      if (S.on.people && D.counties.pop) { L.globalAlpha = .78; for (const u of alive(t)) { const n = people(u, t); if (n === null) continue; u.path ||= pathOf(u.g.map(g => line(g)), true); L.fillStyle = C['d' + DENSITY.findIndex(c => n / u.a < c)]; L.fill(u.path); } L.globalAlpha = 1; }
      if (D.rivers) { L.fillStyle = C.sea; L.fill(D.rivers.path ||= pathOf(D.rivers.wide, true), 'evenodd'); }
      if (D.rivers && ft < 1900) { L.strokeStyle = C.sea; L.lineCap = 'round'; for (const k of D.rivers.list) { L.lineWidth = Math.max(k[1], (ft > 900 ? 1.1 : 1.8) * ft); L.stroke(k.path ||= pathOf([k.xy])); } L.lineCap = 'butt'; }
      L.fillStyle = C.sea; for (const k of D.base.lakes) if (k.y < t) L.fill(k.path);
      if (S.on.counties) { L.strokeStyle = C.county; L.lineWidth = (ft > 1500 ? .8 : 1.1) * ft; L.stroke(countyLines(t)); }
      L.restore();
      L.strokeStyle = C.state; L.lineWidth = 1.2 * ft; L.stroke(shape.nc);
      if (S.on.rail) {
        L.strokeStyle = C.rail; L.globalAlpha = t > 1921 ? .55 : 1; L.lineWidth = (ft > 1500 ? 1 : 1.3) * ft; L.stroke(railLines(t));
        if (ft < 2600) { L.lineWidth = 5 * ft; L.setLineDash([1.1 * ft, 6 * ft]); L.stroke(railLines(t)); L.setLineDash([]); }
        L.globalAlpha = 1;
      }
      for (const k of paths(t)) { // round dots for a trail, dashes for a wagon road, short ones for planks
        L.strokeStyle = C.trail; L.lineCap = 'round'; L.lineWidth = (k.k === 'trail' ? 2.6 : 2.2) * ft; L.globalAlpha = t > 1921 ? .8 : 1; L.setLineDash((k.k === 'trail' ? [.1, 5.5] : k.k === 'plank' ? [3.5, 4.5] : [9, 5.5]).map(v => v * ft)); L.stroke(k.path ||= pathOf(k.xy));
        L.setLineDash([]); L.lineCap = 'butt'; L.globalAlpha = 1;
      }
      if (S.on.ferries && D.ferries) for (const f of D.ferries.list) { // dashes over the water, and dots where one has stopped
        if (!f.seen(t, ft) || f.m * 5280 < 6 * ft) continue; const live = f.live(t); L.strokeStyle = C.ferry; L.lineWidth = (live ? mix(1.7, 3.2, at()) : 1.5) * ft; L.globalAlpha = live ? 1 : .65; L.setLineDash((live ? [6, 4] : [1.5, 4.5]).map(v => v * ft)); L.stroke(f.path ||= pathOf([f.xy])); L.setLineDash([]); L.globalAlpha = 1;
      }
      if (S.on.plan && t >= S.end && D.main) { plan ||= pathOf(D.main.plan.map(p => line(p.g))); L.strokeStyle = C.plan; L.lineWidth = 2.4 * ft; L.setLineDash([7 * ft, 5 * ft]); L.stroke(plan); L.setLineDash([]); }
      if (D.olds) for (const [on, road] of [[S.on.former, false], [S.on.gone, true]]) if (on) { // what has left the map by then: highways that are other roads now, and roads that are gone
        const z = at(), w = mix(1.3, 4.5, z) * ft; L.strokeStyle = road ? C.gone : C.soft; L.lineWidth = w * (road ? 1.25 : 1); L.globalAlpha = road ? 1 : .75; L.setLineDash([mix(3, 9, z) * ft, mix(2, 6, z) * ft]); L.stroke(D.olds.ghosts(t, road)); L.setLineDash([]); L.globalAlpha = 1;
      }
      if (S.on.loose && t > S.end && D.plans) { // projects with no construction money yet: dashes, and rings where there is only a point
        const k = D.plans.loose; k.path ||= pathOf(k.lines); L.strokeStyle = C.work; L.lineWidth = mix(2.6, 7, at()) * ft; L.setLineDash([mix(4, 9, at()) * ft, mix(3, 6, at()) * ft]); L.stroke(k.path); L.setLineDash([]);
        L.lineWidth = 1.6 * ft; L.beginPath(); const r = mix(2.2, 7, at()) * ft; for (const [x, y] of k.dots) { L.moveTo(x + r, y); L.arc(x, y, r, 0, 7); } L.stroke();
      }
      L.restore();
    }
  }

  const at = () => clamp((Math.log2(6800) - Math.log2(feet())) / (Math.log2(6800) - Math.log2(12)), 0, 1);
  function drawRoads() {
    if (!P.ready()) return ask(ROADS);
    P.size(w + 2 * M, h + 2 * M, dpr); P.clear(); const main = P.nets.has('main') ? 'main' : 'first', back = feet() < 700 && P.nets.has('back') ? 'back' : 'far';
    const z = at() ** 1.25, far = feet() > 420, W = [mix(1.9, 9, z), mix(1.15, 7, z), mix(.66, 5.5, z), mix(.42, 3.6, z), mix(.42, 3.6, z)], a = mix(.62, 1, clamp(z * 2.4, 0, 1));
    const F = S.focus?.road ? S.focus : null, grow = S.playing || S.gliding, land = hex(C.land), pale = (c, much) => hex(c).map((v, i) => i < 3 ? mix(land[i], v, much) : 1);
    const plain = faded => { // in a story, and in the years after today, the roads fade toward the land to leave the stage to the road or the projects
      const col = (k, on, alpha, much) => !on ? hex(C[k], 0) : faded ? pale(C[k], much) : hex(C[k], alpha);
      return { w: W, c: [col('i', S.on.i, 1, .4), col('us', S.on.us, 1, .4), col('nc', S.on.nc, mix(.8, 1, clamp(z * 2.4, 0, 1)), .4), col('sr', S.on.sr, a, .3), col('dirt', S.on.sr, a, .3)], fresh: hex(C.new, faded ? 0 : 1), edge: hex(C.land, faded ? .3 : .75), dated: !S.on.undated, grow };
    };
    const due = { w: [mix(1.15, 5, z), mix(.8, 4, z), 0, 0, 0], c: Array(5).fill(hex(C.due)), fresh: hex(C.due), edge: hex(C.land), dated: false, grow: false }, job = { ...due, w: [mix(2.3, 7, z), mix(1.7, 5, z), 0, 0, 0], fresh: hex(C.work), grow, span: 1.05, only: true }; // what is planned: the year's own projects stand out from the ones before
    const one = F && { w: W.map(v => Math.max(v, F.alone ? 3 : 2.2)), c: ['i', 'us', 'nc', 'sr', 'dirt'].map(k => hex(C[k])), fresh: hex(C.new), edge: hex(C.mark), dated: false, grow };
    const ghost = F?.alone && { ...one, w: Array(5).fill(mix(1.8, 4, z)), c: Array(5).fill(pale(C.soft, .58)), grow: false }; // where it will run
    for (const [x0, x1, t, now] of split()) {
      P.slice(x0 + M, x1 + M); if (S.before && !now) { S.before.band(P, cam, 1.7); continue; } const ahead = t > S.end && !S.drive, style = plain(F?.alone || ahead || S.drive);
      if (S.on.homes) P.points(cam, t, 'homes', { px: clamp(1.05 + z * 4, 1, 4), col: hex(C.home, far ? .6 : .75), fresh: hex(C.home, .95) });
      if (S.over) P.roads(cam, 9999, 'over', { ...style, edge: hex(C.mark), dated: false, c: style.c.map(() => [1, 1, 1, 1]) }, mix(2.4, 4, z));
      if (S.on.sr) P.roads(cam, t, back, style);
      if (feet() < 700 && P.nets.has('lost')) { // roads that only the old maps have: as roads while they were there, and thin afterwards
        if (S.on.sr) P.roads(cam, t, 'lost', style); if (S.on.gone) { const c = hex(C.gone, mix(.5, .8, clamp(z * 2.4, 0, 1))); P.roads(cam, t, 'lost', { w: W.map(() => mix(.5, 2, z)), c: [c, c, c, c, c], fresh: hex(C.gone, 0), edge: c, dated: false, grow: false, past: true }); }
      }
      P.roads(cam, t, 'old', style, mix(.9, 1.5, z)); P.roads(cam, t, 'old', style); // highways that are other roads now, or gone, in the years they were highways
      P.roads(cam, t, main, style, mix(.9, 1.5, z)); P.roads(cam, t, main, style);
      if (F) { if (ghost) P.roads(cam, 9999, 'focus', ghost); else P.roads(cam, 9999, 'part', one, mix(4.5, 6, z)); P.roads(cam, t, 'focus', one, mix(1.8, 3, z)); P.roads(cam, t, 'focus', one); }
      if (ahead && S.on.plans) {
        const key = F?.alone ? 'coming' : 'plans', px = mix(2.8, 10, z), rim = mix(1, 2.2, z); P.roads(cam, t, key, due); if (feet() < 1300 || F?.alone) P.points(cam, t, key, { px: px * .8, col: hex(C.due), fresh: hex(C.due) });
        P.roads(cam, t, key, job, rim); P.roads(cam, t, key, job); for (const [s, c] of [[px + rim * 1.4, C.land], [px, C.work]]) P.points(cam, t, key, { px: s, col: hex(c), fresh: hex(c), span: 1.05, only: true });
      }
      if (S.drive) for (const [a, b, more] of [[hex(C.land), hex(C.land), mix(2, 3, z)], [hex(C.route), pale(C.route, .55), 0]]) P.roads(cam, 9999, 'way', { w: [mix(4.4, 9, z), mix(3.6, 7, z), mix(2.2, 3.6, z), 0, 0], c: [a, b, a, a, a], fresh: hex(C.route, 0), edge: a, dated: false, grow: false }, more); // the drive: paler where it runs on a road with no year that early, and thin on a ferry
      if (S.on.bridges) P.points(cam, t, 'bridges', { px: mix(1.8, 11, z), col: hex(C.bridge, .9), fresh: hex(C.new), square: true });
    }
  }

  // route markers, drawn once each and stamped
  const chips = new Map();
  function chip(name) {
    if (chips.has(name)) return chips.get(name);
    const [b, v] = shieldSize(name), c = document.createElement('canvas'), d = Math.max(2, dpr), x = c.getContext('2d'); c.width = (b + 4) * d; c.height = (v + 4) * d; x.scale(d, d); x.translate(2, 2); paintShield(x, name);
    const o = { c, w: b + 4, h: v + 4 }; chips.set(name, o); return o;
  }

  function boat(x, y, r) { // a small boat on a round mark
    const k = r / 10; T.save(); T.translate(x, y); T.scale(k, k); T.fillStyle = '#fff'; if (C.dark) T.fillStyle = C.land; T.beginPath(); T.moveTo(-6.6, 1); T.lineTo(6.6, 1); T.lineTo(4.4, 4.8); T.lineTo(-4.4, 4.8); T.closePath(); T.rect(-3.4, -2.6, 5.6, 2.6); T.rect(-1.4, -5, 2, 2); T.fill(); T.restore();
  }
  const made = new Map();
  function stamp(x, y, s) { // the signs all look the same, so one is drawn once and then copied
    const key = `${s} ${dpr} ${C.dark}`, w = 16 * s, h = 20 * s; let c = made.get(key); if (!c) { c = document.createElement('canvas'); c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * dpr); const t = c.getContext('2d'); t.scale(dpr, dpr); post(w / 2, 19 * s, s, null, t); made.set(key, c); }
    T.drawImage(c, Math.round((x - w / 2) * dpr) / dpr, Math.round((y - 19 * s) * dpr) / dpr, c.width / dpr, c.height / dpr);
  }
  function post(x, y, s, halo, T = words.getContext('2d')) { // a small silver sign, its post on the spot
    const edge = '#14171a'; T.save(); T.translate(x, y); T.scale(s, s); T.lineJoin = 'round'; T.beginPath(); T.moveTo(-6.5, -6); T.lineTo(-6.5, -15.5); T.lineTo(-2.7, -15.5); T.arc(0, -15.5, 2.7, Math.PI, 0); T.lineTo(6.5, -15.5); T.lineTo(6.5, -6); T.closePath();
    if (halo) { T.strokeStyle = halo; T.lineWidth = 5; T.stroke(); T.fillStyle = halo; T.fillRect(-2.6, -6, 5.2, 7.4); } T.fillStyle = C.dark && !halo ? C.plate : edge; T.fillRect(-1, -6, 2, 6.4); T.fillStyle = C.plate; T.fill(); T.strokeStyle = edge; T.lineWidth = 1.3; T.stroke();
    T.globalAlpha = .75; T.lineWidth = .95; T.beginPath(); T.moveTo(-4, -12.4); T.lineTo(4, -12.4); T.moveTo(-4, -9.5); T.lineTo(4, -9.5); T.stroke(); T.restore();
  }
  const size = (n, ft) => ft < 260 ? 3 : Math.max(1.5, Math.sqrt(n) / 88 * clamp(1.75 - ft / 7000, .8, 1.6));
  function drawNames() {
    const d = dpr, ft = feet();
    room(words, d); T.setTransform(1, 0, 0, 1, 0, 0); T.clearRect(0, 0, words.width, words.height); flat(T, d); T.lineJoin = 'round'; T.textBaseline = 'middle';
    if (D.signs) for (const g of D.signs.list) g.px = null;
    for (const [x0, x1, t, now] of split()) {
      const old = S.before && !now; T.save(); T.beginPath(); T.rect(x0, -M, x1 - x0, h + 2 * M); T.clip();
      const taken = [], free = (a, b, c, e, pad = 0) => { for (const q of taken) if (a - pad < q[2] && c + pad > q[0] && b - pad < q[3] && e + pad > q[1]) return false; return true; };
      const text = (s, x, y, font, fill, halo = C.land, width = 3) => { T.font = font; T.strokeStyle = halo; T.lineWidth = width; T.strokeText(s, x, y); T.fillStyle = fill; T.fillText(s, x, y); };
      T.textAlign = 'center'; if (S.pick?.sign !== undefined) { const [px, py] = toScreen(...S.pick.at); taken.push([px - 15, py - 37, px + 15, py + 3]); }
      const posts = []; if (D.signs && !old) { // the silver signs: near to, all that stand by then, and from farther off only the ones along a road or a drive
        const lit = S.drive ? S.drive.signs : S.ride ? S.ride.signs : S.focus?.signs, only = S.drive || (S.ride && !S.ride.all) || S.focus?.alone;
        if (S.on.signs || lit) for (const g of D.signs.list) {
          if (g.i === S.pick?.sign) { g.px = 1.9; continue; } if (g.from >= t || !(lit?.has(g.i) || (!only && S.on.signs && ft < 420))) continue; const [px, py] = toScreen(g.x, g.y); if (px < x0 - 10 || px > x1 + 10 || py < -M - 10 || py > h + M + 20) continue;
          const p = { g, px, py, s: ft < 130 ? 1 : ft < 700 ? .85 : 0, must: S.ride && lit?.has(g.i), name: ft < 42 && !only }; posts.push(p); p.b = [px - 7 * p.s, py - 19 * p.s, px + 7 * p.s, py + 1]; if (p.name && free(...p.b)) { taken.push(p.b); p.held = true; } // close in, a sign gets its spot before the towns' names do
        }
      }
      if (S.pick?.xy) { T.beginPath(); for (const xy of S.pick.xy) for (let i = 0; i < xy.length; i += 2) { const [px, py] = toScreen(xy[i], xy[i + 1]); i ? T.lineTo(px, py) : T.moveTo(px, py); } T.lineCap = 'round'; T.globalAlpha = .55; T.strokeStyle = C.mark; T.lineWidth = Math.max(9, mix(1.9, 9, at() ** 1.25) + 8); T.stroke(); T.globalAlpha = 1; }
      // towns first, biggest first; then route markers and county names where there is room
      if (S.on.towns && (!old || ft > 900)) {
        const y = t - 1, dec = Math.min(2020, Math.floor(y / 10) * 10), seen = [];
        for (const k of D.towns) {
          if (!(k.from <= y)) continue;
          const [px, py] = toScreen(k.at[0], k.at[1]); if (px < x0 - 40 || px > x1 + 40 || py < -M - 40 || py > h + M + 40) continue;
          seen.push({ k, px, py, n: k.count(Math.min(y, 2020)), rank: k.count(dec) });
        }
        const ends = S.drive?.ends || []; for (const s of seen) s.end = ends.some(p => p[0] === s.k.at[0] && p[1] === s.k.at[1]); seen.sort((a, b) => b.end - a.end || b.rank - a.rank); const most = Math.max(0, ...seen.map(s => s.rank)), top = seen.length ? Math.max(...D.towns.map(k => k.from <= y ? k.count(dec) : 0)) : 0, floor = top / (old ? 14 : ft > 5000 ? 45 : ft > 2000 ? 160 : ft > 1100 ? 700 : 1e9);
        while (seen.length > (old ? 6 : 12) && seen.at(-1).rank < floor) seen.pop(); // far out, only towns that matter next to the biggest one of the day
        T.strokeStyle = C.dark ? '#0d1113' : '#14171a';
        for (const s of seen) { s.r = old ? 2.6 : size(s.n, ft); T.beginPath(); T.arc(s.px, s.py, s.r, 0, 7); T.globalAlpha = .82; T.fillStyle = C.town; T.fill(); T.globalAlpha = 1; T.lineWidth = s.r > 2 ? 1 : .6; T.stroke(); }
        for (const s of seen.slice(0, 260)) {
          if (ft > 900 && s.rank * 60 < most && !s.end) break; if (s.end) s.r = Math.max(s.r, 13);
          const f = s.rank > 150000 ? '750 15px' : s.rank > 40000 ? '700 14px' : '600 13px'; T.font = f + ' Overpass, Arial, sans-serif'; s.k.wide ||= {}; const tw = s.k.wide[f] ||= T.measureText(s.k.n).width, pad = ft > 900 ? 5 : 2;
          for (const side of ft < 42 ? [1, -1, 13, -13, 30, -30, 46, -46, 62, -62] : [1, -1]) { const a = side === 1 ? s.px + s.r + 4 : side === -1 ? s.px - s.r - 4 - tw : s.px - tw / 2, v = Math.abs(side) > 1 ? s.py + side : s.py, b = [a, v - 8, a + tw, v + 8]; if (b[2] < x0 || b[0] > x1 || (S.compare && (b[0] < x0 + 3 || b[2] > x1 - 3)) || !free(...b, pad)) continue; T.textAlign = 'left'; text(s.k.n, a, v + 1, T.font, C.ink); taken.push(b, [s.px - s.r, s.py - s.r, s.px + s.r, s.py + s.r]); break; }
        }
      }
      if (S.on.ferries && D.ferries && !old) for (const f of D.ferries.list) f.px = null;
      if (S.on.ferries && D.ferries && !old) for (const live of [false, true]) for (const f of D.ferries.list) { // a boat where one runs, and a ring where one is gone
        if (f.live(t) !== live || !f.seen(t, ft) || f.id === S.ride?.on) continue; const [px, py] = toScreen(...f.at); if (px < x0 - 12 || px > x1 + 12 || py < -M - 12 || py > h + M + 12) continue;
        const r = live ? ft > (f.short ? 1200 : 2600) ? 2.8 : ft > 900 ? 7 : 10 : ft > 700 ? 2.6 : 4; T.beginPath(); T.arc(px, py, r, 0, 7); T.fillStyle = live ? C.ferry : C.land; T.fill(); T.lineWidth = live ? 1.2 : 1.8; T.strokeStyle = live ? C.land : C.ferry; T.stroke(); if (r > 5) boat(px, py, r);
        taken.push([px - r, py - r, px + r, py + r]); f.px = [px, py, r];
      }
      // seas and neighbor states, where the towns leave room
      for (const [s, x, y, sea, a, b] of WORDS) if (!old && ft < a && ft > b) { const [px, py] = toScreen(x, y); if (px < x0 - 80 || px > x1 + 80 || py < -M - 20 || py > h + M + 20 || (S.compare && (px < x0 + 60 || px > x1 - 60))) continue; T.textAlign = 'center'; T.font = `${sea ? 500 : 600} ${sea ? 14 : 15}px Overpass, Arial, sans-serif`; const q = T.measureText(s).width / 2, r = [px - q, py - 9, px + q, py + 9]; if (!free(...r)) continue; taken.push(r); T.fillStyle = sea ? C.seaink : C.soft; T.globalAlpha = sea ? .95 : .7; T.fillText(s, px, py); T.globalAlpha = 1; }
      if (!old && ft < 4200) for (const k of paths(t)) { // each trail's name once, at the middle of the part in view
        T.font = 'italic 600 13px Overpass, Arial, sans-serif'; T.textAlign = 'center'; const q = T.measureText(k.n).width / 2, seen = k.xy.map(a => { const o = []; for (let i = 0; i < a.length; i += 2) { const [px, py] = toScreen(a[i], a[i + 1]); if (px > x0 + 8 && px < x1 - 8 && py > 8 && py < h - 8) o.push([px, py]); } return o; }).sort((a, b) => b.length - a.length)[0];
        if (!seen?.length) continue; const i = seen.length >> 1, a = seen[Math.max(0, i - 1)], b = seen[i], spots = [[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ...seen];
        for (const [px, py] of spots) { const r = [px - q, py - 20, px + q, py - 4]; if (r[0] < x0 + 4 || r[2] > x1 - 4 || !free(...r, 2)) continue; text(k.n, px, py - 11, T.font, C.trail); taken.push(r); break; }
      }
      if (S.on.ferries && D.ferries && !old) for (const f of D.ferries.list) { // and its name
        const live = f.live(t); if (!f.seen(t, ft) || ft > (live ? 1500 : 480) || !f.px) continue; const [px, py, r] = f.px; if (px < x0 || px > x1 || py < -M || py > h + M) continue;
        T.font = 'italic 600 13px Overpass, Arial, sans-serif'; const tw = T.measureText(f.n).width; for (const side of [1, -1]) { const a = side > 0 ? px + r + 4 : px - r - 4 - tw, b = [a, py - 8, a + tw, py + 8]; if (b[0] < x0 + 2 || b[2] > x1 - 2 || !free(...b, 2)) continue; T.textAlign = 'left'; text(f.n, a, py + 1, T.font, C.ferry); taken.push(b); break; }
      }
      if (D.rivers && !old && ft < 620) { // and each river's, once, where there is room
        const seen = new Map(); for (const k of D.rivers.list) { const a = k.xy; for (let i = 0; i < a.length; i += 4) { const [px, py] = toScreen(a[i], a[i + 1]); if (px > x0 + 60 && px < x1 - 60 && py > 70 && py < h - 20) (seen.get(k[0]) || seen.set(k[0], []).get(k[0])).push([px, py]); } }
        T.font = 'italic 500 13px Overpass, Arial, sans-serif'; T.textAlign = 'center'; for (const [n, list] of seen) { const s = D.rivers.names[n], q = T.measureText(s).width / 2; for (let j = 0; j < 7; j++) { const [px, py] = list[(list.length * (j * 2 + 1) / 14) | 0], b = [px - q, py + 7, px + q, py + 23]; if (b[0] < x0 + 4 || b[2] > x1 - 4 || !free(...b, 4)) continue; text(s, px, py + 15, T.font, C.seaink); taken.push(b); break; } }
      }
      const kinds = ft > 2600 ? 0 : ft > 700 ? 1 : 2, near = new Map(), own = S.focus?.marks || [];
      for (const m of old ? S.before.marks : S.focus?.alone ? own : [...own, ...D.marks]) {
        if (!old && !m.own && (m.c > kinds || !S.on[['i', 'us', 'nc'][m.c]] || (m.h > 1 && !S.on.undated) || m.len < (ft > 700 ? 16 : 26) * ft) || (!old && (m.y >= t || t >= m.until + 1))) continue; const n = old || m.own ? m.n : label(m, t - 1); if (!n) continue;
        const [px, py] = toScreen(m.x, m.y0); if (px < x0 + 8 || px > x1 - 8 || py < 8 - M || py > h + M - 8) continue;
        const list = near.get(n) || []; if (list.some(q => Math.hypot(q[0] - px, q[1] - py) < 210)) continue;
        const c = chip(n), b = [px - c.w / 2, py - c.h / 2, px + c.w / 2, py + c.h / 2]; if (!free(...b, 3)) continue;
        T.drawImage(c.c, b[0], b[1], c.w, c.h); taken.push(b); list.push([px, py]); near.set(n, list);
      }
      for (const { g, px, py, s, b, held, must, name } of posts) {
        if (held || (s && (free(...b) || must))) { stamp(px, py, s); if (!held) taken.push(b); g.px = s; if (name) { T.font = '600 13px Overpass, Arial, sans-serif'; const tw = g.wide ||= T.measureText(g.n).width, c = [px + 10, py - 20, px + 10 + tw, py - 4]; if (c[2] < x1 - 2 && free(...c, 2)) { T.textAlign = 'left'; text(g.n, px + 10, py - 11, T.font, C.ink); taken.push(c); } } }
        else if (ft < 30 || free(px - 3.5, py - 3.5, px + 3.5, py + 3.5)) { taken.push([px - 3, py - 3, px + 3, py + 3]); T.fillStyle = C.plate; T.strokeStyle = '#14171a'; T.lineWidth = 1.3; T.beginPath(); T.rect(px - 2.6, py - 2.6, 5.2, 5.2); T.fill(); T.stroke(); g.px = .4; }
      }
      if (S.on.counties && ft < 1500 && !old) { T.textAlign = 'center'; for (const u of alive(t)) { const [px, py] = toScreen(...u.at); if (px < x0 || px > x1 || py < -M || py > h + M) continue; T.font = '600 13px Overpass, Arial, sans-serif'; const q = T.measureText(u.n).width / 2, b = [px - q, py - 8, px + q, py + 8]; if (!free(...b, 2)) continue; T.globalAlpha = .85; text(u.n, px, py, T.font, C.soft); T.globalAlpha = 1; taken.push(b); } }
      S.ride?.paint(T, { toScreen, C, ft, x0, x1, h });
      if (S.me) { const [px, py] = toScreen(...S.me); T.beginPath(); T.arc(px, py, 7, 0, 7); T.fillStyle = C.blue; T.fill(); T.lineWidth = 2.5; T.strokeStyle = '#fff'; T.stroke(); }
      if (S.pick?.sign !== undefined) { const [px, py] = toScreen(...S.pick.at); post(px, py, 1.9, C.mark); }
      else if (S.pick?.at) { const [px, py] = toScreen(...S.pick.at); T.beginPath(); if (S.pick.pin) { T.moveTo(px, py); T.bezierCurveTo(px - 3, py - 9, px - 11, py - 13, px - 11, py - 22); T.arc(px, py - 22, 11, Math.PI, 0); T.bezierCurveTo(px + 11, py - 13, px + 3, py - 9, px, py); T.closePath(); } else T.arc(px, py, 7, 0, 7); T.fillStyle = C.mark; T.fill(); T.lineWidth = 2.2; T.strokeStyle = '#14171a'; T.stroke(); if (S.pick.pin) { T.beginPath(); T.arc(px, py - 22, 3.8, 0, 7); T.fillStyle = '#14171a'; T.fill(); } }
      T.restore();
    }
    if (S.compare) { T.fillStyle = C.ink; T.fillRect(S.split * w - 1.5, 0, 3, h); }
  }

  // --- keeping it smooth ---
  // The canvases reach past the edges of the stage. While the map moves they are only slid and scaled, which costs next to nothing, and they are painted again one
  // at a time: when an edge comes close, when the zoom has changed a good deal, and once the map has come to rest.
  const layers = [{ bit: ROADS, c: roads, paint: drawRoads }, { bit: LAND, c: land, paint: drawLand, key: '' }, { bit: NAMES, c: words, paint: drawNames, at: 0 }];
  const spare = l => { const s = cam.k / l.cam.k; return Math.min((w / 2 + M) * s - Math.abs(l.cam.x - cam.x) * cam.k - w / 2, (h / 2 + M) * s - Math.abs(l.cam.y - cam.y) * cam.k - h / 2) / (M || 1); }; // what is left of the margin, 1 to 0
  const drift = l => Math.abs(Math.log2(cam.k / l.cam.k)), same = l => l.cam.k === cam.k && l.cam.x === cam.x && l.cam.y === cam.y;
  let rest = 0;
  function layout() {
    M = S.compare ? 0 : margin(w, h);
    for (const l of layers) { l.cam = null; Object.assign(l.c.style, { left: `${-M}px`, top: `${-M}px`, width: `${w + 2 * M}px`, height: `${h + 2 * M}px` }); }
  }
  function paint(l, moving) {
    const { x, y } = cam; if (moving) { const lead = v => clamp(v * 220, -.7 * M, .7 * M) / cam.k; cam.x += lead(pace[0]); cam.y -= lead(pace[1]); } // a little ahead of where the map is going
    l.paint(); l.cam = { ...cam }; l.at = performance.now(); cam.x = x; cam.y = y;
  }
  function draw() {
    if (!w || !dirty) return; if ((M === 0) !== S.compare) layout();
    const now = performance.now(), bits = dirty, moving = now - went < 90, timed = S.playing || S.gliding; dirty = 0;
    let due = layers.filter(l => !l.cam || bits & l.bit || (!M && !same(l)));
    if (due.includes(layers[1])) { const k = landKey(), l = layers[1]; if (l.cam && k === l.key && (M || same(l))) due = due.filter(d => d !== l); l.key = k; }
    if (timed && M && layers[2].cam && now - layers[2].at < 80 && due.includes(layers[2])) { due = due.filter(l => l !== layers[2]); dirty |= NAMES; } // names keep up at a dozen times a second while the years run
    let left = layers.filter(l => !due.includes(l) && !same(l)); const must = left.filter(l => spare(l) < 0 || drift(l) > .8); due.push(...must);
    left = left.filter(l => !must.includes(l)).sort((a, b) => spare(a) - spare(b));
    if (left.length && !due.length && (!moving || spare(left[0]) * M < 14 + Math.hypot(...pace) * 60 || drift(left[0]) > .45)) due.push(left.shift()); // in time for the other two to follow
    for (const l of due) paint(l, moving && M > 0 && !timed);
    for (const l of layers) { const s = cam.k / l.cam.k, dx = (l.cam.x - cam.x) * cam.k, dy = (cam.y - l.cam.y) * cam.k; l.c.style.transform = same(l) ? '' : `translate(${dx.toFixed(2)}px, ${dy.toFixed(2)}px) scale(${s.toFixed(5)})`; }
    clearTimeout(rest); if (layers.some(l => !same(l))) moving ? rest = setTimeout(ask, 100, 1) : ask(1);
    on.drawn?.();
  }

  function resize() { const r = stage.getBoundingClientRect(); if (!r.width || !r.height) return; const first = !w, k = w ? cam.k * Math.min(r.width / STATE.w, r.height / STATE.h) / Math.min(w / STATE.w, h / STATE.h) : 0; w = r.width; h = r.height; dpr = sharpest(); layout(); if (first || !moved) home(0); else { cam.k = k; hold(); } ask(); }
  fill({ base: D.base, rail: D.rail, arcs: D.counties.arcs }, D.q);
  new ResizeObserver(resize).observe(stage); resize();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', colors); new MutationObserver(colors).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  return {
    cam, ask, LAND, ROADS, NAMES, fly, fit, home, dot: (k, t) => size(k.count(Math.min(t - 1, 2020)), feet()), zoomBy, colors, feet, toScreen, toWorld, alive, people, census, painter: P,
    get size() { return [w, h]; }, get moved() { return moved; }, set moved(v) { moved = v; },
    land: fill, draw, go(x, y) { cam.x = x; cam.y = y; moved = true; look(); }, relief(b, m) { hills?.b.close?.(); hills = { b, m }; layers[1].key = ''; ask(LAND); },
  };
}
