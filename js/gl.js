// Draws the roads, homes and bridges with WebGL 2. Every piece carries its year, so moving through time only changes one number.
// A browser that has 3D graphics turned off gets the same map from Flat, at the end of this file.
import { unpack } from './geo.js';

const STRIDE = 24, CHUNK = 2048;
const level = ft => ft > 1800 ? 'state' : ft > 420 ? 'far' : 'near'; // which level of detail, by feet per pixel

// A set of roads: their points, and the short straight pieces the graphics card draws, in three levels of detail.
// Lines come packed as text, or as points copied from another set.
export class Net {
  constructor({ lines, year, cls, how }) {
    const n = this.n = lines.length;
    let chars = 0;
    for (const s of lines) chars += s.length;
    const xy = new Float32Array(chars), off = this.off = new Uint32Array(n + 1);
    this.year = Uint16Array.from(year); this.cls = Uint8Array.from(cls); this.how = Uint8Array.from(how);
    this.box = new Float32Array(n * 4);
    let at = 0;
    for (let i = 0; i < n; i++) {
      const from = at;
      if (typeof lines[i] === 'string') at = unpack(lines[i], 20, xy, at); else { xy.set(lines[i], at); at += lines[i].length; }
      off[i + 1] = at / 2;
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let j = from; j < at; j += 2) { const x = xy[j], y = xy[j + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      this.box.set([x0, y0, x1, y1], i * 4);
    }
    this.xy = xy.slice(0, at);
    this.near = this.#pieces(0);
    this.far = this.#pieces(1100);
    this.state = this.#pieces(4500);
  }

  // skip points closer than `gap` feet to the last one kept; the ends always stay
  #pieces(gap) {
    const { n, off, xy, year, cls, how } = this, max = off[n], buf = new ArrayBuffer(max * STRIDE);
    const f = new Float32Array(buf), h = new Uint16Array(buf), b = new Uint8Array(buf), road = new Uint32Array(max), g2 = gap * gap;
    let k = 0;
    for (let i = 0; i < n; i++) {
      const s = off[i], e = off[i + 1] - 1;
      let whole = 0, done = 0, px = xy[s * 2], py = xy[s * 2 + 1];
      for (let j = s + 1; j <= e; j++) whole += Math.hypot(xy[j * 2] - xy[j * 2 - 2], xy[j * 2 + 1] - xy[j * 2 - 1]);
      let run = 0;
      for (let j = s + 1; j <= e; j++) {
        const x = xy[j * 2], y = xy[j * 2 + 1];
        run += Math.hypot(x - xy[j * 2 - 2], y - xy[j * 2 - 1]);
        if (j < e && (x - px) ** 2 + (y - py) ** 2 < g2) continue;
        const o = k * 6, o2 = k * 12, o4 = k * 24;
        f[o] = px; f[o + 1] = py; f[o + 2] = x; f[o + 3] = y;
        h[o2 + 8] = year[i]; b[o4 + 18] = Math.round(done / whole * 255); b[o4 + 19] = Math.round(run / whole * 255);
        b[o4 + 20] = cls[i]; b[o4 + 21] = how[i];
        road[k++] = i; done = run; px = x; py = y;
      }
    }
    const boxes = [];
    for (let c = 0; c < k; c += CHUNK) {
      let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let j = c; j < Math.min(k, c + CHUNK); j++) { const o = j * 6; x0 = Math.min(x0, f[o], f[o + 2]); x1 = Math.max(x1, f[o], f[o + 2]); y0 = Math.min(y0, f[o + 1], f[o + 3]); y1 = Math.max(y1, f[o + 1], f[o + 3]); }
      boxes.push([x0, y0, x1, y1]);
    }
    const bytes = buf.slice(0, k * STRIDE);
    return { n: k, f: new Float32Array(bytes), bytes, road: gap ? null : road.slice(0, k), boxes };
  }

  // every road within reach of a spot, nearest first: [{ i, d, x, y }], with the closest point on it
  within(x, y, reach, ok) {
    const { f, road, boxes, n } = this.near, best = new Map();
    boxes.forEach((b, c) => {
      if (x < b[0] - reach || x > b[2] + reach || y < b[1] - reach || y > b[3] + reach) return;
      for (let j = c * CHUNK, end = Math.min(n, j + CHUNK); j < end; j++) {
        const o = j * 6, ax = f[o], ay = f[o + 1], dx = f[o + 2] - ax, dy = f[o + 3] - ay, u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
        const px = ax + u * dx, py = ay + u * dy, d = Math.hypot(px - x, py - y), i = road[j], was = best.get(i);
        if (d < reach && (was ? d < was.d : ok(i))) best.set(i, { i, d, x: px, y: py });
      }
    });
    return [...best.values()].sort((a, b) => a.d - b.d);
  }

  points(i) { return this.xy.subarray(this.off[i] * 2, this.off[i + 1] * 2); }
}

const ROAD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_seg; layout(location=1) in float a_year; layout(location=2) in vec2 a_t; layout(location=3) in vec2 a_kind;
uniform vec2 u_cam, u_size; uniform float u_k, u_time, u_wide, u_dated, u_grow, u_dpr; uniform float u_w[5]; uniform vec4 u_c[5]; uniform vec4 u_new, u_edge;
out vec2 v_p; flat out float v_len; flat out float v_w; flat out float v_go; flat out vec2 v_tt; flat out vec4 v_col;
void main() {
  float age = u_time - a_year; int c = int(a_kind.x);
  vec4 col = u_c[c];
  if (age <= 0. || col.a == 0. || (u_dated > .5 && a_kind.y > 1.5)) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec2 a = (a_seg.xy - u_cam) * u_k, b = (a_seg.zw - u_cam) * u_k, d = b - a;
  float len = length(d); vec2 dir = len > 1e-4 ? d / len : vec2(1., 0.), nor = vec2(-dir.y, dir.x);
  float fresh = u_new.a < .5 ? 0. : 1. - smoothstep(5., 5.5, age);
  float w = u_w[c] * .5 * (1. + .35 * fresh) + u_wide, ext = w + .5 / u_dpr;
  float side = (gl_VertexID & 1) == 0 ? -1. : 1.; bool end = gl_VertexID > 1;
  vec2 p = (end ? b + dir * ext : a - dir * ext) + nor * side * ext;
  v_p = vec2(end ? len + ext : -ext, side * ext); v_len = len; v_w = w; v_tt = a_t;
  v_go = u_grow > .5 ? min(age, 1.) : 1.;
  v_col = u_wide > 0. ? u_edge : vec4(mix(col.rgb, u_new.rgb, fresh), mix(col.a, max(col.a, .9), fresh));
  gl_Position = vec4(p / (u_size * .5), 0., 1.);
}`;
const ROAD_FS = `#version 300 es
precision highp float;
in vec2 v_p; flat in float v_len; flat in float v_w; flat in float v_go; flat in vec2 v_tt; flat in vec4 v_col; uniform float u_dpr; out vec4 o;
void main() {
  float x = clamp(v_p.x, 0., v_len), d = length(vec2(v_p.x - x, v_p.y));
  if (v_go < 1. && mix(v_tt.x, v_tt.y, v_len > 0. ? x / v_len : 0.) > v_go) discard;
  float soft = .5 / u_dpr, a = clamp((v_w + soft - d) / (2. * soft), 0., 1.) * min(1., v_w * 2. * u_dpr);
  if (a <= .004) discard;
  o = vec4(v_col.rgb, 1.) * v_col.a * a;
}`;
const DOT_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 a_at; layout(location=1) in float a_year;
uniform vec2 u_cam, u_size; uniform float u_k, u_time, u_px, u_dpr; uniform vec4 u_col, u_new;
flat out vec4 v_col; flat out float v_px;
void main() {
  float age = u_time - a_year;
  if (age <= 0.) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 1.; return; }
  float fresh = 1. - smoothstep(5., 5.5, age); vec2 p = (a_at - u_cam) * u_k;
  gl_Position = vec4(p / (u_size * .5), 0., 1.); v_px = u_px * u_dpr * (1. + .5 * fresh); gl_PointSize = v_px + 1.; v_col = mix(u_col, u_new, fresh);
}`;
const DOT_FS = `#version 300 es
precision highp float;
flat in vec4 v_col; flat in float v_px; uniform float u_square; out vec4 o;
void main() {
  vec2 q = (gl_PointCoord - .5) * (v_px + 1.);
  float d = u_square > .5 ? max(abs(q.x), abs(q.y)) : length(q), a = clamp(v_px * .5 + .5 - d, 0., 1.);
  if (a <= 0.) discard;
  float rim = u_square > .5 && v_px > 6. ? step(v_px * .5 - 1.6, d) : 0.;
  o = vec4(mix(v_col.rgb, vec3(1.), rim), 1.) * v_col.a * a;
}`;

const fit = (o, w, h, dpr) => { const c = o.canvas, W = Math.round(w * dpr), H = Math.round(h * dpr); if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } o.w = w; o.h = h; o.dpr = dpr; };

export class Painter {
  constructor(canvas) {
    this.canvas = canvas; this.nets = new Map(); this.dots = new Map();
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.gl = null; });
    canvas.addEventListener('webglcontextrestored', () => { this.start(); this.nets.forEach((v, k) => this.addNet(k, v.net)); this.dots.forEach((v, k) => this.addDots(k, v.xy, v.year)); this.onback?.(); });
    this.start();
  }

  start() {
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
    if (!gl) return;
    const make = (vs, fs) => {
      const p = gl.createProgram();
      for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
      const u = {};
      for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const a = gl.getActiveUniform(p, i), n = a.name.replace('[0]', ''); u[n] = gl.getUniformLocation(p, a.name); }
      return { p, u };
    };
    this.road = make(ROAD_VS, ROAD_FS); this.dot = make(DOT_VS, DOT_FS);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  addNet(key, net) {
    const gl = this.gl, lod = d => {
      const buf = gl.createBuffer(), vao = gl.createVertexArray();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, d.bytes, gl.STATIC_DRAW);
      for (let i = 0; i < 4; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); }
      return { buf, vao, n: d.n, boxes: d.boxes };
    };
    if (gl) this.nets.set(key, { net, near: lod(net.near), far: lod(net.far), state: lod(net.state) });
  }

  dropNet(key) { const N = this.nets.get(key), gl = this.gl; this.nets.delete(key); if (N && gl) for (const d of [N.near, N.far, N.state]) { gl.deleteBuffer(d.buf); gl.deleteVertexArray(d.vao); } }

  addDots(key, xy, year) {
    const gl = this.gl; if (!gl) return;
    const n = year.length, buf = new ArrayBuffer(n * 12), f = new Float32Array(buf), h = new Uint16Array(buf);
    for (let i = 0; i < n; i++) { f[i * 3] = xy[i * 2]; f[i * 3 + 1] = xy[i * 2 + 1]; h[i * 6 + 4] = year[i]; }
    const b = gl.createBuffer(), vao = gl.createVertexArray();
    gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.UNSIGNED_SHORT, false, 12, 8);
    this.dots.set(key, { xy, year, vao, n });
  }

  size(w, h, dpr) { fit(this, w, h, dpr); }
  clear() { const gl = this.gl; if (!gl) return; gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  // draw only between two x positions, for the side by side view
  slice(x0, x1) { const gl = this.gl; if (!gl) return; if (x0 <= 0 && x1 >= this.w) return gl.disable(gl.SCISSOR_TEST); gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.round(x0 * this.dpr), 0, Math.max(0, Math.round((x1 - x0) * this.dpr)), this.canvas.height); }

  #common(u, cam, time) {
    const gl = this.gl;
    gl.uniform2f(u.u_cam, cam.x, cam.y); gl.uniform2f(u.u_size, this.w, this.h); gl.uniform1f(u.u_k, cam.k); gl.uniform1f(u.u_time, time); gl.uniform1f(u.u_dpr, this.dpr);
  }

  // style: { w: [5 widths], c: [5 colors], fresh, edge, dated, grow }, one entry each for I, US, NC, paved SR and unpaved SR.
  // wide > 0 draws a halo that much wider than the road, in the edge color; a see-through `fresh` leaves new roads in their usual color
  roads(cam, time, key, style, wide = 0) {
    const gl = this.gl, N = this.nets.get(key); if (!gl || !N) return;
    const { p, u } = this.road, d = N[level(1 / cam.k)];
    gl.useProgram(p); this.#common(u, cam, time);
    gl.uniform1fv(u.u_w, style.w); gl.uniform4fv(u.u_c, style.c.flat()); gl.uniform4fv(u.u_new, style.fresh); gl.uniform4fv(u.u_edge, style.edge);
    gl.uniform1f(u.u_wide, wide); gl.uniform1f(u.u_dated, style.dated ? 1 : 0); gl.uniform1f(u.u_grow, style.grow ? 1 : 0);
    gl.bindVertexArray(d.vao); gl.bindBuffer(gl.ARRAY_BUFFER, d.buf);
    const hw = this.w / 2 / cam.k + 200, hh = this.h / 2 / cam.k + 200, see = b => b[2] > cam.x - hw && b[0] < cam.x + hw && b[3] > cam.y - hh && b[1] < cam.y + hh;
    for (let c = 0; c < d.boxes.length;) {
      if (!see(d.boxes[c])) { c++; continue; }
      const from = c; while (c < d.boxes.length && see(d.boxes[c])) c++;
      const at = from * CHUNK * STRIDE;
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, STRIDE, at); gl.vertexAttribPointer(1, 1, gl.UNSIGNED_SHORT, false, STRIDE, at + 16);
      gl.vertexAttribPointer(2, 2, gl.UNSIGNED_BYTE, true, STRIDE, at + 18); gl.vertexAttribPointer(3, 2, gl.UNSIGNED_BYTE, false, STRIDE, at + 20);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.min(d.n, c * CHUNK) - from * CHUNK);
    }
  }

  points(cam, time, key, { px, col, fresh, square }) {
    const gl = this.gl, D = this.dots.get(key); if (!gl || !D) return;
    const { p, u } = this.dot;
    gl.useProgram(p); this.#common(u, cam, time);
    gl.uniform1f(u.u_px, px); gl.uniform4fv(u.u_col, col); gl.uniform4fv(u.u_new, fresh); gl.uniform1f(u.u_square, square ? 1 : 0);
    gl.bindVertexArray(D.vao); gl.drawArrays(gl.POINTS, 0, D.n);
  }
}

// The same roads and points on a plain canvas, for a browser with no WebGL 2. Slower, and roads appear whole instead of growing.
const css = ([r, g, b, a]) => `rgba(${r * 255},${g * 255},${b * 255},${a})`, NEW = 5.25;
export class Flat {
  constructor(canvas) { this.canvas = canvas; this.pen = canvas.getContext('2d'); this.nets = new Map(); this.dots = new Map(); this.from = 0; this.to = 1e9; }
  addNet(key, net) { this.nets.set(key, net); }
  dropNet(key) { this.nets.delete(key); }
  addDots(key, xy, year) { this.dots.set(key, { xy, year, n: year.length }); }
  size(w, h, dpr) { fit(this, w, h, dpr); }
  clear() { this.pen.setTransform(1, 0, 0, 1, 0, 0); this.pen.clearRect(0, 0, this.canvas.width, this.canvas.height); }
  slice(x0, x1) { this.from = x0; this.to = x1; }
  #start() { const x = this.pen, d = this.dpr; x.save(); x.setTransform(d, 0, 0, d, 0, 0); x.beginPath(); x.rect(this.from, 0, this.to - this.from, this.h); x.clip(); return x; }

  roads(cam, time, key, style, wide = 0) {
    const net = this.nets.get(key); if (!net) return;
    const { f, bytes, boxes, n } = net[level(1 / cam.k)], h = new Uint16Array(bytes), b = new Uint8Array(bytes), { k } = cam, ox = this.w / 2 - cam.x * k, oy = this.h / 2 + cam.y * k;
    const hw = this.w / 2 / k + 200, hh = this.h / 2 / k + 200, paths = [];
    boxes.forEach((q, c) => {
      if (q[2] < cam.x - hw || q[0] > cam.x + hw || q[3] < cam.y - hh || q[1] > cam.y + hh) return;
      for (let j = c * CHUNK, end = Math.min(n, j + CHUNK); j < end; j++) {
        const age = time - h[j * 12 + 8], kind = b[j * 24 + 20], o = j * 6;
        if (age <= 0 || !style.c[kind][3] || (style.dated && b[j * 24 + 21] > 1)) continue;
        const path = paths[kind * 2 + (age < NEW && style.fresh[3] >= .5)] ||= new Path2D();
        path.moveTo(f[o] * k + ox, oy - f[o + 1] * k); path.lineTo(f[o + 2] * k + ox, oy - f[o + 3] * k);
      }
    });
    const x = this.#start();
    for (let i = 4; i >= 0; i--) for (const now of [0, 1]) { // Interstates go on top
      const path = paths[i * 2 + now]; if (!path) continue;
      x.lineWidth = style.w[i] * (1 + .35 * now) + wide * 2; x.lineCap = x.lineWidth > 1.5 ? 'round' : 'butt';
      x.strokeStyle = css(wide ? style.edge : now ? style.fresh : style.c[i]); x.stroke(path);
    }
    x.restore();
  }

  points(cam, time, key, { px, col, fresh, square }) {
    const D = this.dots.get(key); if (!D) return;
    const x = this.#start(), { k } = cam, ox = this.w / 2 - cam.x * k, oy = this.h / 2 + cam.y * k;
    x.strokeStyle = '#fff'; x.lineWidth = 1.6;
    for (const now of [0, 1]) {
      const s = px * (1 + .5 * now), r = s / 2; x.fillStyle = css(now ? fresh : col);
      for (let i = 0; i < D.n; i++) {
        const age = time - D.year[i]; if (age <= 0 || +(age < NEW) !== now) continue;
        const X = D.xy[i * 2] * k + ox, Y = oy - D.xy[i * 2 + 1] * k; if (X < -s || X > this.w + s || Y < -s || Y > this.h + s) continue;
        x.fillRect(X - r, Y - r, s, s); if (square && s > 6) x.strokeRect(X - r + .8, Y - r + .8, s - 1.6, s - 1.6);
      }
    }
    x.restore();
  }
}
