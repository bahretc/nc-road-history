// The old government maps under “Before”. Each scan stays in the U.S. Geological Survey’s public file store. The page reads it from there a small square at a time
// and lays it on the state plane grid. A file is a tiled GeoTIFF: small JPEG squares, with smaller copies of the whole map inside for looking from farther out.
import { work } from './core.js';

export const STORE = { url: 'https://prd-tnm.s3.amazonaws.com/StagedProducts/Maps/HistoricalTopo/GeoTIFF/' };
const HEAD = 32768, AT_ONCE = 6;

// where a pixel of a scan lies: a small polynomial in thousands of pixels, worked out beforehand and lined up on today's roads
const place = (c, u, v) => { const a = u / 1000, b = v / 1000; let s = c[0] + c[1] * a + c[2] * b + c[3] * a * a + c[4] * a * b + c[5] * b * b; if (c.length > 6) s += c[6] * a ** 3 + c[7] * a * a * b + c[8] * a * b * b + c[9] * b ** 3; return s; };
export function sheet([path, year, revised, scale, w, h, X, Y, cut], i) {
  const at = (u, v) => [place(X, u, v), place(Y, u, v)], ring = []; for (let k = 0; k < cut.length; k += 2) ring.push(at(cut[k], cut[k + 1]));
  const xs = ring.map(p => p[0]), ys = ring.map(p => p[1]);
  const find = (x, y) => { let u = w / 2, v = h / 2; for (let n = 0; n < 5; n++) { const [px, py] = at(u, v), [ax, ay] = at(u + 100, v), [bx, by] = at(u, v + 100), a = (ax - px) / 100, b = (bx - px) / 100, c = (ay - py) / 100, d = (by - py) / 100, det = a * d - b * c; u += ((x - px) * d - (y - py) * b) / det; v += ((y - py) * a - (x - px) * c) / det; } return [u, v]; };
  return { i, path, year, revised, scale: scale * 500, w, h, at, find, ring, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], foot: Math.hypot(X[1], Y[1]) / 1000 }; // foot: feet to a pixel
}

export function scans(changed, most) { // most: how many million pixels to hold on to
  const heads = new Map(), squares = new Map(), busy = new Map(), failed = new Map(); let wanted = [], turn = 0, later = 0, held = 0; const stats = { asked: 0, bytes: 0, lost: 0, showing: 0, missing: 0 };
  const fetchPart = async (path, a, b, stop) => { // one read, dropped if it goes quiet for 10 seconds
    let quiet = setTimeout(() => stop.abort(), 10000); stats.asked++;
    try { const r = await fetch(STORE.url + path.split('/').map(encodeURIComponent).join('/'), { headers: { Range: `bytes=${a}-${b}` }, signal: stop.signal, referrerPolicy: 'no-referrer', credentials: 'omit' }); if (r.status !== 206) throw Error(`${r.status}`); const d = new Uint8Array(await r.arrayBuffer()); stats.bytes += d.length; return d; } finally { clearTimeout(quiet); }
  };
  function levels(b) { // the tables at the front of the file: how big each copy is and where its squares are
    const v = new DataView(b.buffer, b.byteOffset, b.byteLength), out = []; if (v.getUint16(0) !== 0x4949 || v.getUint16(2, true) !== 42) throw Error('not a map file');
    for (let off = v.getUint32(4, true); off;) {
      const n = v.getUint16(off, true), t = {}; for (let i = 0; i < n; i++) { const p = off + 2 + 12 * i, ty = v.getUint16(p + 2, true), ct = v.getUint32(p + 4, true), z = { 3: 2, 4: 4 }[ty] || 1; t[v.getUint16(p, true)] = [ty, ct, z * ct > 4 ? v.getUint32(p + 8, true) : p + 8]; }
      const list = k => { const [ty, ct, o] = t[k]; return Array.from({ length: ct }, (_, i) => ty === 3 ? v.getUint16(o + 2 * i, true) : v.getUint32(o + 4 * i, true)); };
      if (!t[254] || !(list(254)[0] & 4)) out.push({ w: list(256)[0], h: list(257)[0], side: list(322)[0], off: list(324), len: list(325), tables: b.slice(t[347][2], t[347][2] + t[347][1] - 2) });
      off = v.getUint32(off + 2 + 12 * n, true);
    }
    out.forEach(l => { l.s = out[0].w / l.w; l.nx = Math.ceil(l.w / l.side); l.ny = Math.ceil(l.h / l.side); }); return out;
  }
  const spare = key => { const f = failed.get(key); return !f || (f.n < 5 && performance.now() > f.until); };
  const slip = (key, e) => { if (e?.name === 'AbortError' && !busy.get(key)?.late) return; stats.lost++; const n = (failed.get(key)?.n || 0) + 1; failed.set(key, { n, until: performance.now() + 500 * 2 ** n }); clearTimeout(later); later = setTimeout(pump, 600 * 2 ** n); };

  function pump() { // start the most wanted reads that are not under way, and drop the ones nobody wants any more
    const by = new Map(wanted.map(j => [j.key, j])), need = by; for (const [k, j] of busy) if (!need.has(k) && !j.keys?.some(q => need.has(q))) { j.stop.abort(); busy.delete(k); }
    for (const j of wanted) {
      if (busy.size >= AT_ONCE) return; if (busy.has(j.key) || j.taken || !spare(j.key)) continue; const stop = new AbortController();
      if (j.head) { busy.set(j.key, { stop }); fetchPart(j.sheet.path, 0, HEAD - 1, stop).then(b => { heads.set(j.sheet.i, levels(b)); failed.delete(j.key); }).catch(e => slip(j.key, e)).finally(() => { busy.delete(j.key); changed(); }); continue; }
      // squares side by side sit side by side in the file too, so one read brings a whole row of them
      const l = heads.get(j.sheet.i)[j.k], at = c => l.off[j.r * l.nx + c], size = c => l.len[j.r * l.nx + c], row = [j], has = c => { const q = by.get(`${j.sheet.i}|${j.k}|${j.r}|${c}`); return q && !q.taken && !squares.has(q.key) ? q : null; };
      for (const way of [-1, 1]) for (let c = j.c + way, q; row.length < 26 && (q = has(c)) && Math.abs(at(Math.max(c, c - way)) - at(Math.min(c, c - way)) - size(Math.min(c, c - way))) < 4096; c += way) way > 0 ? row.push(q) : row.unshift(q);
      const a = at(row[0].c), b = at(row.at(-1).c) + size(row.at(-1).c) - 1; row.forEach(q => { q.taken = true; }); busy.set(j.key, { stop, keys: row.map(q => q.key) });
      fetchPart(j.sheet.path, a, b, stop).then(d => work('squares', l.tables, row.map(q => d.slice(at(q.c) - a, at(q.c) - a + size(q.c))), l.s)).then(ims => { ims.forEach((im, n) => { const q = row[n]; if (!im || squares.has(q.key)) return; squares.set(q.key, { im, at: turn, px: l.side * l.side / 1e6 }); held += l.side * l.side / 1e6; failed.delete(q.key); }); }).catch(e => row.forEach(q => slip(q.key, e))).finally(() => { busy.delete(j.key); changed(); });
    }
  }
  function trim() { if (held <= most) return; for (const [k, q] of [...squares].sort((a, b) => a[1].at - b[1].at)) { if (held <= most * .85 || q.at >= turn) return; q.im.close?.(); squares.delete(k); held -= q.px; } }

  // draw some sheets, each cut to its own piece of the map: list = [{ sheet, path }], view = { x, y, k, d, ox, oy, box }: middle and scale of the map, canvas pixels to a pixel, middle in pixels, and the box in view in feet
  function draw(L, list, view, ahead = null) {
    turn++; const jobs = []; let missing = 0, showing = 0;
    const range = (s, l, box) => { const [bx0, by0, bx1, by1] = [Math.max(box[0], s.box[0]), Math.max(box[1], s.box[1]), Math.min(box[2], s.box[2]), Math.min(box[3], s.box[3])]; if (bx0 >= bx1 || by0 >= by1) return null;
      const q = [s.find(bx0, by0), s.find(bx1, by0), s.find(bx0, by1), s.find(bx1, by1)], f = l.s * l.side, lim = (v, a, b) => Math.max(a, Math.min(b, v)), us = q.map(p => p[0]), vs = q.map(p => p[1]); return [lim(Math.floor(Math.min(...us) / f), 0, l.nx - 1), lim(Math.floor(Math.max(...us) / f), 0, l.nx - 1), lim(Math.floor(Math.min(...vs) / f), 0, l.ny - 1), lim(Math.floor(Math.max(...vs) / f), 0, l.ny - 1)]; };
    const each = (s, k, l, box, f) => { const q = range(s, l, box); if (q) for (let r = q[2]; r <= q[3]; r++) for (let c = q[0]; c <= q[1]; c++) f(r, c, `${s.i}|${k}|${r}|${c}`); };
    const dot = (x, y) => [(view.ox + (x - view.x) * view.k) * view.d, (view.oy - (y - view.y) * view.k) * view.d];
    const ask = (s, box, rank, near) => { // what is still to be read for a sheet
      const ls = heads.get(s.i); if (!ls) { jobs.push({ head: true, sheet: s, key: `${s.i}`, rank }); return null; } let k = 0; while (k + 1 < ls.length && s.foot * ls[k + 1].s <= 1.25 / (view.k * view.d)) k++;
      each(s, k, ls[k], box, (r, c, key) => { if (squares.has(key)) { squares.get(key).at = turn; return; } const f = ls[k].side * ls[k].s, m = s.at((c + .5) * f, (r + .5) * f); jobs.push({ sheet: s, k, r, c, key, rank: rank + Math.hypot(m[0] - near[0], m[1] - near[1]) * view.k / 1000 }); }); return k;
    };
    list.forEach(({ sheet: s, path, box, rank = 1 }) => {
      const b = [Math.max(view.box[0], box[0]), Math.max(view.box[1], box[1]), Math.min(view.box[2], box[2]), Math.min(view.box[3], box[3])]; if (b[0] >= b[2] || b[1] >= b[3]) return;
      const before = jobs.length, k = ask(s, b, rank, [view.x, view.y]); showing++; if (jobs.length > before) missing++; if (k === null) return;
      L.save(); L.setTransform(1, 0, 0, 1, 0, 0); L.beginPath(); s.ring.forEach((p, i) => L[i ? 'lineTo' : 'moveTo'](...dot(...p))); L.closePath(); L.clip(); if (path) { L.beginPath(); path(L, dot); L.clip(); }
      const ls = heads.get(s.i), order = jobs.length === before ? [k] : [...ls.keys()].reverse().filter(n => n > k).concat(k ? [k - 1, k] : [k]); // other copies already here fill in until the right squares come
      for (const n of order) each(s, n, ls[n], b, (r, c, key) => {
        const q = squares.get(key); if (!q) return; q.at = turn; const e = ls[n].side, f = e * ls[n].s, o = dot(...s.at(c * f, r * f)), x = dot(...s.at((c + 1) * f, r * f)), y = dot(...s.at(c * f, (r + 1) * f));
        L.setTransform((x[0] - o[0]) / e, (x[1] - o[1]) / e, (y[0] - o[0]) / e, (y[1] - o[1]) / e, o[0], o[1]); L.drawImage(q.im, -.25, -.25, e + .5, e + .5);
      });
      L.restore();
    });
    if (ahead) for (const { sheet: s, box } of ahead.list) { const b = [Math.max(ahead.box[0], box[0]), Math.max(ahead.box[1], box[1]), Math.min(ahead.box[2], box[2]), Math.min(ahead.box[3], box[3])]; if (b[0] < b[2] && b[1] < b[3]) ask(s, b, 50, [view.x, view.y]); } // for a map on the move, what comes next
    const seen = new Set(); wanted = jobs.filter(j => !seen.has(j.key) && seen.add(j.key)).sort((a, b) => a.rank - b.rank || a.r - b.r || a.c - b.c); stats.missing = missing; stats.showing = showing; stats.given = wanted.filter(j => (failed.get(j.key)?.n || 0) > 4).length; pump(); trim();
  }
  function stop() { wanted = []; pump(); clearTimeout(later); for (const q of squares.values()) q.im.close?.(); squares.clear(); failed.clear(); held = 0; }
  return { draw, stop, stats };
}
