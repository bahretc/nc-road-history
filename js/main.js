// NC road history. Loads the data, runs the clock, and fills in the panels. No libraries, no server, nothing recorded.
import { toPlane, toLonLat } from './geo.js';
import { Net } from './net.js';
import { tasks } from './build.js';
import { createMap, DENSITY } from './map.js';
import { $, $$, el, num, DESK, CALM, FIRST, LAST, END, TAKEOVER, COUNTIES, S, D, app, year, hear, busy, say, json, pull, work, here, made, homes, showBridges, bridges, back, names, rings, trails, ferries, rivers, signs, signwords, fine, loaded, unitAt, boxOf } from './core.js';
import { stories, route, secondary } from './stories.js';
import { clues } from './clues.js';
import { pick, follow, covered, wide, mark as part } from './card.js';
import { tale, leave, shut, jump, open as told_, justClosed, toggle } from './tale.js';
import { wire, go, reveal } from './search.js';
import * as old from './before.js';
import * as plan from './plan.js';
import * as gone from './gone.js';

const COUNTY_MILES = 46826; // secondary miles in NCDOT's 1933 row, used for 1931 and 1932
let map, frame = 0, last = 0, pace = 0;

// --- loading ----------------------------------------------------------------------------------------------------------
function readMain(d) { // with the routes that share a road listed under each of them
  const shared = d.w.map(k => d.with[k] ? d.with[k].split(';') : []), routes = new Map();
  d.r.forEach((r, i) => { for (const n of [d.route[r], ...shared[i]]) (routes.get(n) || routes.set(n, []).get(n)).push(i); });
  return { ...d, net: new Net(d.net), shared, routes };
}

function readTowns(list) {
  for (const t of list) { // fill the gaps between censuses that listed the town
    const p = t.p; for (let i = 1; i < p.length; i++) if (!p[i]) { let j = i; while (j < p.length && !p[j]) j++; for (let k = i; k < j; k++) p[k] = Math.round(p[i - 1] + (j < p.length ? (p[j] - p[i - 1]) * (k - i + 1) / (j - i + 1) : 0)); }
    t.from = t.y || t.q;
    t.count = y => { const i = (y - t.q) / 10; if (i < 0) return 0; const a = Math.floor(i); return a >= p.length - 1 ? p.at(-1) : p[a] + (p[a + 1] - p[a]) * (i - a); };
  }
  return list;
}

// The first picture comes from one small file. Everything else follows in the order it is likely to be wanted, none of it holding up the map.
async function start() {
  const d = await json('start.json'), add = Array.from({ length: 2028 }, () => [0, 0, 0]); for (const [y, ...m] of d.add) add[y] = m.map(v => v / 100);
  Object.assign(D, { q: d.q, base: d.base, rail: d.rail, counties: { arcs: d.arcs, units: d.units, state: d.state }, towns: readTowns(d.towns), miles: new Map(d.miles.map(r => [r[0], r])), dates: d.dates, add, sr: d.sr, guess: new Map(d.guess.map(([y, ...m]) => [y, m.map(v => v / 100)])) });
  D.marks = d.marks.m.map(([n, c, y, h, x, y0, len]) => ({ n: d.marks.n[n].replace(/ ([EW])$/, '$1'), c, y, h, x, y0, len }));
  app.map = map = createMap($('#stage'), S, D, { wake, tap, touch, hover, moved, covered, drawn: () => { follow(); S.drive?.place(); }, colors: (...c) => { paper = c; tinted(); } });
  map.painter.addNet('first', new Net(tasks.first(d.roads))); map.colors();
  layers(); keyDates(); track(); wire();
  D.old = d.old; const hash = location.hash, sent = open(hash), show = !sent && !CALM.matches && !seen();
  if (show) { S.time = 1920.4; S.speed = 3.2; play(true); } else set(sent || S.end - 1);
  moved(); document.fonts?.load('700 14px Overpass').then(() => { map.colors(); });
  app.main = made('roads1.json', 'main').then(d => { D.main = readMain(d); D.marks = d.marks; map.painter.addNet('main', D.main.net); map.painter.dropNet('first'); map.ask(); about(); return D.main; });
  const far = made('far.json', 'far').then(net => { map.painter.addNet('far', new Net(net)); map.ask(); });
  relief('relief-small.webp', d.relief); if (sent) app.main.then(() => arrive(hash)); // a link can name a road
  app.main.then(() => gone.olds()).then(o => { map.painter.addNet('old', o.net); told = null; tell(); map.ask(); }, () => {});
  await Promise.all([app.main, far]); ran = true; closer(); keep(); idle(() => { boats().catch(() => {}); silver().catch(() => {}); rings().catch(() => {}); stories().catch(() => {}); clues().catch(() => {}); if (roomy()) { back().catch(() => {}); fine().catch(() => {}); } });
}
const boats = () => Promise.all([import('./ferry.js'), ferries()]).then(([m]) => { app.ferry = m; return m; }); // the ferries, once the roads are there
const silver = () => Promise.all([import('./sign.js'), signs()]).then(([m]) => { app.signs = m; map.ask(); return m; }); // and the state's historical markers
let ran = false, paper = null, hills = null, sharp = false;
const idle = f => (window.requestIdleCallback || (g => setTimeout(g, 600)))(f, { timeout: 3000 });
const roomy = () => { const c = navigator.connection; return navigator.onLine !== false && (!c || !(c.saveData || c.type === 'cellular' || /2g|3g/.test(c.effectiveType || ''))); }; // a connection that won't mind the whole network, 1.2 MB, before anyone asks for it
async function relief(name, m) { try { hills = { b: await pull(name), m }; await tinted(); } catch {} } // the map is fine without it
async function tinted() { if (!hills || !paper) return; const h = hills, p = paper, b = await work('relief', h.b, ...p).catch(() => here('relief', [h.b, ...p])); if (h === hills && p === paper) map.relief(b, h.m); }
function closer() { // what looking closely takes
  const ft = map.feet(); if (!ran || (S.before && !S.compare)) return; if (ft * 2.5 / Math.min(2.5, devicePixelRatio || 1) < 4500 && !sharp && hills) { sharp = true; relief('relief.webp', hills.m); }
  if (ft < 700 && !D.lost && (S.on.gone || year() < 1990)) gone.lost().then(o => { if (!map.painter.nets.has('lost')) map.painter.addNet('lost', o.net); map.ask(); }, () => {});
  if (ft < 1900) rivers().catch(() => {});
  if (ft < 1100) { fine().catch(() => {}); if (!D.back && S.on.sr) { if (ft < 420) busy('Loading the secondary roads'); back().then(() => busy(''), () => say('The secondary roads did not all load. Zoom again to retry.')); } }
}
const seen = () => { try { if (sessionStorage.getItem('ran')) return true; sessionStorage.setItem('ran', 1); } catch {} return false; };

// --- the clock ----------------------------------------------------------------------------------------------------------
// the slider gives most of its length to the years with roads
const SCALE = [[1660, 0], [1830, .1], [1920, .22], [2027, .9], [LAST, 1]];
const place = t => { for (let i = 1; i < SCALE.length; i++) if (t <= SCALE[i][0] || i === SCALE.length - 1) { const [a, p] = SCALE[i - 1], [b, q] = SCALE[i]; return p + (q - p) * (t - a) / (b - a); } };
const unplace = u => { for (let i = 1; i < SCALE.length; i++) if (u <= SCALE[i][1] || i === SCALE.length - 1) { const [a, p] = SCALE[i - 1], [b, q] = SCALE[i]; return a + (b - a) * (u - p) / (q - p); } };

function wake() { if (!frame) frame = requestAnimationFrame(tick); }
function tick(now) {
  frame = 0;
  if (S.playing) {
    const gap = Math.min(1.5, Math.max(0, now - last) / 1000), dt = Math.min(gap, Math.max(.1, pace * 1.5)); pace += (gap - pace) * .2; last = now; // one long frame is a hiccup, many are a slow device
    if (pace > .5 && S.speed > 3 && S.speed < 4) { S.time = S.end; return play(false); } // too slow for the opening run, so go to the finished map
    let t = unplace(Math.min(1, place(S.time) + dt / 52 * S.speed));
    if (!map.painter.nets.has('far') && t > TAKEOVER - .02) t = Math.min(t, Math.max(S.time, TAKEOVER - .02)); // wait for the county roads
    if (!opening() && t > S.end - 25 && !D.plans) { ahead(); if (t > S.end) t = Math.max(S.time, S.end); } // and for the projects
    const end = opening() ? S.end : LAST; if (t >= end - .001) { S.time = end; play(false); } else S.time = t;
    tell(); map?.ask(); wake();
  }
  map?.draw();
}
function play(go) {
  if (go && (S.time >= LAST || S.time === S.end)) S.time = 1920.4; // from today it starts over, and runs on to the planned years
  S.playing = go; last = performance.now(); pace = 0;
  const b = $('#play'); b.setAttribute('aria-label', go ? 'Pause' : 'Play'); b.querySelector('path').setAttribute('d', go ? 'M6 4.5h4.5v15H6zM13.5 4.5H18v15h-4.5z' : 'M7 4.5v15l13-7.5z');
  if (!go) { S.time = year() + 1; if (S.speed > 3 && S.speed < 4) S.speed = 1; tell(); hear(`${year()}. ${$('#caption').textContent}`); link(); }
  map?.ask(); wake();
}
function set(y, quiet) { S.playing && play(false); S.time = Math.max(FIRST, Math.min(LAST - 1, Math.round(y))) + 1; if (S.time > S.end) ahead(); tell(); map?.ask(); if (!quiet) link(); }

// NCDOT's project list, for the years after today
let asked = null;
function ahead() { if (D.plans || asked) return; busy('Loading NCDOT’s project list'); asked = plan.plans().then(() => { asked = told = null; busy(''); tell(); map.ask(); }, () => { asked = null; say('NCDOT’s project list did not load. Move the slider again to retry.'); if (S.playing) { S.time = S.end; play(false); } }); }

// --- what the panel says about the year -------------------------------------------------------------------------------------
let told = null;
function miles(y) { // NCDOT's year-end figure, or the last one before it
  let r; for (let k = Math.min(y, 2024); k >= 1921 && !(r = D.miles.get(k)); k--); if (!r) return null;
  const guess = r[0] === 1931 || r[0] === 1932; return { y: r[0], total: r[3] + (guess ? COUNTY_MILES : 0), paved: r[2], about: guess || r[0] < 1923 };
}
const drawn = (y, c) => { let s = 0; for (let k = 0; k <= y; k++) s += D.add[k][c]; return s; };
function tell() {
  const y = year(); S.drive?.year(); if ((y < 1921 || S.on.trails) && !D.trails) trails().catch(() => {});
  $('#grip').style.left = place(S.time) * 100 + '%'; app.aside?.();
  const now = [y, S.compare, S.playing].join(); $('main').classList.toggle('ahead', y >= S.end); if (told === now) return; told = now;
  $('#sign').textContent = $('#s-year').textContent = y;
  const m = miles(y), c = Math.min(2020, Math.floor(y / 10) * 10), pop = D.counties.state[c], cells = [];
  if (y >= S.end) cells.push(...plan.figures(y)); else if (m) { cells.push(['State roads', `${m.about ? 'about ' : ''}${num(m.about ? Math.round(m.total / 100) * 100 : m.total)} mi`], ['Paved', m.paved === null ? 'no data' : `${Math.round(m.paved / m.total * 100)}%`], ['Interstates', `${num(drawn(y, 0))} mi`]); }
  else { cells.push(['Counties', num(map.alive(y + 1).length)], ['Towns', num(D.towns.filter(t => t.y && t.y <= y).length)], ['Railroads', `${num(D.rail.reduce((s, r) => s + (r.y <= y ? r.m : 0), 0))} mi`]); }
  if (y < S.end) cells.push([pop ? `People, ${c}` : 'People', pop ? (pop > 999999 ? `${(pop / 1e6).toFixed(2)} million` : num(pop)) : 'no census']);
  $('#stats').replaceChildren(...cells.map(([a, b]) => el('div', {}, el('dt', { textContent: a }), el('dd', { textContent: b }))));
  $('#caption').textContent = words(y).replace(/\b(I|US|NC|SR)([- ])(?=\d)/g, (_, a, b) => b === '-' ? `${a}-\u2060` : `${a}\u00a0`); // keeps “I-85” and “NC 12” on one line
  const bar = $('#bar'); bar.setAttribute('aria-valuenow', y); bar.setAttribute('aria-valuetext', `${y}. ${cells.map(k => k.join(' ')).join(', ')}`);
  $$('#dates button').forEach(b => { +b.dataset.y === y ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'); });
  if (S.compare && !S.before) { $('#split .l').textContent = y; $('#split .r').textContent = S.end - 1; }
}
function words(y) {
  if (y >= S.end) return plan.words(y, S.playing);
  const d = D.dates.filter(d => d.y <= y).at(-1); if (S.playing) return `${d.y}: ${d.t}`; // while it runs, one line at a time to read
  if (y - d.y <= (y < 1840 ? 25 : y < 1920 ? 12 : 0)) return d.y === y ? d.t : `${d.y}: ${d.t}`;
  if (y < 1921) { const n = map.alive(y + 1).length, r = D.rail.reduce((s, k) => s + (k.y <= y ? k.m : 0), 0); return `${r ? `${n} counties and about ${num(r)} miles of railroad` : `${n} ${n === 1 ? 'county' : 'counties'}`}. ${y < 1833 ? 'Dotted lines are Indian trails and dashed ones wagon roads, about where they ran. Tap one.' : y < 1870 ? 'Dotted lines are Indian trails, dashed ones wagon roads and blue marks ferries, about where they were. Tap one.' : 'The state had no road system of its own until 1921. Blue marks are ferries.'}`; }
  if (y === S.end - 1) return `Every road on the state system, drawn in the year it was built or joined. Tap a road for its story, press play, or slide on to 2035 for what is planned.`;
  const g = D.guess.get(y) || [0, 0, 0, 0], a = [...D.add[y], D.sr.added[y] || 0], list = ['Interstate', 'US route', 'NC route', 'secondary road'].map((t, c) => [a[c] - g[c], t]).filter(k => k[0] >= .5), more = g.reduce((s, v) => s + v, 0);
  const miles = n => `${num(n)} ${Math.round(n) === 1 ? 'mile' : 'miles'}`;
  return (list.length ? `On file for ${y}: ${list.map(([n, t], i) => `${i ? num(n) : miles(n)} of ${t}`).join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : `Nothing on file for ${y}.`) + (more >= .5 ? ` ${list.length ? `${num(more)} more ${Math.round(more) === 1 ? 'goes' : 'go'}` : `${miles(more)} ${Math.round(more) === 1 ? 'goes' : 'go'}`} by other clues.` : '');
}
// --- the slider and the chart over it ----------------------------------------------------------------------------------------
function track() {
  const bar = $('#bar'), svg = bar.querySelector('svg'), ns = t => document.createElementNS('http://www.w3.org/2000/svg', t);
  let tips = null; app.aside = () => { if (!tips) return; const x = place(S.time) * tips.w; tips.a.setAttribute('x', x > tips.x - 4 && x < tips.x + 42 ? x + 7 : tips.x + 5); tips.b.setAttribute('x', x > tips.z - 42 && x < tips.z + 4 ? x - 7 : tips.z - 2); }; // the two times on a drive's chart keep clear of the slider
  const draw = () => {
    tips = null; const w = bar.clientWidth, h = bar.clientHeight, top = 84000, X = t => place(t) * w, Y = v => h - v / top * (h - 2), rows = []; if (!w) return;
    for (let y = 1921; y <= 2024; y++) { const m = miles(y); if (m.y === y) rows.push([X(y + 1), m.total, m.paved]); }
    const area = (i, r = rows) => `M${r[0][0]} ${h}` + r.map(k => `L${k[0].toFixed(1)} ${Y(k[i]).toFixed(1)}`).join('') + `L${r.at(-1)[0]} ${h}Z`, path = (cls, d) => { const p = ns('path'); p.setAttribute('class', cls); p.setAttribute('d', d); return p; };
    const text = (s, x, y, cls, end) => { const t = ns('text'); t.textContent = s; t.setAttribute('x', x); t.setAttribute('y', y); if (cls) t.setAttribute('class', cls); if (end) t.setAttribute('text-anchor', end); return t; };
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    const x0 = X(S.end), hatch = [path('soon', `M${x0} 0H${w}V${h}H${x0}Z`), path('stripes', Array.from({ length: Math.ceil((w - x0 + h) / 9) }, (_, i) => { const a = x0 + i * 9 - h, b = Math.max(x0, a), c = Math.min(w, a + h); return c > b ? `M${b} ${h - (b - a)}L${c} ${h - (c - a)}` : ''; }).join(''))]; // what is planned has no miles to chart
    if (S.drive?.times.size) { // in a drive: how long it took, year by year
      const t = [...S.drive.times].sort((a, b) => a[0] - b[0]), most = Math.max(...t.map(k => k[1])), F = v => h - v / most * (h - 16), pts = t.map(([y, v]) => `${X(y + 1).toFixed(1)} ${F(v).toFixed(1)}`), a = X(t[0][0] + 1), b = X(t.at(-1)[0] + 1), hr = v => v < 1 ? `${Math.round(v * 60)} min` : `${Math.round(v)} hr`;
      svg.replaceChildren(path('hours', `M${a} ${h}L${pts.join('L')}L${b} ${h}Z`), path('hour', `M${pts.join('L')}`), text('Drive time', 0, 13), text('by year', 0, 29), ...(tips = [text(hr(t[0][1]), a + 5, 11), text(hr(t.at(-1)[1]), b - 2, Math.max(11, F(t.at(-1)[1]) - 7), '', 'end')])); tips = { a: tips[0], b: tips[1], x: a, z: b, w }; app.aside();
    } else svg.replaceChildren(...hatch, ...(w - x0 > 62 ? [text('planned', (x0 + w) / 2, 15, '', 'middle')] : []), path('dirt', area(1)), path('paved', area(2, rows.filter(r => r[2] !== null))), text('State road', 0, 15), text('miles', 0, 31), text('unpaved', X(1935), h * .36), text('paved', X(2000), h - 14, 'on', 'middle'));
    const put = []; for (const y of [2035, 2020, 2000, 1980, 1960, 1940, 1920, 1700, 1800, 1850, 1900, 1930, 1950, 1970, 1990, 2010]) { const x = X(y + (y >= 1920 ? 1 : 0)); if (put.every(q => Math.abs(q[1] - x) > (q[0] === 2035 ? 58 : 39))) put.push([y, x]); }
    $('#ticks').replaceChildren(...put.sort((a, b) => a[1] - b[1]).map(([y, x]) => { const s = el('span', { textContent: y }); s.style.left = x + 'px'; if (x > w - 14) s.className = 'end'; return s; }));
  };
  new ResizeObserver(draw).observe(bar); draw(); app.chart = draw;
  const go = e => { const r = bar.getBoundingClientRect(); set(unplace(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))) - .5, true); };
  bar.addEventListener('pointerdown', e => { if (e.button) return; bar.setPointerCapture(e.pointerId); bar.focus({ preventScroll: true }); go(e); });
  bar.addEventListener('pointermove', e => { if (bar.hasPointerCapture(e.pointerId)) go(e); });
  bar.addEventListener('lostpointercapture', () => { link(); hear(`${year()}. ${$('#caption').textContent}`); });
  bar.addEventListener('keydown', e => { const y = year(), to = { ArrowRight: y + 1, ArrowUp: y + 1, ArrowLeft: y - 1, ArrowDown: y - 1, PageUp: y + 10, PageDown: y - 10, Home: FIRST, End: LAST - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); set(to); });
}

// small marks over the slider at the years in a road's story
function ticks(years) { $('#events').replaceChildren(...[...new Set(years)].map(y => { const i = el('i'); i.style.left = place(y + 1) * 100 + '%'; return i; })); }

// --- layers ---------------------------------------------------------------------------------------------------------------------
function layers() {
  const road = (c, w) => `<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M1 16C10 15 12 7 20 8s10 1 17-3" fill="none" stroke="var(--${c})" stroke-width="${w}"/></svg>`;
  const list = [
    ['Roads'],
    ['i', 'Interstates', '', road('i', 4.5)], ['us', 'US routes', '', road('us', 3)], ['nc', 'NC routes', '', road('nc', 2.2)],
    ['sr', 'Secondary roads', 'Tan where unpaved today', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M1 8h36M9 1v20" stroke="var(--sr)" stroke-width="1.6"/><path d="M1 16C14 17 22 12 37 15" fill="none" stroke="var(--dirt)" stroke-width="1.8"/></svg>'],
    ['undated', 'Roads with no date on file', 'Drawn from a stand-in year', '<svg viewBox="0 0 38 22" aria-hidden="true"><text x="19" y="17" text-anchor="middle" font-size="17" font-weight="750" fill="var(--soft)" stroke="none">?</text></svg>'],
    ['gone', 'Roads that are gone', 'Under a lake, closed, washed out, or left when the road was moved', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M1 16C10 15 12 7 20 8s10 1 17-3" fill="none" stroke="var(--gone)" stroke-width="3" stroke-dasharray="6 4"/></svg>'],
    ['former', 'Old highways', 'Used to be a US or NC route, and now a local road', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M1 16C10 15 12 7 20 8s10 1 17-3" fill="none" stroke="var(--soft)" stroke-width="2.4" stroke-dasharray="6 4"/></svg>'],
    ['bridges', 'Bridges and large culverts', 'By year built', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M8 8h6v6H8zM24 8h6v6h-6z" fill="var(--bridge)" stroke="none"/></svg>'],
    ['ferries', 'Ferries', 'Zoom in for the ones that are gone', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M1 11h36" stroke="var(--ferry)" stroke-width="2.4" stroke-dasharray="5 3.5"/><circle cx="19" cy="11" r="7.5" fill="var(--ferry)" stroke="none"/><path d="M13.6 11.8h10.8l-1.9 3.3h-7zM16.2 8.7h4.6v2.4h-4.6z" fill="var(--paper)" stroke="none"/></svg>'],
    ['signs', 'Historical markers', 'The state’s silver signs, from the year each was made. Zoom in', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M19 13v8" stroke="var(--ink)" stroke-width="2.4"/><path d="M10 14V5h6a3 3 0 016 0h6v9z" fill="var(--plate)" stroke="#14171a" stroke-width="1.5"/><path d="M13 8.4h12M13 11.2h12" stroke="#14171a" stroke-width="1"/></svg>'],
    ['trails', 'Old trails and wagon roads', 'On by themselves before 1921', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M2 16C10 15 12 7 20 8s10 1 16-3" fill="none" stroke="var(--trail)" stroke-width="3" stroke-linecap="round" stroke-dasharray=".1 5.6"/></svg>'],
    ['rail', 'Railroads', 'To 1911', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M1 11h36" stroke="var(--rail)" stroke-width="1.6"/><path d="M5 7v8M12 7v8M19 7v8M26 7v8M33 7v8" stroke="var(--rail)" stroke-width="1.4"/></svg>'],
    ['Planned, from 2027 on'],
    ['plans', 'Funded projects', 'In the year work is due to go to contract', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M1 16C10 15 12 7 20 8s10 1 17-3" fill="none" stroke="var(--work)" stroke-width="4"/></svg>'],
    ['loose', 'No construction money yet', '', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M1 16C10 15 12 7 20 8s10 1 17-3" fill="none" stroke="var(--work)" stroke-width="3.4" stroke-dasharray="6 4"/></svg>'],
    ['plan', 'Proposed roads', 'On NCDOT’s road file with no year, most of them not on its project list', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M1 16C10 15 12 7 20 8s10 1 17-3" fill="none" stroke="var(--plan)" stroke-width="2.6" stroke-dasharray="7 4"/></svg>'],
    ['People'],
    ['towns', 'Towns', 'From the year incorporated, sized by population', '<svg viewBox="0 0 38 22" aria-hidden="true"><g fill="var(--town)" stroke="#14171a"><circle cx="13" cy="11" r="8"/><circle cx="29" cy="12" r="4"/></g></svg>'],
    ['homes', 'Homes by decade built', 'One dot for 40 homes standing today', '<svg viewBox="0 0 38 22" aria-hidden="true"><g fill="var(--home)" stroke="none"><circle cx="6" cy="7" r="1.7"/><circle cx="14" cy="13" r="1.7"/><circle cx="19" cy="6" r="1.7"/><circle cx="24" cy="15" r="1.7"/><circle cx="31" cy="8" r="1.7"/><circle cx="9" cy="17" r="1.7"/></g></svg>'],
    ['people', 'People per square mile', 'By county, at the last census', `<svg viewBox="0 0 38 22" aria-hidden="true"><g stroke="none">${[1, 3, 5].map((k, i) => `<path d="M${1 + i * 12} 3h12v16h-12z" fill="var(--d${k})"/>`).join('')}</g></svg>`],
    ['Map'],
    ['counties', 'County lines', 'As they were that year', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M1 6h15l4 10h17M16 6l3-5" fill="none" stroke="var(--county)" stroke-width="1.6"/></svg>'],
    ['relief', 'Shaded relief', '', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M2 20L13 5l7 9 5-6 11 12z" fill="var(--county)" stroke="none"/></svg>'],
  ];
  const box = $('#layers'); box.append(el('div', { className: 'key', innerHTML: `${road('new', 3.6)}<span>Built or joined in the last 5 years</span>` }));
  for (const [id, name, note, art] of list) {
    if (!name) { box.append(el('h3', { textContent: id })); continue; }
    const input = el('input', { type: 'checkbox', id: `l-${id}`, checked: S.on[id] }), words = el('span', { textContent: name }); if (note) words.append(el('small', { textContent: note }));
    const label = el('label', { innerHTML: '' }, input); label.insertAdjacentHTML('beforeend', art); label.append(words); box.append(label);
    if (id === 'people') box.append(el('div', { id: 'ramp', className: 'ramp', hidden: true, innerHTML: DENSITY.map((n, i) => `<span><i style="background:var(--d${i})"></i>${i < DENSITY.length - 1 ? n : ''}</span>`).join('') }));
    if (id === 'ferries') { const b = el('button', { type: 'button', className: 'as-link', id: 't-ride', textContent: 'Ride one, with stories along the way' }); b.addEventListener('click', () => ride()); box.append(b); }
    if (id === 'signs') { const b = el('button', { type: 'button', className: 'as-link', id: 't-road', textContent: 'Read them out loud as I drive' }); b.addEventListener('click', () => road()); box.append(b); }
    input.addEventListener('change', async () => {
      S.on[id] = input.checked; if (id === 'people') $('#ramp').hidden = !input.checked;
      if (input.checked && (id === 'people' ? !D.counties.pop : id === 'trails' ? !D.trails : (id === 'homes' || id === 'bridges') && !map.painter.dots.has(id))) { busy(`Loading the ${id}`); try { await { homes, people: rings, bridges: showBridges, trails }[id](); } catch { S.on[id] = input.checked = false; busy(''); hear(`The ${id} did not load.`); return; } busy(''); }
      map.ask(); link();
    });
  }
}

function keyDates() {
  $('#dates ol').append(...D.dates.map(d => { const b = el('button', { type: 'button' }, el('b', { textContent: d.y }), el('span', { textContent: d.t })); b.dataset.y = d.y; b.addEventListener('click', () => { panel(null); pick(null); set(d.y); if (d.v) { const [a, b, c, e] = d.v, p = toPlane(a, b), q = toPlane(c, e); map.fit([p[0], p[1], q[0], q[1]], 900); } else map.home(700); }); return el('li', {}, b, el('a', { href: d.s[1], target: '_blank', rel: 'noopener', textContent: d.s[0] })); }));
}
function panel(which) { // the sheet with layers or key dates, on a phone
  const s = $('#side'), was = s.dataset.on === which, go = which && !was; if (!which && !s.dataset.on) return;
  $('main').classList.toggle('sheet', !!go); s.classList.toggle('only-dates', which === 'dates'); s.classList.toggle('only-layers', which === 'layers'); s.dataset.on = go ? which : '';
  $('#t-layers').setAttribute('aria-expanded', !!go && which === 'layers'); $('#t-dates').setAttribute('aria-expanded', !!go && which === 'dates'); if (go) s.scrollTop = 0;
}

// --- pointing at the map -------------------------------------------------------------------------------------------------------------
const nearLine = (list, x, y, reach) => { let best = reach, hit = null; for (const r of list) for (let j = 2; j < r.xy.length; j += 2) { const a = r.xy, dx = a[j] - a[j - 2], dy = a[j + 1] - a[j - 1], u = Math.max(0, Math.min(1, ((x - a[j - 2]) * dx + (y - a[j - 1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(a[j - 2] + u * dx - x, a[j - 1] + u * dy - y); if (d < best) { best = d; hit = r; } } return hit; };
const timeAt = x => S.compare && map.toScreen(x, 0)[0] > S.split * map.size[0] ? S.end : S.time;
// the roads under a spot, best first: how close they are in pixels, with a head start for the bigger ones
function under(x, y, px, T) {
  const ft = map.feet(), on = S.on, m = D.main?.net, b = D.back, out = new Map(); if (!m) return [];
  for (const h of m.within(x, y, px * ft, i => m.year[i] < T && on[['i', 'us', 'nc'][m.cls[i]]] && (on.undated || m.how[i] < 2))) { const n = D.main.route[D.main.r[h.i]]; if (!out.has(n)) out.set(n, { ...h, n, v: h.d / ft - [6, 4, 2][m.cls[h.i]] }); }
  const o = D.olds; if (o) for (const h of o.net.within(x, y, px * ft, i => o.live(i, T) ? on[['i', 'us', 'nc', 'sr'][o.net.cls[i]]] : T >= o.until[i] + 1 && on[o.gone.has(i) ? 'gone' : 'former'])) { const n = `old ${o.n[h.i]} ${o.to[h.i]}`; if (!out.has(n)) out.set(n, { ...h, old: true, v: h.d / ft - (o.live(h.i, T) ? 3 : 1.5) }); }
  const q = D.lost; if (q && ft < 700) for (const h of q.net.within(x, y, Math.min(px, ft > 200 ? 8 : px) * ft, i => q.live(i, T) ? on.sr : on.gone && q.net.year[i] < T).slice(0, 6)) out.set(`lost ${h.i}`, { ...h, lost: true, v: h.d / ft + .5 });
  if (b && on.sr && ft < 1500) for (const h of b.net.within(x, y, (ft > 500 ? Math.min(px, 9) : px) * ft, i => b.y[i] < T && (on.undated || b.net.how[i] < 2)).slice(0, 12)) out.set(h.i, { ...h, back: true, v: h.d / ft });
  return [...out.values()].sort((a, b) => a.v - b.v);
}
let taps = 0;
async function tap(x, y, px) {
  if (S.before) return S.before.tap(x, y, px); if (S.drive) { if (S.playing) play(false); unhover(); $('#q').blur(); return S.drive.tap(x, y, px); }
  if (opening()) set(S.end - 1); else if (S.playing) play(false);
  const ft = map.feet(), on = S.on, T = timeAt(x), telling = told_(), my = ++taps; spot = null; unhover(); panel(null); $('#q').blur(); $('#q').value = ''; $('#clear').hidden = true;
  const post = app.signs?.near(x, y, px, T); if (post && post.v <= 0) return pick({ sign: post.g.i, T }, [post.g.x, post.g.y]); // right on a sign
  if (T > S.end && !telling) { const j = plan.near(x, y, px, T); if (j.length) return pick({ plan: j[0].j, T, also: j.slice(1, 6).map(h => h.j) }, [j[0].x, j[0].y]); }
  let town = null, far = px * ft; if (on.towns && !telling) for (const t of D.towns) if (t.from <= T - 1) { const q = Math.hypot(t.at[0] - x, t.at[1] - y); if (q < far) { far = q; town = t; } }
  if (town && far < (map.dot(town, T) + (px > 20 ? 5 : 2)) * ft) return pick({ town, T }, town.at);
  if (on.bridges && ft < 900 && !telling) { const b = await bridges(); let best = -1, d = px * ft; for (let i = 0; i < b.year.length; i++) if (b.year[i] < T) { const q = Math.hypot(b.xy[i * 2] - x, b.xy[i * 2 + 1] - y); if (q < d) { d = q; best = i; } } if (best >= 0) return pick({ bridge: best, T }); }
  if (!D.main) { busy('Loading the roads'); await app.main; busy(''); if (my !== taps) return; }
  let roads = under(x, y, px, T); if (!roads.length && !D.back && on.sr && ft < 1500) { busy('Loading the secondary roads'); try { await back(); } catch { return say('The secondary roads did not load. Tap again to retry.'); } busy(''); if (my !== taps) return; roads = under(x, y, px, T); }
  const hit = roads[0], f = !telling && app.ferry?.near(x, y, px, T); if (post && (!hit || post.v < hit.v)) return pick({ sign: post.g.i, T }, [post.g.x, post.g.y]); if (f && (!hit || f.v < hit.v)) return pick({ ferry: f.f.i, T }, f.at);
  if (hit) {
    if (telling && !hit.back && !hit.old && !hit.lost && D.main.routes.get(telling.name)?.includes(hit.i)) return jump(hit.i);
    if (telling) leave(false);
    const d = loaded('names.json'); if (!d) names().catch(() => {});
    if (hit.lost) return pick({ lost: hit.i, T }, [hit.x, hit.y]);
    if (hit.old) return pick({ old: hit.i, T, also: roads.filter(h => h.n && !h.lost && h.v < hit.v + px).map(h => h.n) }, [hit.x, hit.y]);
    const also = roads.slice(1).filter(h => !h.old && !h.lost && h.v < hit.v + px).map(h => h.back ? d && { n: `SR ${d.num[h.i]}`, i: h.i } : h.n).filter(Boolean), me = hit.back ? d && `SR ${d.num[hit.i]}` : hit.n;
    return pick({ [hit.back ? 'back' : 'main']: hit.i, T, also: also.filter((n, i) => (n.n || n) !== me && also.findIndex(k => (k.n || k) === (n.n || n)) === i) }, [hit.x, hit.y]);
  }
  if (telling) return; if (town) return pick({ town, T }, town.at);
  if (D.trails && (on.trails || T <= 1921)) { const r = nearLine(D.trails.filter(t => t.y < T).flatMap(t => t.xy.map(xy => ({ t, xy }))), x, y, px * ft); if (r) return pick({ trail: r.t, T }, [x, y]); }
  if (on.rail) { const r = nearLine(D.rail.filter(r => r.y < T), x, y, px * ft); if (r) return pick({ rail: r, T }, [x, y]); }
  if (S.pick) return pick(null); // the first tap off a road closes what is open; the next one asks about the county
  try { await rings(); } catch { return; } if (my !== taps) return; const u = unitAt(x, y, T); pick(u ? { unit: u, T } : null, [x, y]);
}
// the road under a finger lights up at once, before it is clear whether this is a tap or the first half of a double tap
function touch(x, y, px) { if (x === undefined) return unhover(); const T = timeAt(x), h = !(app.signs?.near(x, y, px, T)?.v <= 0) && !told_() && !S.before && !S.drive && !S.playing && !(T > S.end && plan.near(x, y, px, T).length) && under(x, y, px, T)[0]; if (!h) return; S.over = { key: 'touch' }; part(netOf(h), [h.i], 'over', map.ROADS); }
const netOf = h => h.lost ? D.lost.net : h.old ? D.olds.net : h.back ? D.back.net : D.main.net;
// a mouse over a road lights it up and says its name
let spot = null, looking = 0;
function hover(x, y, p) {
  if (S.drive) { if (x !== undefined) { hovering = 1; coords(x, y); } return S.drive.hover(x, y); } if (x === undefined) { spot = null; return unhover(); } hovering = 1; coords(x, y); spot = [x, y, p]; looking ||= requestAnimationFrame(() => {
    looking = 0; if (!spot || S.playing || S.gliding || !D.main || S.before) return unhover(); const [x, y, p] = spot, T = timeAt(x), j = T > S.end && !told_() && plan.near(x, y, 8, T)[0], h = j || under(x, y, 8, T)[0], tip = $('#tip'), f = !j && !told_() && app.ferry?.near(x, y, 9, T);
    const g = !j && app.signs?.near(x, y, 9, T); if (g && (g.v <= 0 || !h || g.v < h.v)) { if (S.over?.key !== g.g.id) { map.painter.dropNet('over'); S.over = { key: g.g.id }; tip.textContent = app.signs.tip(g.g); tip.hidden = false; $('#names').classList.add('over'); map.ask(map.ROADS); } return nudge(tip, p); }
    if (f && (!h || f.v < h.v)) { if (S.over?.key !== f.f.id) { map.painter.dropNet('over'); S.over = { key: f.f.id }; tip.textContent = app.ferry.tip(f.f); tip.hidden = false; $('#names').classList.add('over'); map.ask(map.ROADS); } return nudge(tip, p); }
    if (!h) return unhover();
    const key = j ? j.j.id : `${h.back}${h.old}${h.lost}${h.i}`, net = netOf(h);
    if (j) { if (S.over?.key !== key) { map.painter.dropNet('over'); S.over = { key }; tip.textContent = `${plan.title(j.j)}, ${plan.when(j.j) === 'No money' ? 'no money yet' : j.j.s === 3 ? 'under construction' : j.j.y}`; tip.hidden = false; $('#names').classList.add('over'); map.ask(map.ROADS); } }
    else if (h.lost) { if (S.over?.key !== key) { S.over = { key }; part(net, [h.i], 'over', map.ROADS); tip.textContent = `${gone.lostWords(h.i).title}, on the map of ${D.lost.last[h.i]}`; tip.hidden = false; $('#names').classList.add('over'); } }
    else if (h.old) { if (S.over?.key !== key) { S.over = { key }; part(net, [h.i], 'over', map.ROADS); const live = D.olds.live(h.i, T), to = D.olds.to[h.i]; tip.textContent = `${gone.title(h.i, T)}${live ? '' : to ? `, until ${to}` : ''}`; tip.hidden = false; $('#names').classList.add('over'); } }
    else if (S.over?.key !== key) { const d = h.back && loaded('names.json'); if (h.back && !d) names().catch(() => {}); S.over = { key }; part(net, [h.i], 'over', map.ROADS); tip.textContent = `${h.back ? d ? `SR ${d.num[h.i]}${d.s[d.n[h.i]] ? ` ${d.s[d.n[h.i]]}` : ''}` : 'Secondary road' : h.n}, ${net.how[h.i] < 2 ? net.year[h.i] : 'no date'}`; tip.hidden = false; $('#names').classList.add('over'); }
    nudge(tip, p);
  });
}
function nudge(tip, p) { const w = tip.offsetWidth; tip.style.translate = `${Math.round(p.x + 16 + w > map.size[0] ? p.x - w - 12 : p.x + 16)}px ${Math.round(Math.max(4, p.y - 34))}px`; }
function unhover() { if (!S.over) return; S.over = null; $('#tip').hidden = true; $('#names').classList.remove('over'); map.ask(map.ROADS); }

// --- table ---------------------------------------------------------------------------------------------------------------------------
const TB = { c: 1, s: 'y', up: false, n: 150, rows: null };
function table(open, c, q) {
  if (!D.main) return app.main.then(() => table(open, c, q)); const t = $('#table'), go = open ?? t.hidden; t.hidden = !go; $('#t-table').setAttribute('aria-expanded', go); if (!go) return; panel(null);
  if (c) { TB.c = c; $$('#table .pick button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.c === c)); } if (q !== undefined) $('#tq').value = q; TB.n = 150; rows();
}
function rows() {
  const d = D.main; TB.rows ||= (() => { // one row for a route, a county and a year, whatever projects it came from
    const m = new Map(); d.c.forEach((c, i) => { const h = +d.h[i], y = h > 1 ? 0 : d.y[i], key = [d.r[i], d.k[i], y].join(), doc = d.doc[d.d[i]]; let g = m.get(key); if (!g) m.set(key, g = { c, r: d.route[d.r[i]], k: COUNTIES[d.k[i] - 1], y, m: 0, docs: new Set(), ids: [] }); g.m += d.m[i]; g.ids.push(i); if (doc) g.docs.add(doc); });
    return [...m.values()].map(g => ({ ...g, d: [...g.docs].join('; ') })); })();
  const q = $('#tq').value.trim().toLowerCase(), nat = (a, b) => a.localeCompare(b, 'en', { numeric: true });
  const exact = d.route.some(r => r.toLowerCase() === q), list = TB.rows.filter(r => r.c === TB.c && (!q || (exact ? r.r.toLowerCase() === q : `${r.r} ${r.k} ${r.y || 'no date'} ${r.d}`.toLowerCase().includes(q))));
  const s = TB.s; list.sort((a, b) => (s === 'y' ? (!a.y - !b.y) || (TB.up ? a.y - b.y : b.y - a.y) : (TB.up ? 1 : -1) * (s === 'm' ? a.m - b.m : nat(a[s] || '~', b[s] || '~'))) || nat(a.r, b.r) || nat(a.k, b.k));
  $('#table tbody').replaceChildren(...list.slice(0, TB.n).map(r => { const b = el('button', { type: 'button', textContent: r.r }), tr = el('tr', {}, el('td', {}, b), el('td', { textContent: r.k }), el('td', { className: 'n', textContent: r.y || 'no date' }), el('td', { className: 'n', textContent: (r.m / 100).toFixed(r.m < 100 ? 2 : 1) }), el('td', { className: 'doc', textContent: r.d })); tr.addEventListener('click', () => { if (!DESK.matches) table(false); set(r.y || S.end - 1); pick({ main: r.ids[0], T: S.end }); part(d.net, r.ids); requestAnimationFrame(() => map.fit(boxOf(d.net, r.ids), 900)); tr.setAttribute('aria-selected', 'true'); }); return tr; }));
  $('#more').hidden = list.length <= TB.n; const total = list.reduce((a, r) => a + r.m, 0) / 100, none = list.reduce((a, r) => a + (r.y ? 0 : r.m), 0) / 100;
  $('#sum').textContent = `${num(list.length)} sections, ${num(total)} miles${none >= 1 ? `, ${num(none)} of them with no date on file` : ''}.`;
  $$('#table th').forEach(h => { h.querySelector('button').dataset.s === s ? h.setAttribute('aria-sort', TB.up ? 'ascending' : 'descending') : h.removeAttribute('aria-sort'); });
}

// --- the drive: fetched when it is first wanted ---------------------------------------------------------------------------------------------
let trip = null;
async function drive({ code, ...more } = {}) { try { trip ||= await import('./drive.js'); } catch { return say('That part of the page did not load. Try it again.'); } await app.main; return trip.open({ ...more, ...(code ? { places: trip.fromCode(code) } : {}) }); }

// --- the ferry ride, the same way ---
let cruise = null;
async function ride(o) { let m; try { m = await import('./ride.js'); } catch { return say('The ride did not load. Try it again when there is a signal.'); } if (S.ride && cruise !== m) cruise.leave(false); cruise = m; return m.open(o); }
async function road(o) { let m; try { m = await import('./road.js'); } catch { return say('That part of the page did not load. Try it again when there is a signal.'); } if (S.ride && cruise !== m) cruise.leave(false); cruise = m; return m.open(o); } // the historical markers, read out on the way

// --- the rest ----------------------------------------------------------------------------------------------------------------------------
function compare(go) { S.compare = go ?? !S.compare; if (S.compare && S.drive) trip.leave(false); if (S.compare && S.ride) cruise.leave(false); if (S.compare && year() === S.end - 1) set(1950); $('#split').hidden = !S.compare; $('#t-compare').setAttribute('aria-pressed', S.compare); divide(S.split); tell(); map.ask(); }
function divide(v) { S.split = Math.max(.08, Math.min(.92, v)); $('#split').style.setProperty('--at', S.split * 100 + '%'); $('#split button').setAttribute('aria-valuenow', Math.round(S.split * 100)); map?.ask(); }
let ruler = '';
function moved() {
  if (!map) return; const ft = map.feet(), m = [.1, .25, .5, 1, 2, 5, 10, 20, 50, 100].filter(s => s * 5280 / ft < 130).at(-1) || .1, px = Math.round(m * 5280 / ft), now = `${m} ${px}`;
  if (now !== ruler) { ruler = now; $('#scale i').style.width = px + 'px'; $('#scale span').textContent = `${m} ${m === 1 ? 'mile' : 'miles'}`; } // only what changed, since this runs on every frame of a drag
  if (DESK.matches && !hovering) coords(map.cam.x, map.cam.y); old.moved(); clearTimeout(moved.t); moved.t = setTimeout(() => { link(); closer(); }, 250);
}
let hovering = 0;
const coords = (x, y) => { const [lo, la] = toLonLat(x, y); $('#coords').textContent = `N ${num(y)}  E ${num(x)} ft    ${Math.abs(la).toFixed(4)}° N ${Math.abs(lo).toFixed(4)}° W`; };
// the page's own link: year, middle of the map in state plane feet, feet to a pixel, the layers that differ from the start, the road, the project, -g for a road that is gone or -o for an old number, -f for a ferry or -w for a ride on one, -k for a historical marker, and -t for a road's story
const ALL = Object.keys(S.on), PLAIN = { ...S.on }, LINK = /^#y(\d{4})(?:-e(\d+)-n(\d+)-s(\d+))?(?:-l([0-9a-z]+))?(?:-r([A-Za-z0-9]+))?(?:-p([A-Z0-9_]+))?(?:-([go])([A-Za-z0-9]+))?(?:-d([0-9._]+))?(?:-([fwk])([A-Za-z0-9]*))?(-[tb])?$/;
const code = r => r.kind === 'sr' ? `SR${r.n}c${r.k + 1}` : r.name.replace(/[ -]/g, '');
function link() {
  if (!map || S.playing || S.gliding) return; const off = ALL.map((k, i) => S.on[k] !== PLAIN[k] ? i.toString(36) : '').join(''), at = map.moved ? `-e${Math.max(0, Math.round(map.cam.x))}-n${Math.max(0, Math.round(map.cam.y))}-s${Math.round(map.feet())}` : '', r = S.before ? old.open().road : S.focus?.road;
  try { history.replaceState(history.state, '', `#y${year()}${at}${off ? '-l' + off : ''}${r && !r.past ? '-r' + code(r) : ''}${S.pick?.plan ? '-p' + S.pick.plan.id.replace('-', '_') : ''}${S.pick?.old !== undefined && D.olds.gone.has(S.pick.old) ? '-g' + D.olds.roads[D.olds.gone.get(S.pick.old)].id : r?.past ? `-o${r.name.replace(/[ -]/g, '')}x${r.last}` : ''}${S.drive?.code() || ''}${S.ride?.code() || (S.pick?.ferry !== undefined ? `-f${D.ferries.list[S.pick.ferry].id}` : S.pick?.sign !== undefined ? `-k${D.signs.list[S.pick.sign].id.replace('-', '')}` : '')}${told_() ? '-t' : S.before ? '-b' : ''}`); } catch {}
}
function open(h) {
  const m = h.match(LINK); if (!m) return 0;
  for (const c of m[5] || '') { const k = ALL[parseInt(c, 36)], box = k && $(`#l-${k}`); if (box) { box.checked = !PLAIN[k]; box.dispatchEvent(new Event('change')); } }
  if (m[2]) map.fly({ x: +m[2], y: +m[3], k: 1 / Math.max(10, +m[4]) }, 0); return +m[1];
}
async function arrive(h) { // the road or the project in a link, once the roads are here
  const m = h.match(LINK), lost = m?.[8] && await gone.olds().catch(() => null); if (lost) return lostAt(lost, m); if (m?.[10]) return drive({ code: m[10], push: false, fit: !m[2] });
  if (m?.[11] === 'k' && !m[12]) return road({ push: false }); if (m?.[11] === 'k') { await silver().catch(() => {}); const g = D.signs?.by.get(m[12]); if (g) { pick({ sign: g.i, T: Math.max(S.time, g.from + 1) }); if (!m[2]) requestAnimationFrame(() => map.fly({ x: g.x, y: g.y, k: 1 / 30 }, 0)); } return; }
  if (m?.[11] === 'w') return ride({ id: m[12], push: false }); if (m?.[11] === 'f') { await boats().catch(() => {}); const f = D.ferries?.by.get(m[12]); if (f) { pick({ ferry: f.i, T: S.time }); if (!m[2]) requestAnimationFrame(() => map.fit(wide(app.ferry.box(f), 6000), 0)); } return; }
  const job = m?.[7] && (await plan.plans()).by.get(m[7].replace('_', '-')); if (job) { pick({ plan: job, T: S.time }); return m[2] || requestAnimationFrame(() => map.fit(wide(job.box), 0)); } const [, kind, n, tail] = m?.[6]?.match(/^(I|US|NC|SR)(\d+)(.*)$/) || []; if (!kind) return m?.[13] === '-b' && old.before(null, { push: false, view: !m[2] });
  const r = kind === 'SR' ? secondary(await names(), +n, +tail.slice(1)) : route(`${kind}${kind === 'I' ? '-' : ' '}${n}${tail ? ' ' + tail : ''}`); if (!r) return;
  if (m[13] === '-b' && kind !== 'SR') return old.before(r, { push: false, view: !m[2] }); if (m[13]) return tale(r, { push: false, upTo: +m[1] }); pick({ road: r, T: S.end }); if (!m[2]) requestAnimationFrame(() => map.fit(boxOf(r.net, r.ids), 0));
}
async function lostAt(o, m) { // a link to a road that is gone, or to an old number
  const q = m[8] === 'o' ? o.past.findIndex(p => `${p.n.replace(/[ -]/g, '')}x${p.last}` === m[9]) : o.roads.findIndex(r => r.id === m[9]); if (q < 0) return;
  if (m[8] === 'o') return go({ k: 'past', v: q }); const y = year(); await reveal(gone.pieces(q)[0]); if (y !== END - 1) set(y);
}
function about() {
  const d = D.main, sr = D.sr.added, all = d.m.reduce((a, b) => a + b, 0) / 100 + Object.values(sr).reduce((a, b) => a + b, 0), none = d.m.reduce((a, b, i) => a + (+d.h[i] > 1 ? b : 0), 0) / 100 + D.sr.undated;
  $('#a-undated').textContent = `About ${Math.round(none / all * 100)}% of the ${num(Math.round(all / 100) * 100)} miles have no date on file. Half of that is US and NC routes, because the file has almost no dates for them before 1960. The rest is secondary roads, nearly all in 29 counties in the mountains and the western Piedmont where the file is mostly blank. They are still drawn, from a stand-in year:`;
  let run = 0, low = 9, high = 0; for (let y = 0; y <= 2024; y++) { run += D.add[y].reduce((p, q) => p + q, 0) + (sr[y] || 0); const m = D.miles.get(y); if (y >= 1933 && m) { low = Math.min(low, run / m[3]); high = Math.max(high, run / m[3]); } }
  $('#a-close').textContent = `Added up, the roads drawn for any year since 1933 come to between ${Math.round(low * 100)}% and ${Math.round(high * 100)}% of the miles NCDOT published for that year. The count runs low in the middle decades, because roads that have since left the state system aren’t in today’s file.`;
}

$('#play').addEventListener('click', () => told_() ? toggle() : play(!S.playing));
$('#speed').addEventListener('click', () => { S.speed = { 1: 2, 2: 4, 4: .5, .5: 1 }[S.speed] || 1; const t = { .5: '½×', 1: '1×', 2: '2×', 4: '4×' }[S.speed]; $('#speed').textContent = t; $('#speed').setAttribute('aria-label', `${t} speed`); });
$('#zin').addEventListener('click', () => map.zoomBy(1.8)); $('#zout').addEventListener('click', () => map.zoomBy(1 / 1.8)); $('#whole').addEventListener('click', () => map.home(600));
$('#t-drive').addEventListener('click', () => S.drive ? trip.shut() : drive()); $('#t-layers').addEventListener('click', () => panel('layers')); $('#t-dates').addEventListener('click', () => panel('dates')); $('#side > .x').addEventListener('click', () => panel(null));
$('#t-table').addEventListener('click', () => table()); $('#table .x').addEventListener('click', () => { table(false); $('#t-table').focus(); });
$$('#table .pick button').forEach(b => b.addEventListener('click', () => table(true, +b.dataset.c))); $('#tq').addEventListener('input', () => { TB.n = 150; rows(); }); $('#more').addEventListener('click', () => { TB.n += 300; rows(); });
$$('#table th button').forEach(b => b.addEventListener('click', () => { const s = b.dataset.s; if (TB.s === s) TB.up = !TB.up; else { TB.s = s; TB.up = s === 'r' || s === 'k' || s === 'd'; } rows(); }));
$('#t-compare').addEventListener('click', () => compare()); $('#t-before').addEventListener('click', () => old.before()); $('#t-about').addEventListener('click', () => $('#about').showModal()); $('#about .x').addEventListener('click', () => $('#about').close()); $('#about').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$('#card > .x').addEventListener('click', () => { pick(null); $('#names').focus({ preventScroll: true }); });
{ const b = $('#split button'); b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); }); b.addEventListener('pointermove', e => { if (b.hasPointerCapture(e.pointerId)) { const r = $('#stage').getBoundingClientRect(); divide((e.clientX - r.left) / r.width); } }); b.addEventListener('keydown', e => { const s = { ArrowLeft: -.03, ArrowRight: .03 }[e.key]; if (s) { e.preventDefault(); divide(S.split + s); } }); }
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#about').open) { if (!$('#table').hidden) table(false); else if ($('#side').dataset.on) panel(null); else if (!$('#card').hidden) pick(null); else if (S.drive) trip.shut(); else if (S.ride) cruise.shut(); else if (told_()) shut(); else if (S.before) old.shut(); } else if (e.key === ' ' && (e.target === document.body || e.target.id === 'names')) { e.preventDefault(); if (!S.before) told_() ? toggle() : play(!S.playing); } });
addEventListener('hashchange', () => { if (justClosed() || old.justClosed() || trip?.justClosed() || cruise?.justClosed()) return; const h = location.hash, y = open(h); if (!y) return; if (told_()) leave(false); else if (S.before) old.leave(false); else if (S.drive) trip.leave(false); else if (S.ride) cruise.leave(false); else pick(null); set(y); arrive(h); });
// A copy of the site stays on the device (sw.js), so the next visit starts at once, even with no signal. A newer version comes in by itself if nothing has been touched yet.
let touched = false; for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, () => { touched = true; }, { once: true, passive: true, capture: true });
function keep() {
  const sw = navigator.serviceWorker; if (!sw || (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) && !location.search.includes('keep'))) return;
  let asked = 0;
  const ask = () => { if (Date.now() - asked < 6e5) return; asked = Date.now(); sw.controller?.postMessage('check'); };
  sw.addEventListener('message', e => { if (e.data !== 'ready') return; if (!touched && performance.now() < 8000) location.reload(); else $('#fresh').hidden = false; }); $('#fresh').addEventListener('click', () => location.reload());
  sw.register('sw.js', { updateViaCache: 'none' }).catch(() => {}); ask(); document.addEventListener('visibilitychange', () => { if (!document.hidden) ask(); });
}
const opening = () => S.playing && S.speed > 3 && S.speed < 4; // the run from 1921 to today that greets a first visit
addEventListener('pointerdown', e => { if (!opening()) return; if (e.target.closest('#bar, #tools, #side')) play(false); else if (e.target.closest('#find, #me')) set(S.end - 1); }, true); // it steps aside

Object.assign(app, { layer(id) { const box = $(`#l-${id}`); if (box && !box.checked) box.click(); }, back, divide, before: old.before, drive, ride, road, boats, silver, pick, set, play, panel, table, link, tell, tale, ticks, clear() { panel(null); if (!$('#table').hidden && !DESK.matches) table(false); if (S.before) old.leave(false); if (S.drive) trip.leave(false); if (S.ride) cruise.leave(false); if (S.compare) compare(false); if (told_()) leave(false); } });
start().catch(e => { console.error(e); busy('The map data did not load. Reload the page to try again.'); });
window.__map = { S, D, set, play, pick, tale, app, under, get map() { return map; } }; // for the tests
