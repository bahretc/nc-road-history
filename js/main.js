// NC road history. Loads the data, runs the clock, and fills in the panels. No libraries, no server, nothing recorded.
import { toPlane, toLonLat, unpack, unstep, line } from './geo.js';
import { Net } from './gl.js';
import { createMap, DENSITY } from './map.js';

const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const num = n => Math.round(n).toLocaleString('en-US'), CALM = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FIRST = 1665, TAKEOVER = 1931, COUNTY_MILES = 46826; // secondary miles in NCDOT's 1933 row, used for 1931 and 1932
const COUNTIES = 'Alamance,Alexander,Alleghany,Anson,Ashe,Avery,Beaufort,Bertie,Bladen,Brunswick,Buncombe,Burke,Cabarrus,Caldwell,Camden,Carteret,Caswell,Catawba,Chatham,Cherokee,Chowan,Clay,Cleveland,Columbus,Craven,Cumberland,Currituck,Dare,Davidson,Davie,Duplin,Durham,Edgecombe,Forsyth,Franklin,Gaston,Gates,Graham,Granville,Greene,Guilford,Halifax,Harnett,Haywood,Henderson,Hertford,Hoke,Hyde,Iredell,Jackson,Johnston,Jones,Lee,Lenoir,Lincoln,Macon,Madison,Martin,McDowell,Mecklenburg,Mitchell,Montgomery,Moore,Nash,New Hanover,Northampton,Onslow,Orange,Pamlico,Pasquotank,Pender,Perquimans,Person,Pitt,Polk,Randolph,Richmond,Robeson,Rockingham,Rowan,Rutherford,Sampson,Scotland,Stanly,Stokes,Surry,Swain,Transylvania,Tyrrell,Union,Vance,Wake,Warren,Washington,Watauga,Wayne,Wilkes,Wilson,Yadkin,Yancey'.split(',');

// `time` runs on past the slider's whole years: 1958 on the slider is the end of 1958, or 1959.0 here
const S = { time: 2027, end: 2027, playing: false, speed: 1, compare: false, split: .5, pick: null, on: { i: true, us: true, nc: true, sr: true, undated: true, plan: false, rail: true, bridges: false, towns: true, homes: false, people: false, counties: true, relief: true } };
const D = {}; let map, frame = 0, last = 0;
const year = () => Math.min(S.end - 1, Math.max(FIRST, Math.ceil(S.time - 1.0001)));
const hear = t => { $('#hear').textContent = t; };

// --- loading ----------------------------------------------------------------------------------------------------------
const get = async (name, seen) => {
  const r = await fetch(`data/${name}`); if (!r.ok) throw Error(`${name} ${r.status}`);
  if (!seen || !r.body) return r.json();
  const d = r.body.getReader(), parts = []; let n = 0;
  for (let p; !(p = await d.read()).done;) { parts.push(p.value); seen(n += p.value.length); }
  return JSON.parse(await new Blob(parts).text());
};
const kept = new Map(), later = (name, make) => { if (!kept.has(name)) { const p = get(name).then(make || (d => d)); kept.set(name, p); p.catch(() => kept.delete(name)); } return kept.get(name); };
const busy = t => { $('#busy').textContent = t || ''; };

function readMain(d) {
  const net = new Net({ lines: d.g, year: d.y, cls: d.c.map(c => c - 1), how: d.h }), marks = [];
  d.c.forEach((c, i) => { // places for route markers: the middle of each run, then the quarters, and so on
    const [kind, n, tail] = d.route[d.r[i]].replace('I-', 'I ').split(' '); if (tail && !/^[EW]$/.test(tail)) return;
    const p = net.points(i), len = d.m[i] * 52.8, name = `${kind === 'I' ? 'I-' : kind + ' '}${n}${tail || ''}`; let whole = 0; const run = [0];
    for (let j = 2; j < p.length; j += 2) run.push(whole += Math.hypot(p[j] - p[j - 2], p[j + 1] - p[j - 1]));
    for (let parts = 2; len / parts > 2600 || parts === 2; parts *= 2) for (let q = 1; q < parts; q += 2) {
      const want = whole * q / parts; let j = 1; while (j < run.length - 1 && run[j] < want) j++;
      const f = (want - run[j - 1]) / (run[j] - run[j - 1] || 1), a = (j - 1) * 2, b = j * 2;
      marks.push({ n: name, c: c - 1, y: d.y[i], h: +d.h[i], x: p[a] + f * (p[b] - p[a]), y0: p[a + 1] + f * (p[b + 1] - p[a + 1]), len: len / parts * 2 });
    }
  });
  marks.sort((a, b) => a.c - b.c || b.len - a.len);
  // miles by year and class, running
  const add = Array.from({ length: 2028 }, () => [0, 0, 0, 0]);
  d.c.forEach((c, i) => { add[d.y[i]][c - 1] += d.m[i] / 100; });
  return { ...d, net, marks, add };
}

function readTowns(list) {
  for (const t of list) { // fill the gaps between censuses that listed the town
    const p = t.p; for (let i = 1; i < p.length; i++) if (!p[i]) { let j = i; while (j < p.length && !p[j]) j++; for (let k = i; k < j; k++) p[k] = Math.round(p[i - 1] + (j < p.length ? (p[j] - p[i - 1]) * (k - i + 1) / (j - i + 1) : 0)); }
    t.from = t.y || t.q;
    t.count = y => { const i = (y - t.q) / 10; if (i < 0) return 0; const a = Math.floor(i); return a >= p.length - 1 ? p.at(-1) : p[a] + (p[a + 1] - p[a]) * (i - a); };
  }
  return list;
}

async function start() {
  const [base, rail, counties, towns, miles, dates, main] = await Promise.all(['base.json', 'rail.json', 'counties.json', 'towns.json', 'miles.json', 'dates.json', 'roads1.json'].map(n => get(n)));
  Object.assign(D, { base, rail, counties, towns: readTowns(towns), miles: new Map(miles.rows.map(r => [r[0], r])), dates, main: readMain(main) });
  map = createMap($('#stage'), S, D, { wake, tap, hover, moved });
  if (!map.painter.gl) { $('#busy').textContent = 'This map needs WebGL 2, which this browser doesn’t have.'; return; }
  map.painter.addNet('main', D.main.net); map.colors();
  layers(); keyDates(); track(); moved(); about();
  document.fonts?.load('700 14px Overpass').then(() => { map.colors(); });
  const img = new Image(); img.onload = async () => map.relief(img, await get('relief.json')); img.src = 'data/relief.jpg';
  const sent = open(location.hash), show = !sent && !CALM && !seen();
  if (show) { S.time = 1920.4; S.speed = 3.2; play(true); } else set(sent || S.end - 1);
  busy('Loading the secondary roads');
  const whole = 2657000, back = await get('roads2.json', n => busy(`Loading the secondary roads, ${Math.min(99, Math.round(n / whole * 100))}%`));
  await new Promise(r => setTimeout(r, 20));
  const y = unstep(back.y), net = new Net({ lines: back.g, year: y, cls: [...back.h].map(h => h > 3 ? 4 : 3), how: [...back.h].map(h => h & 3) });
  map.painter.addNet('back', net); D.back = { net, y, h: back.h }; busy(''); map.ask(); tell(); about();
}
const seen = () => { try { if (sessionStorage.getItem('ran')) return true; sessionStorage.setItem('ran', 1); } catch {} return false; };

// --- the clock ----------------------------------------------------------------------------------------------------------
// the slider gives most of its length to the years with roads
const SCALE = [[1660, 0], [1830, .1], [1920, .23], [2027, 1]];
const place = t => { for (let i = 1; i < SCALE.length; i++) if (t <= SCALE[i][0] || i === SCALE.length - 1) { const [a, p] = SCALE[i - 1], [b, q] = SCALE[i]; return p + (q - p) * (t - a) / (b - a); } };
const unplace = u => { for (let i = 1; i < SCALE.length; i++) if (u <= SCALE[i][1] || i === SCALE.length - 1) { const [a, p] = SCALE[i - 1], [b, q] = SCALE[i]; return a + (b - a) * (u - p) / (q - p); } };

function wake() { if (!frame) frame = requestAnimationFrame(tick); }
function tick(now) {
  frame = 0;
  if (S.playing) {
    const dt = Math.min(.1, (now - last) / 1000 || 0); last = now;
    let t = unplace(Math.min(1, place(S.time) + dt / 52 * S.speed));
    if (!D.back && t > TAKEOVER - .02) t = Math.min(t, Math.max(S.time, TAKEOVER - .02)); // wait for the county roads
    if (t >= S.end - .001) { S.time = S.end; play(false); } else S.time = t;
    tell(); map?.ask(); wake();
  }
  map?.draw();
}
function play(go) {
  if (go && S.time >= S.end) S.time = 1920.4;
  S.playing = go; last = performance.now();
  const b = $('#play'); b.setAttribute('aria-label', go ? 'Pause' : 'Play'); b.querySelector('path').setAttribute('d', go ? 'M6 4.5h4.5v15H6zM13.5 4.5H18v15h-4.5z' : 'M7 4.5v15l13-7.5z');
  if (!go) { S.time = year() + 1; if (S.speed > 3 && S.speed < 4) S.speed = 1; tell(); hear(`${year()}. ${$('#caption').textContent}`); link(); }
  map?.ask(); wake();
}
function set(y, quiet) { S.playing && play(false); S.time = Math.max(FIRST, Math.min(S.end - 1, Math.round(y))) + 1; tell(); map?.ask(); if (!quiet) link(); }

// --- what the panel says about the year -------------------------------------------------------------------------------------
let told = null;
function miles(y) { // NCDOT's year-end figure, or the last one before it
  let r; for (let k = Math.min(y, 2024); k >= 1921 && !(r = D.miles.get(k)); k--); if (!r) return null;
  const guess = r[0] === 1931 || r[0] === 1932; return { y: r[0], total: r[3] + (guess ? COUNTY_MILES : 0), paved: r[2], about: guess || r[0] < 1923 };
}
const drawn = (y, c) => { let s = 0; for (let k = 0; k <= y; k++) s += D.main.add[k][c]; return s; };
function tell() {
  const y = year();
  $('#grip').style.left = place(S.time) * 100 + '%';
  if (told === y + String(!!D.back) + S.compare) return; told = y + String(!!D.back) + S.compare;
  $('#sign').textContent = y;
  const m = miles(y), c = Math.min(2020, Math.floor(y / 10) * 10), pop = D.counties.state[c], cells = [];
  if (m) { cells.push(['State roads', `${m.about ? 'about ' : ''}${num(m.about ? Math.round(m.total / 100) * 100 : m.total)} mi`], ['Paved', m.paved === null ? 'not known' : `${Math.round(m.paved / m.total * 100)}%`], ['Interstates', `${num(drawn(y, 0))} mi`]); }
  else { cells.push(['Counties', num(map.alive(y + 1).length)], ['Towns', num(D.towns.filter(t => t.y && t.y <= y).length)], ['Railroads', `${num(D.rail.reduce((s, r) => s + (r.y <= y ? r.m : 0), 0))} mi`]); }
  cells.push([pop ? `People, ${c}` : 'People', pop ? (pop > 999999 ? `${(pop / 1e6).toFixed(2)} million` : num(pop)) : 'no census']);
  $('#stats').replaceChildren(...cells.map(([a, b]) => el('div', {}, el('dt', { textContent: a }), el('dd', { textContent: b }))));
  $('#caption').textContent = words(y);
  const bar = $('#bar'); bar.setAttribute('aria-valuenow', y); bar.setAttribute('aria-valuetext', `${y}. ${cells.map(k => k.join(' ')).join(', ')}`);
  $$('#dates button').forEach(b => { +b.dataset.y === y ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'); });
  if (S.compare) { $('#split .l').textContent = y; $('#split .r').textContent = S.end - 1; }
}
function words(y) {
  const span = y < 1840 ? 25 : y < 1920 ? 12 : S.playing ? 2 : 0, d = D.dates.filter(d => d.y <= y && y - d.y <= span).at(-1); if (d) return d.y === y ? d.t : `${d.y}: ${d.t}`;
  if (y < 1921) { const n = map.alive(y + 1).length, r = D.rail.reduce((s, k) => s + (k.y <= y ? k.m : 0), 0); return r ? `${n} counties and about ${num(r)} miles of railroad. The state had no road system of its own until 1921.` : `${n} ${n === 1 ? 'county' : 'counties'}. The state had no road system of its own until 1921.`; }
  const a = D.main.add[y], b = D.back ? backMiles()[y] || 0 : 0, list = [[a[0], 'Interstate'], [a[1], 'US route'], [a[2], 'NC route'], [b, 'secondary road']].filter(k => k[0] >= .5);
  if (!D.back && y >= TAKEOVER) return 'Loading the secondary roads.';
  if (y === S.end - 1 && !S.playing) return `Every road on the state system, drawn in the year it was built or joined. Tap one for its date, or press play.`;
  return list.length ? `On file for ${y}: ${list.map(([n, t]) => `${num(n)} ${Math.round(n) === 1 ? 'mile' : 'miles'} of ${t}`).join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : `Nothing on file for ${y}.`;
}
let byYear = null;
const backMiles = () => { // from the lines themselves until the exact miles are loaded
  if (byYear) return byYear; byYear = []; const { net, y } = D.back, { off, xy } = net;
  for (let i = 0; i < net.n; i++) { let s = 0; for (let j = off[i] + 1; j < off[i + 1]; j++) s += Math.hypot(xy[j * 2] - xy[j * 2 - 2], xy[j * 2 + 1] - xy[j * 2 - 1]); byYear[y[i]] = (byYear[y[i]] || 0) + s / 5280; }
  return byYear;
};

// --- the slider and the chart over it ----------------------------------------------------------------------------------------
function track() {
  const bar = $('#bar'), svg = bar.querySelector('svg'), ns = t => document.createElementNS('http://www.w3.org/2000/svg', t);
  const draw = () => {
    const w = bar.clientWidth, h = bar.clientHeight, top = 84000, X = t => place(t) * w, Y = v => h - v / top * (h - 2), rows = []; if (!w) return;
    for (let y = 1921; y <= 2024; y++) { const m = miles(y); if (m.y === y) rows.push([X(y + 1), m.total, m.paved]); }
    const area = (i, r = rows) => `M${r[0][0]} ${h}` + r.map(k => `L${k[0].toFixed(1)} ${Y(k[i]).toFixed(1)}`).join('') + `L${r.at(-1)[0]} ${h}Z`, path = (cls, d) => { const p = ns('path'); p.setAttribute('class', cls); p.setAttribute('d', d); return p; };
    const text = (s, x, y, cls, end) => { const t = ns('text'); t.textContent = s; t.setAttribute('x', x); t.setAttribute('y', y); if (cls) t.setAttribute('class', cls); if (end) t.setAttribute('text-anchor', end); return t; };
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.replaceChildren(path('dirt', area(1)), path('paved', area(2, rows.filter(r => r[2] !== null))), text('State road', 0, 15), text('miles', 0, 31), text('unpaved', X(1938), h - 22), text('paved', X(2000), h - 14, 'on', 'middle'));
    const wide = w > 560; $('#ticks').replaceChildren(...(wide ? [1700, 1800, 1850, 1900, 1920, 1930, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020] : [1700, 1900, 1940, 1960, 1980, 2000, 2020]).map(y => { const s = el('span', { textContent: y }); s.style.left = place(y + (y >= 1920 ? 1 : 0)) * 100 + '%'; return s; }));
  };
  new ResizeObserver(draw).observe(bar); draw();
  const go = e => { const r = bar.getBoundingClientRect(); set(unplace(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))) - .5, true); };
  bar.addEventListener('pointerdown', e => { if (e.button) return; bar.setPointerCapture(e.pointerId); bar.focus({ preventScroll: true }); go(e); });
  bar.addEventListener('pointermove', e => { if (bar.hasPointerCapture(e.pointerId)) go(e); });
  bar.addEventListener('lostpointercapture', () => { link(); hear(`${year()}. ${$('#caption').textContent}`); });
  bar.addEventListener('keydown', e => { const y = year(), to = { ArrowRight: y + 1, ArrowUp: y + 1, ArrowLeft: y - 1, ArrowDown: y - 1, PageUp: y + 10, PageDown: y - 10, Home: FIRST, End: S.end - 1 }[e.key]; if (to === undefined) return; e.preventDefault(); set(to); });
}

// --- layers ---------------------------------------------------------------------------------------------------------------------
function layers() {
  const road = (c, w) => `<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M1 16C10 15 12 7 20 8s10 1 17-3" fill="none" stroke="var(--${c})" stroke-width="${w}"/></svg>`;
  const list = [
    ['Roads'],
    ['i', 'Interstates', '', road('i', 4.5)], ['us', 'US routes', '', road('us', 3)], ['nc', 'NC routes', '', road('nc', 2.2)],
    ['sr', 'Secondary roads', 'Tan where unpaved today', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M1 8h36M9 1v20" stroke="var(--sr)" stroke-width="1.6"/><path d="M1 16C14 17 22 12 37 15" fill="none" stroke="var(--dirt)" stroke-width="1.8"/></svg>'],
    ['undated', 'Roads with no date on file', 'Drawn from a stand-in year', '<svg viewBox="0 0 38 22" aria-hidden="true"><text x="19" y="17" text-anchor="middle" font-size="17" font-weight="750" fill="var(--soft)" stroke="none">?</text></svg>'],
    ['plan', 'Planned roads', 'Not built, shown at 2026', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M1 16C10 15 12 7 20 8s10 1 17-3" fill="none" stroke="var(--plan)" stroke-width="2.6" stroke-dasharray="7 4"/></svg>'],
    ['bridges', 'Bridges and large culverts', 'By year built', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M8 8h6v6H8zM24 8h6v6h-6z" fill="var(--bridge)" stroke="none"/></svg>'],
    ['rail', 'Railroads', 'To 1911', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M1 11h36" stroke="var(--rail)" stroke-width="1.6"/><path d="M5 7v8M12 7v8M19 7v8M26 7v8M33 7v8" stroke="var(--rail)" stroke-width="1.4"/></svg>'],
    ['People'],
    ['towns', 'Towns', 'From the year incorporated, sized by population', '<svg viewBox="0 0 38 22" aria-hidden="true"><g fill="var(--town)" stroke="#14171a"><circle cx="13" cy="11" r="8"/><circle cx="29" cy="12" r="4"/></g></svg>'],
    ['homes', 'Homes by decade built', 'One dot for 40 homes standing today', '<svg viewBox="0 0 38 22" aria-hidden="true"><g fill="var(--home)" stroke="none"><circle cx="6" cy="7" r="1.7"/><circle cx="14" cy="13" r="1.7"/><circle cx="19" cy="6" r="1.7"/><circle cx="24" cy="15" r="1.7"/><circle cx="31" cy="8" r="1.7"/><circle cx="9" cy="17" r="1.7"/></g></svg>'],
    ['people', 'People per square mile', 'By county, at the last census', `<svg viewBox="0 0 38 22" aria-hidden="true"><g stroke="none">${[1, 3, 5].map((k, i) => `<path d="M${1 + i * 12} 3h12v16h-12z" fill="${DENSITY[k][1]}"/>`).join('')}</g></svg>`],
    ['Map'],
    ['counties', 'County lines', 'As they were that year', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M1 6h15l4 10h17M16 6l3-5" fill="none" stroke="var(--county)" stroke-width="1.6"/></svg>'],
    ['relief', 'Shaded relief', '', '<svg viewBox="0 0 38 22" aria-hidden="true"><path d="M2 20L13 5l7 9 5-6 11 12z" fill="var(--county)" stroke="none"/></svg>'],
  ];
  const box = $('#layers'); box.append(el('div', { className: 'key', innerHTML: `${road('new', 3.6)}<span>Built or joined in the last 5 years</span>` }));
  for (const [id, name, note, art] of list) {
    if (!name) { box.append(el('h3', { textContent: id })); continue; }
    const input = el('input', { type: 'checkbox', id: `l-${id}`, checked: S.on[id] }), words = el('span', { textContent: name }); if (note) words.append(el('small', { textContent: note }));
    const label = el('label', { innerHTML: '' }, input); label.insertAdjacentHTML('beforeend', art); label.append(words); box.append(label);
    if (id === 'people') box.append(el('div', { id: 'ramp', className: 'ramp', hidden: true, innerHTML: DENSITY.map(([n, c], i) => `<span><i style="background:${c}"></i>${i < DENSITY.length - 1 ? n : ''}</span>`).join('') }));
    input.addEventListener('change', async () => {
      S.on[id] = input.checked; if (id === 'people') $('#ramp').hidden = !input.checked;
      if (input.checked && (id === 'homes' || id === 'bridges') && !map.painter.dots.has(id)) { busy(`Loading the ${id}`); try { await (id === 'homes' ? homes() : bridges()); } catch { S.on[id] = input.checked = false; busy(''); hear(`The ${id} did not load.`); return; } busy(''); }
      map.ask(); link();
    });
  }
}
const xyOf = (s, q) => { const a = []; unpack(s, q, a); return a; };
const homes = () => later('homes.json', d => { map.painter.addDots('homes', xyOf(d.g, 40), [...d.y].map(c => c.charCodeAt(0) - 40 + 1939)); map.ask(); return d; });
const bridges = () => later('bridges.json', d => { d.xy = xyOf(d.g, 20); d.year = unstep(d.y); map.painter.addDots('bridges', d.xy, d.year); map.ask(); return d; });
const names = () => later('names.json', d => { d.num = unstep(d.r); d.k = unstep(d.k); byYear = []; d.m.forEach((m, i) => { const y = D.back.y[i]; byYear[y] = (byYear[y] || 0) + m / 100; }); return d; });

function keyDates() {
  $('#dates ol').append(...D.dates.map(d => { const b = el('button', { type: 'button' }, el('b', { textContent: d.y }), el('span', { textContent: d.t }, el('span', { className: 'src', textContent: d.s[0] }))); b.dataset.y = d.y; b.addEventListener('click', () => { panel(null); pick(null); set(d.y); if (d.v) { const [a, b, c, e] = d.v, p = toPlane(a, b), q = toPlane(c, e); map.fit([p[0], p[1], q[0], q[1]], 900); } else map.home(700); }); return el('li', {}, b); }));
}
function panel(which) { // the sheet with layers or key dates, on a phone
  const s = $('#side'), was = s.classList.contains('open') && s.dataset.on === which, go = which && !was;
  s.classList.toggle('open', !!go); s.classList.toggle('only-dates', which === 'dates'); s.classList.toggle('only-layers', which === 'layers'); s.dataset.on = go ? which : '';
  $('#t-layers').setAttribute('aria-expanded', !!go && which === 'layers'); $('#t-dates').setAttribute('aria-expanded', !!go && which === 'dates'); if (go) s.scrollTop = 0;
}

// --- tapping the map ---------------------------------------------------------------------------------------------------------------
const near = (list, x, y, reach) => { let best = reach, hit = null; for (const r of list) for (let j = 2; j < r.xy.length; j += 2) { const a = r.xy, dx = a[j] - a[j - 2], dy = a[j + 1] - a[j - 1], u = Math.max(0, Math.min(1, ((x - a[j - 2]) * dx + (y - a[j - 1]) * dy) / (dx * dx + dy * dy || 1))), d = Math.hypot(a[j - 2] + u * dx - x, a[j - 1] + u * dy - y); if (d < best) { best = d; hit = r; } } return hit; };
async function tap(x, y, px) {
  const ft = map.feet(), reach = px * ft, on = S.on, right = S.compare && map.toScreen(x, y)[0] > S.split * map.size[0], T = right ? S.end : S.time; panel(null); $('#hits').hidden = true;
  if (on.towns) { let best = null, d = Math.max(reach * .8, 7 * ft); for (const t of D.towns) if (t.from <= T - 1) { const q = Math.hypot(t.at[0] - x, t.at[1] - y); if (q < d) { d = q; best = t; } } if (best && (ft > 500 || d < 9 * ft)) return pick({ town: best, T }); }
  if (on.bridges && ft < 900) { const b = await bridges(); let best = -1, d = reach; for (let i = 0; i < b.year.length; i++) if (b.year[i] < T) { const q = Math.hypot(b.xy[i * 2] - x, b.xy[i * 2 + 1] - y); if (q < d) { d = q; best = i; } } if (best >= 0) return pick({ bridge: best, T }); }
  const kinds = ft > 3500 ? 1 : ft > 1300 ? 2 : 3, ok = i => D.main.net.year[i] < T && D.main.net.cls[i] < kinds + (ft > 3500 ? 1 : 0) && on[['i', 'us', 'nc'][D.main.net.cls[i]]] && (on.undated || D.main.net.how[i] < 2);
  const a = D.main.net.nearest(x, y, reach, ok), b = ft < 520 && on.sr && D.back ? D.back.net.nearest(x, y, reach, i => D.back.y[i] < T && (on.undated || D.back.net.how[i] < 2)) : null;
  if (a && (!b || a.d < b.d + 5 * ft)) return pick({ main: a.i, T }); if (b) return pick({ back: b.i, T });
  if (on.rail) { const r = near(D.rail.filter(r => r.y < T), x, y, reach); if (r) return pick({ rail: r, T }); }
  const u = map.alive(T).find(u => { let inside = false; for (const g of u.ring ||= u.g.map(g => line(g))) for (let i = 0, j = g.length - 2; i < g.length; j = i, i += 2) if ((g[i + 1] > y) !== (g[j + 1] > y) && x < (g[j] - g[i]) * (y - g[i + 1]) / (g[j + 1] - g[i + 1]) + g[i]) inside = !inside; return inside; });
  pick(u ? { unit: u, T } : null, [x, y]);
}

const WHY = ['', '', 'There is no date on file. It is drawn with the nearest dated freeway on the same route.', ''];
function when(c, y, h, note, name) { // the sentence that says where the year came from
  if (h === 1) return `Opened ${y}. ${note.replace(/, [^,]*\d{4}$/, m => m)}.`;
  if (h === 2) return `${WHY[2].replace('the same route.', `the same route, ${y}.`)}`;
  if (h === 3) return c === 2 ? 'There is no date on file. US routes without one are drawn from 1921, when the state highway system began.' : c === 3 ? (y < TAKEOVER ? `There is no date on file. The number ${name.split(' ').slice(0, 2).join(' ')} was first used in ${y}.` : 'There is no date on file. It is drawn from 1931, when the state took over the county roads.') : 'There is no date on file. It is drawn from 1931, when the state took over the county roads.';
  if (y === TAKEOVER) return 'On file from the end of 1930, just before the state took over the county roads in 1931.';
  return c < 4 ? `Built or added in ${y}.` : `Built or taken over by the state in ${y}.`;
}
const mi = n => `${n < 1 ? n.toFixed(2) : n.toFixed(1)} ${n === 1 ? 'mile' : 'miles'}`;
function pick(p, at) {
  const card = $('#card'); S.pick = null; $('tr[aria-selected=true]')?.removeAttribute('aria-selected');
  if (!p) { card.hidden = true; map.ask(); return; }
  const fill = (title, sub, text, links = []) => { card.querySelector('h2').textContent = title; card.querySelector('.sub').textContent = sub; card.querySelector('.when').textContent = text; card.querySelector('.row').replaceChildren(...links); card.hidden = false; hear(`${title}. ${sub} ${text}`); };
  const old = (x, y, yr) => { const [lo, la] = toLonLat(x, y), q = `${la.toFixed(5)},${lo.toFixed(5)}`; return el('a', { href: `https://bahretc.github.io/old-maps/#${q},15,${yr < 1895 ? 1895 : yr},${q}`, target: '_blank', rel: 'noopener', textContent: 'Old maps of this spot' }); };
  const zoomTo = xy => { const b = el('button', { type: 'button', textContent: 'Zoom to it' }); b.addEventListener('click', () => { let r = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < xy.length; i += 2) r = [Math.min(r[0], xy[i]), Math.min(r[1], xy[i + 1]), Math.max(r[2], xy[i]), Math.max(r[3], xy[i + 1])]; map.fit(r); }); return b; };
  if (p.main !== undefined) {
    const d = D.main, i = p.main, c = d.c[i], n = d.route[d.r[i]], xy = [...d.net.points(i)], h = +d.h[i], doc = d.doc[d.d[i]], mid = xy.length / 4 | 0;
    S.pick = { xy: [xy], id: p }; fill(n, `${COUNTIES[d.k[i] - 1]} County. This section is ${mi(d.m[i] / 100)}.`, when(c, d.y[i], h, doc, n) + (h === 0 && doc ? ` Project ${doc}.` : ''), [zoomTo(xy), old(xy[mid * 2], xy[mid * 2 + 1], d.y[i])]);
  } else if (p.back !== undefined) {
    const i = p.back, xy = [...D.back.net.points(i)], h = D.back.h[i] & 3, dirt = D.back.h[i] > 3, mid = xy.length / 4 | 0, links = [zoomTo(xy), old(xy[mid * 2], xy[mid * 2 + 1], D.back.y[i])], text = when(4, D.back.y[i], h, '', '');
    S.pick = { xy: [xy], id: p }; if (!kept.has('names.json')) fill('Secondary road', 'Looking up its number.', text, links);
    names().then(d => { if (S.pick?.id === p) fill(`SR ${d.num[i]}${d.s[d.n[i]] ? `, ${d.s[d.n[i]]}` : ''}`, `${COUNTIES[d.k[i] - 1]} County. This section is ${mi(d.m[i] / 100)}${dirt ? ', unpaved today' : ''}.`, text, links); }).catch(() => { if (S.pick?.id === p) fill('Secondary road', 'Its number did not load.', text, links); });
  } else if (p.town) {
    const t = p.town, y = Math.min(2020, Math.floor((p.T - 1) / 10) * 10), n = y >= t.q ? t.count(y) : 0; S.pick = { at: t.at, id: p };
    fill(t.n, `${t.c} County. ${n ? `${num(n)} people in ${y}.` : 'No head count this early.'}`, t.y ? `Incorporated in ${t.y}.` : 'NCDOT’s file has no year of incorporation, so it appears at its first head count.', [old(t.at[0], t.at[1], p.T - 1 | 0)]);
  } else if (p.bridge !== undefined) {
    const i = p.bridge; later('bridges.json').then(b => { const at = [b.xy[i * 2], b.xy[i * 2 + 1]]; S.pick = { at, id: p }; fill(b.on[i], `Over ${b.over[i]}`, `Built in ${b.year[i]}.`, [old(at[0], at[1], b.year[i])]); map.ask(); });
  } else if (p.rail) { S.pick = { xy: D.rail.filter(r => r.n === p.rail.n && r.y <= p.rail.y).map(r => r.xy), id: p }; fill(p.rail.n ? `${p.rail.n} Railroad` : 'Railroad', '', `Running by ${p.rail.y}, the first map or timetable that shows this piece.`);
  } else if (p.unit) {
    const u = p.unit, y = map.census(p.T), n = map.people(u, p.T); S.pick = { id: p };
    fill(/Precinct/.test(u.n) ? u.n : `${u.n} County`, `${num(u.a)} square miles.${n ? ` ${num(n)} people in ${y}, ${num(n / u.a)} to the square mile.` : ''}`, `These lines date from ${Math.floor(u.s)}${u.e < 9000 ? ` and changed in ${Math.floor(u.e + .01)}` : ''}.`);
  }
  map.ask();
}

// --- find ---------------------------------------------------------------------------------------------------------------------------
let found = [], mark = -1, asked = 0;
async function search(q) {
  const my = ++asked, s = q.trim().toLowerCase().replace(/\s+/g, ' '), out = []; if (!s) { found = []; return show(); }
  const hit = t => { const k = t.toLowerCase(); return k === s ? 3 : k.startsWith(s) ? 2 : k.includes(' ' + s) ? 1 : 0; };
  const norm = s.replace(/^interstate |^i ?-? ?(?=\d)/, 'i-').replace(/^(us|nc)-?(?=\d)/, '$1 ').replace(/^(highway|hwy) /, '');
  D.main.route.forEach((r, i) => { const k = r.toLowerCase(), v = k === norm ? 4 : k.startsWith(norm) && norm.length > 3 ? 2 : /^\d+$/.test(norm) && k.replace(/^(i-|us |nc )/, '') === norm ? 3 : 0; if (v) out.push({ v: v + .5, t: r, n: r[0] === 'I' ? 'Interstate' : r.startsWith('US') ? 'US route' : 'NC route', go: () => route(i) }); });
  D.towns.forEach(t => { const v = hit(t.n); if (v) out.push({ v: v + t.p.at(-1) / 2e6, t: t.n, n: `Town, ${t.c} County`, go: () => { map.fly({ x: t.at[0], y: t.at[1], k: 1 / 160 }, 900); pick({ town: t, T: S.time }); } }); });
  COUNTIES.forEach(c => { const v = hit(c) || hit(c + ' County'); if (v) out.push({ v: v + .3, t: `${c} County`, n: '', go: () => { const u = D.counties.units.filter(u => u.n === c).at(-1), a = u.g.flatMap(g => line(g)), r = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < a.length; i += 2) { r[0] = Math.min(r[0], a[i]); r[2] = Math.max(r[2], a[i]); r[1] = Math.min(r[1], a[i + 1]); r[3] = Math.max(r[3], a[i + 1]); } map.fit(r, 900); pick(null); } }); });
  const top = () => { found = out.sort((a, b) => b.v - a.v).slice(0, 30); mark = -1; show(s); }; top();
  const sr = s.match(/^(?:sr[ -]?)?(\d{4})(?: (.+))?$/); if (!D.back || (!sr && s.length < 4)) return;
  const d = await names().catch(() => null); if (!d || my !== asked) return;
  const groups = new Map(), want = sr ? null : new Map(d.s.map((n, i) => [i, hit(n)]).filter(k => k[1]));
  for (let i = 0; i < d.n.length && groups.size < 400; i++) { if (sr ? d.num[i] !== +sr[1] || (sr[2] && !COUNTIES[d.k[i] - 1].toLowerCase().startsWith(sr[2])) : !want.has(d.n[i])) continue; const key = d.num[i] * 1000 + d.k[i], g = groups.get(key) || { ids: [], v: sr ? 3.4 : want.get(d.n[i]) - .4, i }; g.ids.push(i); groups.set(key, g); }
  for (const g of groups.values()) out.push({ v: g.v, t: sr ? `SR ${d.num[g.i]}` : d.s[d.n[g.i]] || `SR ${d.num[g.i]}`, n: `${sr ? (d.s[d.n[g.i]] ? d.s[d.n[g.i]] + ', ' : '') : `SR ${d.num[g.i]}, `}${COUNTIES[d.k[g.i] - 1]}`, go: () => many(D.back.net, g.ids, { back: g.ids[0], T: S.end }, Math.max(...g.ids.map(i => D.back.y[i]))) });
  top();
}
function many(net, ids, p, from) { const r = [1e9, 1e9, -1e9, -1e9]; for (const i of ids) for (let k = 0; k < 4; k++) r[k] = k < 2 ? Math.min(r[k], net.box[i * 4 + k]) : Math.max(r[k], net.box[i * 4 + k]); if (from >= S.time) set(from); if (p) pick(p); if (S.pick) S.pick.xy = ids.map(i => [...net.points(i)]); map.fit(r, 900); }
function route(r) { const d = D.main, ids = d.r.flatMap((k, i) => k === r ? [i] : []), m = ids.reduce((s, i) => s + d.m[i], 0) / 100, ys = ids.filter(i => +d.h[i] < 2).map(i => d.y[i]).sort((a, b) => a - b); pick(null); S.pick = { id: {} }; const c = $('#card'); c.querySelector('h2').textContent = d.route[r]; c.querySelector('.sub').textContent = `${mi(m)} in North Carolina, in ${new Set(ids.map(i => d.k[i])).size} ${new Set(ids.map(i => d.k[i])).size === 1 ? 'county' : 'counties'}.`; c.querySelector('.when').textContent = ys.length ? `Dates on file run from ${ys[0]} to ${ys.at(-1)}. Tap a section for its own.` : 'None of it has a date on file.'; const b = el('button', { type: 'button', textContent: 'See the sections' }); b.addEventListener('click', () => { table(true, d.c[ids[0]], d.route[r]); }); c.querySelector('.row').replaceChildren(b); c.hidden = false; S.pick.xy = []; many(d.net, ids, null, 0); }
function show(s) {
  const ul = $('#hits'), q = $('#q'); ul.hidden = !s; q.setAttribute('aria-expanded', !!s); if (!s) return;
  ul.replaceChildren(...(found.length ? found.map((f, i) => { const li = el('li', { id: `h${i}`, role: 'option' }, el('b', { textContent: f.t }), el('span', { textContent: f.n })); li.setAttribute('aria-selected', i === mark); li.addEventListener('pointerdown', e => e.preventDefault()); li.addEventListener('click', () => choose(i)); return li; }) : [el('li', { textContent: 'Nothing found' })]));
}
function choose(i) { const f = found[i]; if (!f) return; $('#q').value = f.t; $('#q').blur(); asked++; $('#hits').hidden = true; $('#q').setAttribute('aria-expanded', false); f.go(); }

// --- table ---------------------------------------------------------------------------------------------------------------------------
const TB = { c: 1, s: 'y', up: false, n: 150, rows: null };
function table(open, c, q) {
  const t = $('#table'), go = open ?? t.hidden; t.hidden = !go; $('#t-table').setAttribute('aria-expanded', go); if (!go) return; panel(null);
  if (c) { TB.c = c; $$('#table .pick button').forEach(b => b.setAttribute('aria-pressed', +b.dataset.c === c)); } if (q !== undefined) $('#tq').value = q; TB.n = 150; rows();
}
function rows() {
  const d = D.main; TB.rows ||= (() => { const m = new Map(); d.c.forEach((c, i) => { const h = +d.h[i], key = [d.r[i], d.k[i], h > 1 ? 'x' + h : d.y[i], d.d[i]].join(); const g = m.get(key); if (g) { g.m += d.m[i]; g.ids.push(i); } else m.set(key, { c, r: d.route[d.r[i]], k: COUNTIES[d.k[i] - 1], y: h > 1 ? 0 : d.y[i], m: d.m[i], d: d.doc[d.d[i]], ids: [i] }); }); return [...m.values()]; })();
  const words = $('#tq').value.trim().toLowerCase().split(/\s+(?![^ ]*$)|,\s*/).filter(Boolean), q = $('#tq').value.trim().toLowerCase(), nat = (a, b) => a.localeCompare(b, 'en', { numeric: true });
  const exact = d.route.some(r => r.toLowerCase() === q), list = TB.rows.filter(r => r.c === TB.c && (!q || (exact ? r.r.toLowerCase() === q : `${r.r} ${r.k} ${r.y || 'no date'} ${r.d}`.toLowerCase().includes(q)))); void words;
  const s = TB.s; list.sort((a, b) => (s === 'y' ? (!a.y - !b.y) || (TB.up ? a.y - b.y : b.y - a.y) : (TB.up ? 1 : -1) * (s === 'm' ? a.m - b.m : nat(a[s] || '~', b[s] || '~'))) || nat(a.r, b.r) || nat(a.k, b.k));
  $('#table tbody').replaceChildren(...list.slice(0, TB.n).map(r => { const b = el('button', { type: 'button', textContent: r.r }), tr = el('tr', {}, el('td', {}, b), el('td', { textContent: r.k }), el('td', { className: 'n', textContent: r.y || 'no date' }), el('td', { className: 'n', textContent: (r.m / 100).toFixed(r.m < 100 ? 2 : 1) }), el('td', { className: 'doc', textContent: r.d })); tr.addEventListener('click', () => { if (innerWidth < 900) table(false); if (r.y) set(r.y); else set(S.end - 1); many(d.net, r.ids, { main: r.ids[0], T: S.end }, 0); tr.setAttribute('aria-selected', 'true'); }); return tr; }));
  $('#more').hidden = list.length <= TB.n; const total = list.reduce((a, r) => a + r.m, 0) / 100, none = list.reduce((a, r) => a + (r.y ? 0 : r.m), 0) / 100;
  $('#sum').textContent = `${num(list.length)} sections, ${num(total)} miles${none >= 1 ? `, ${num(none)} of them with no date on file` : ''}.`;
  $$('#table th').forEach(h => { h.querySelector('button').dataset.s === s ? h.setAttribute('aria-sort', TB.up ? 'ascending' : 'descending') : h.removeAttribute('aria-sort'); });
}

// --- the rest ----------------------------------------------------------------------------------------------------------------------------
function compare(go) { S.compare = go ?? !S.compare; if (S.compare && year() === S.end - 1) set(1950); $('#split').hidden = !S.compare; $('#t-compare').setAttribute('aria-pressed', S.compare); divide(S.split); tell(); map.ask(); }
function divide(v) { S.split = Math.max(.08, Math.min(.92, v)); $('#split').style.setProperty('--at', S.split * 100 + '%'); $('#split button').setAttribute('aria-valuenow', Math.round(S.split * 100)); map?.ask(); }
function moved() {
  if (!map) return; const ft = map.feet(), steps = [.1, .25, .5, 1, 2, 5, 10, 20, 50, 100]; const m = steps.filter(s => s * 5280 / ft < 130).at(-1) || .1;
  $('#scale i').style.width = m * 5280 / ft + 'px'; $('#scale span').textContent = `${m} ${m === 1 ? 'mile' : 'miles'}`; if (!hovering) coords(map.cam.x, map.cam.y); clearTimeout(moved.t); moved.t = setTimeout(link, 400);
}
let hovering = 0; const hover = (x, y) => { hovering = 1; coords(x, y); };
const coords = (x, y) => { const [lo, la] = toLonLat(x, y); $('#coords').textContent = `N ${num(y)}  E ${num(x)} ft  ·  ${Math.abs(la).toFixed(4)}° N ${Math.abs(lo).toFixed(4)}° W`; };
// the page's own link: year, middle of the map in state plane feet, feet to a pixel, and the layers that differ from the start
const ALL = Object.keys(S.on), PLAIN = { ...S.on };
function link() { if (!map || S.playing) return; const off = ALL.map((k, i) => S.on[k] !== PLAIN[k] ? i.toString(36) : '').join(''), at = map.moved ? `-e${Math.round(map.cam.x)}-n${Math.round(map.cam.y)}-s${Math.round(map.feet())}` : ''; try { history.replaceState(null, '', `#y${year()}${at}${off ? '-l' + off : ''}`); } catch {} }
function open(h) {
  const m = h.match(/^#y(\d{4})(?:-e(\d+)-n(\d+)-s(\d+))?(?:-l([0-9a-z]+))?$/); if (!m) return 0;
  for (const c of m[5] || '') { const k = ALL[parseInt(c, 36)], box = k && $(`#l-${k}`); if (box) { box.checked = !PLAIN[k]; box.dispatchEvent(new Event('change')); } }
  if (m[2]) map.fly({ x: +m[2], y: +m[3], k: 1 / Math.max(10, +m[4]) }, 0); return +m[1];
}
function about() {
  const d = D.main; let all = d.m.reduce((a, b) => a + b, 0) / 100, none = d.m.reduce((a, b, i) => a + (+d.h[i] > 1 ? b : 0), 0) / 100;
  if (D.back) { const { net } = D.back, { off, xy } = net; for (let i = 0; i < net.n; i++) { let s = 0; for (let j = off[i] + 1; j < off[i + 1]; j++) s += Math.hypot(xy[j * 2] - xy[j * 2 - 2], xy[j * 2 + 1] - xy[j * 2 - 1]); s /= 5280; all += s; if (net.how[i] > 1) none += s; } }
  $('#a-undated').textContent = D.back ? `About ${Math.round(none / all * 100)}% of the ${num(Math.round(all / 100) * 100)} miles have no date on file, mostly older main roads. They are still drawn, from a stand-in year:` : 'Many older main roads have no date on file. They are still drawn, from a stand-in year:';
  if (!D.back) return; let run = 0, low = 1, high = 0; const b = backMiles(); for (let y = 0; y <= 2024; y++) { run += D.main.add[y].reduce((p, q) => p + q, 0) + (b[y] || 0); const m = D.miles.get(y); if (y >= 1933 && m) { low = Math.min(low, run / m[3]); high = Math.max(high, run / m[3]); } }
  $('#a-close').textContent = `Added up, the roads drawn for any year since 1933 come to between ${Math.floor(low * 100)}% and ${Math.min(100, Math.round(high * 100))}% of the miles NCDOT published for that year. The count runs low in the middle decades, because roads that have since left the state system aren’t in today’s file.`;
}

$('#play').addEventListener('click', () => play(!S.playing));
$('#speed').addEventListener('click', () => { S.speed = { 1: 2, 2: 4, 4: .5, .5: 1 }[S.speed] || 1; $('#speed').textContent = { .5: '½×', 1: '1×', 2: '2×', 4: '4×' }[S.speed]; $('#speed').setAttribute('aria-label', `Speed, ${{ .5: 'half', 1: 'normal', 2: 'double', 4: 'four times' }[S.speed]}`); });
$('#zin').addEventListener('click', () => map.zoomBy(1.8)); $('#zout').addEventListener('click', () => map.zoomBy(1 / 1.8)); $('#whole').addEventListener('click', () => map.home(600));
$('#t-layers').addEventListener('click', () => panel('layers')); $('#t-dates').addEventListener('click', () => panel('dates')); $('#side > .x').addEventListener('click', () => panel(null));
$('#t-table').addEventListener('click', () => table()); $('#table .x').addEventListener('click', () => { table(false); $('#t-table').focus(); });
$$('#table .pick button').forEach(b => b.addEventListener('click', () => table(true, +b.dataset.c))); $('#tq').addEventListener('input', () => { TB.n = 150; rows(); }); $('#more').addEventListener('click', () => { TB.n += 300; rows(); });
$$('#table th button').forEach(b => b.addEventListener('click', () => { const s = b.dataset.s; if (TB.s === s) TB.up = !TB.up; else { TB.s = s; TB.up = s === 'r' || s === 'k' || s === 'd'; } rows(); }));
$('#t-compare').addEventListener('click', () => compare()); $('#t-about').addEventListener('click', () => $('#about').showModal()); $('#about .x').addEventListener('click', () => $('#about').close()); $('#about').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$('#card .x').addEventListener('click', () => { pick(null); $('#names').focus({ preventScroll: true }); });
{ const b = $('#split button'); b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); }); b.addEventListener('pointermove', e => { if (b.hasPointerCapture(e.pointerId)) { const r = $('#stage').getBoundingClientRect(); divide((e.clientX - r.left) / r.width); } }); b.addEventListener('keydown', e => { const s = { ArrowLeft: -.03, ArrowRight: .03 }[e.key]; if (s) { e.preventDefault(); divide(S.split + s); } }); }
{ const q = $('#q'); q.addEventListener('input', () => search(q.value)); q.addEventListener('focus', () => { if (q.value) { q.select(); search(q.value); } }); q.addEventListener('blur', () => setTimeout(() => { $('#hits').hidden = true; q.setAttribute('aria-expanded', false); }, 150)); q.addEventListener('keydown', e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mark = Math.max(0, Math.min(found.length - 1, mark + (e.key === 'ArrowDown' ? 1 : -1))); show(q.value.trim()); const li = $(`#h${mark}`); if (li) { q.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); } } else if (e.key === 'Enter') { e.preventDefault(); choose(Math.max(0, mark)); } else if (e.key === 'Escape') { q.value = ''; q.blur(); } }); $('#find').addEventListener('submit', e => e.preventDefault()); }
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#about').open) { if (!$('#table').hidden) table(false); else if ($('#side').classList.contains('open')) panel(null); else if (!$('#card').hidden) pick(null); } else if (e.key === ' ' && /^(BODY|CANVAS)$/.test(e.target.tagName)) { e.preventDefault(); play(!S.playing); } });
addEventListener('hashchange', () => { const y = open(location.hash); if (y) set(y); });
addEventListener('pointerdown', e => { if (S.playing && S.speed > 3 && S.speed < 4 && e.target.closest('#bar, #tools, #side')) play(false); }, true); // the opening run steps aside

start().catch(e => { console.error(e); busy('The map data did not load. Reload the page to try again.'); });
window.__map = { S, D, set, play, pick, get map() { return map; } }; // for the tests
