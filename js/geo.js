// World coordinates are NAD83 / North Carolina state plane in US survey feet (EPSG:2264), the grid NCDOT works in.
// Lambert conformal conic, GRS80 ellipsoid, standard parallels 34°20' and 36°10', origin 33°45' N 79° W, false easting 2,000,000 ft.
const RAD = Math.PI / 180, FT = 1200 / 3937, A = 6378137, F = 1 / 298.257222101, E = Math.sqrt(F * (2 - F));
const P0 = 33.75 * RAD, P1 = (34 + 20 / 60) * RAD, P2 = (36 + 10 / 60) * RAD, L0 = -79 * RAD, X0 = 609601.2192024384;
const m = p => Math.cos(p) / Math.sqrt(1 - (E * Math.sin(p)) ** 2);
const t = p => Math.tan(Math.PI / 4 - p / 2) / ((1 - E * Math.sin(p)) / (1 + E * Math.sin(p))) ** (E / 2);
const N = Math.log(m(P1) / m(P2)) / Math.log(t(P1) / t(P2)), G = m(P1) / (N * t(P1) ** N), R0 = A * G * t(P0) ** N;

export function toPlane(lon, lat) {
  const r = A * G * t(lat * RAD) ** N, a = N * (lon * RAD - L0);
  return [(X0 + r * Math.sin(a)) / FT, (R0 - r * Math.cos(a)) / FT];
}

export function toLonLat(x, y) {
  const dx = x * FT - X0, dy = R0 - y * FT, r = Math.hypot(dx, dy), k = (r / (A * G)) ** (1 / N);
  let p = Math.PI / 2 - 2 * Math.atan(k);
  for (let i = 0; i < 6; i++) p = Math.PI / 2 - 2 * Math.atan(k * ((1 - E * Math.sin(p)) / (1 + E * Math.sin(p))) ** (E / 2));
  return [(L0 + Math.atan2(dx, dy) / N) / RAD, p / RAD];
}

// Lines come packed as text (see pipeline/common.py): each point is the step from the last one, in units of q feet.
export function unpack(s, q, out = [], at = 0) {
  let x = 0, y = 0, i = 0;
  const n = s.length;
  while (i < n) {
    let v = 0, sh = 0, c;
    do { c = s.charCodeAt(i++) - 63; v |= (c & 31) << sh; sh += 5; } while (c > 31);
    x += v & 1 ? ~(v >> 1) : v >> 1;
    v = sh = 0;
    do { c = s.charCodeAt(i++) - 63; v |= (c & 31) << sh; sh += 5; } while (c > 31);
    y += v & 1 ? ~(v >> 1) : v >> 1;
    out[at++] = x * q; out[at++] = y * q;
  }
  return at;
}

// a column of whole numbers packed the same way
export function ints(s) {
  let n = 0; for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) < 95) n++;
  const out = new Int32Array(n);
  for (let i = 0, k = 0; k < n; k++) { let v = 0, sh = 0, c; do { c = s.charCodeAt(i++) - 63; v |= (c & 31) << sh; sh += 5; } while (c > 31); out[k] = v & 1 ? ~(v >> 1) : v >> 1; }
  return out;
}

export const line = (s, q = 20) => { const a = []; unpack(s, q, a); return a; };
export const unstep = a => { let v = 0; return a.map(d => v += d); };

export function pathOf(lines, close, path = new Path2D()) {
  for (const a of lines) {
    path.moveTo(a[0], a[1]);
    for (let i = 2; i < a.length; i += 2) path.lineTo(a[i], a[i + 1]);
    if (close) path.closePath();
  }
  return path;
}
