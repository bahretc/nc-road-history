// Draws the roads, homes and bridges with WebGL 2. Every piece carries its year, and the year it was gone again if it was, so moving through time only changes one number.
// A browser that has 3D graphics turned off gets the same map from Flat, at the end of this file.
import { STRIDE, CHUNK } from './net.js';

const at = (levels, ft) => levels.findLast(d => ft >= d.from) || levels[0]; // which level of detail, by feet to a pixel

const ROAD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 a_seg; layout(location=1) in float a_year; layout(location=2) in vec2 a_t; layout(location=3) in vec2 a_kind; layout(location=4) in float a_until;
uniform vec2 u_cam, u_size; uniform float u_k, u_time, u_wide, u_dated, u_grow, u_dpr, u_span, u_only, u_past; uniform float u_w[5]; uniform vec4 u_c[5]; uniform vec4 u_new, u_edge;
out vec2 v_p; flat out float v_len; flat out float v_w; flat out float v_go; flat out vec2 v_tt; flat out vec4 v_col;
void main() {
  float age = u_time - a_year, left = a_until > .5 ? a_until + 1. - u_time : 9.; int c = int(a_kind.x);
  vec4 col = u_c[c];
  if (age <= 0. || (u_past > .5 ? left > 0. : left <= 0.) || col.a == 0. || (u_dated > .5 && a_kind.y > 1.5)) { gl_Position = vec4(2., 2., 2., 1.); return; }
  vec2 a = (a_seg.xy - u_cam) * u_k, b = (a_seg.zw - u_cam) * u_k, d = b - a;
  float len = length(d); vec2 dir = len > 1e-4 ? d / len : vec2(1., 0.), nor = vec2(-dir.y, dir.x);
  float fresh = u_new.a < .5 ? 0. : 1. - smoothstep(u_span, u_span + .5, age);
  if (u_only > .5 && fresh < .5) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float w = u_w[c] * .5 * (1. + .35 * fresh) + u_wide, ext = w + .5 / u_dpr;
  float side = (gl_VertexID & 1) == 0 ? -1. : 1.; bool end = gl_VertexID > 1;
  vec2 p = (end ? b + dir * ext : a - dir * ext) + nor * side * ext;
  v_p = vec2(end ? len + ext : -ext, side * ext); v_len = len; v_w = w; v_tt = a_t;
  v_go = u_grow > .5 && u_past < .5 ? min(min(age, 1.), left) : 1.;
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
uniform vec2 u_cam, u_size; uniform float u_k, u_time, u_px, u_dpr, u_span, u_only; uniform vec4 u_col, u_new;
flat out vec4 v_col; flat out float v_px;
void main() {
  float age = u_time - a_year;
  if (age <= 0.) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 1.; return; }
  float fresh = 1. - smoothstep(u_span, u_span + .5, age); if (u_only > .5 && fresh < .5) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 1.; return; } vec2 p = (a_at - u_cam) * u_k;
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
    canvas.addEventListener('webglcontextrestored', () => { this.start(); const nets = [...this.nets], dots = [...this.dots]; this.nets.clear(); nets.forEach(([k, v]) => this.addNet(k, v.net)); dots.forEach(([k, v]) => this.addDots(k, v.xy, v.year)); this.onback?.(); });
    this.start();
  }

  start() {
    const gl = this.gl = this.canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'high-performance' });
    if (!gl) return;
    const make = (vs, fs) => { // started here and picked up in ready(), so the page never waits for the graphics chip
      const p = gl.createProgram(), parts = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); return s; });
      gl.linkProgram(p); return { p, u: null, parts };
    };
    this.road = make(ROAD_VS, ROAD_FS); this.dot = make(DOT_VS, DOT_FS); this.soon = gl.getExtension('KHR_parallel_shader_compile');
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  }

  // whether the drawing programs are built yet; until then the caller asks again on the next frame
  ready() {
    const gl = this.gl; if (!gl) return true; if (this.dot.u) return true;
    for (const d of [this.road, this.dot]) {
      if (d.u) continue; if (this.soon && !gl.getProgramParameter(d.p, this.soon.COMPLETION_STATUS_KHR)) return false;
      if (!gl.getProgramParameter(d.p, gl.LINK_STATUS)) throw Error(d.parts.map(s => gl.getShaderInfoLog(s)).join() || gl.getProgramInfoLog(d.p));
      d.u = {}; for (let i = 0; i < gl.getProgramParameter(d.p, gl.ACTIVE_UNIFORMS); i++) { const a = gl.getActiveUniform(d.p, i); d.u[a.name.replace('[0]', '')] = gl.getUniformLocation(d.p, a.name); }
    }
    return true;
  }

  addNet(key, net) {
    const gl = this.gl, lod = d => {
      const buf = gl.createBuffer(), vao = gl.createVertexArray();
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, d.bytes, gl.STATIC_DRAW);
      for (let i = 0; i < 5; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribDivisor(i, 1); }
      return { from: d.from, buf, vao, n: d.n, boxes: d.boxes };
    };
    this.dropNet(key); if (gl) this.nets.set(key, { net, levels: net.levels.map(lod) });
  }

  dropNet(key) { const N = this.nets.get(key), gl = this.gl; this.nets.delete(key); if (N && gl) for (const d of N.levels) { gl.deleteBuffer(d.buf); gl.deleteVertexArray(d.vao); } }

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

  dropDots(key) { const D = this.dots.get(key); this.dots.delete(key); if (D && this.gl) this.gl.deleteVertexArray(D.vao); }

  size(w, h, dpr) { fit(this, w, h, dpr); }
  clear() { const gl = this.gl; if (!gl) return; gl.viewport(0, 0, this.canvas.width, this.canvas.height); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
  // draw only between two x positions, for the side by side view
  slice(x0, x1) { const gl = this.gl; if (!gl) return; if (x0 <= 0 && x1 >= this.w) return gl.disable(gl.SCISSOR_TEST); gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.round(x0 * this.dpr), 0, Math.max(0, Math.round((x1 - x0) * this.dpr)), this.canvas.height); }

  #common(u, cam, time, { span = 5, only = false }) {
    const gl = this.gl;
    gl.uniform2f(u.u_cam, cam.x, cam.y); gl.uniform2f(u.u_size, this.w, this.h); gl.uniform1f(u.u_k, cam.k); gl.uniform1f(u.u_time, time); gl.uniform1f(u.u_dpr, this.dpr); gl.uniform1f(u.u_span, span); gl.uniform1f(u.u_only, only ? 1 : 0);
  }

  // style: { w: [5 widths], c: [5 colors], fresh, edge, dated, grow, span, only }, one entry each for I, US, NC, paved SR and unpaved SR; span: how many years a road counts as new; only: leave out the rest; past: the roads that are gone by then, and nothing else.
  // wide > 0 draws a halo that much wider than the road, in the edge color; a see-through `fresh` leaves new roads in their usual color
  // how: 'erase' rubs out instead of drawing, 'even' lays a see-through color without darker spots where pieces overlap
  roads(cam, time, key, style, wide = 0, how = '') {
    const gl = this.gl, N = this.nets.get(key); if (!gl || !N) return; gl.blendFunc(how === 'erase' ? gl.ZERO : gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.blendEquation(how === 'even' ? gl.MAX : gl.FUNC_ADD);
    const { p, u } = this.road, d = at(N.levels, 1 / cam.k);
    gl.useProgram(p); this.#common(u, cam, time, style);
    gl.uniform1fv(u.u_w, style.w); gl.uniform4fv(u.u_c, style.c.flat()); gl.uniform4fv(u.u_new, style.fresh); gl.uniform4fv(u.u_edge, style.edge);
    gl.uniform1f(u.u_wide, wide); gl.uniform1f(u.u_dated, style.dated ? 1 : 0); gl.uniform1f(u.u_grow, style.grow ? 1 : 0); gl.uniform1f(u.u_past, style.past ? 1 : 0);
    gl.bindVertexArray(d.vao); gl.bindBuffer(gl.ARRAY_BUFFER, d.buf);
    const hw = this.w / 2 / cam.k + 200, hh = this.h / 2 / cam.k + 200, see = b => b[2] > cam.x - hw && b[0] < cam.x + hw && b[3] > cam.y - hh && b[1] < cam.y + hh;
    for (let c = 0; c < d.boxes.length;) {
      if (!see(d.boxes[c])) { c++; continue; }
      const from = c; while (c < d.boxes.length && see(d.boxes[c])) c++;
      const at = from * CHUNK * STRIDE;
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, STRIDE, at); gl.vertexAttribPointer(1, 1, gl.UNSIGNED_SHORT, false, STRIDE, at + 16);
      gl.vertexAttribPointer(2, 2, gl.UNSIGNED_BYTE, true, STRIDE, at + 18); gl.vertexAttribPointer(3, 2, gl.UNSIGNED_BYTE, false, STRIDE, at + 20); gl.vertexAttribPointer(4, 1, gl.UNSIGNED_SHORT, false, STRIDE, at + 22);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.min(d.n, c * CHUNK) - from * CHUNK);
    }
  }

  points(cam, time, key, { px, col, fresh, square, span = 5, only = false }) {
    const gl = this.gl, D = this.dots.get(key); if (!gl || !D) return; gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.blendEquation(gl.FUNC_ADD);
    const { p, u } = this.dot;
    gl.useProgram(p); this.#common(u, cam, time, { span, only });
    gl.uniform1f(u.u_px, px); gl.uniform4fv(u.u_col, col); gl.uniform4fv(u.u_new, fresh); gl.uniform1f(u.u_square, square ? 1 : 0);
    gl.bindVertexArray(D.vao); gl.drawArrays(gl.POINTS, 0, D.n);
  }
}

// The same roads and points on a plain canvas, for a browser with no WebGL 2. Slower, and roads appear whole instead of growing.
const css = ([r, g, b, a]) => `rgba(${r * 255},${g * 255},${b * 255},${a})`, NEW = .25;
export class Flat {
  constructor(canvas) { this.canvas = canvas; this.pen = canvas.getContext('2d'); this.nets = new Map(); this.dots = new Map(); this.from = 0; this.to = 1e9; }
  ready() { return true; }
  addNet(key, net) { this.nets.set(key, net); }
  dropNet(key) { this.nets.delete(key); }
  addDots(key, xy, year) { this.dots.set(key, { xy, year, n: year.length }); }
  dropDots(key) { this.dots.delete(key); }
  size(w, h, dpr) { fit(this, w, h, dpr); }
  clear() { this.pen.setTransform(1, 0, 0, 1, 0, 0); this.pen.clearRect(0, 0, this.canvas.width, this.canvas.height); }
  slice(x0, x1) { this.from = x0; this.to = x1; }
  #start() { const x = this.pen, d = this.dpr; x.save(); x.setTransform(d, 0, 0, d, 0, 0); x.beginPath(); x.rect(this.from, 0, this.to - this.from, this.h); x.clip(); return x; }

  roads(cam, time, key, style, wide = 0, how = '') {
    const net = this.nets.get(key); if (!net) return;
    const { f, bytes, boxes, n } = at(net.levels, 1 / cam.k), h = new Uint16Array(bytes), b = new Uint8Array(bytes), { k } = cam, ox = this.w / 2 - cam.x * k, oy = this.h / 2 + cam.y * k;
    const hw = this.w / 2 / k + 200, hh = this.h / 2 / k + 200, paths = [];
    boxes.forEach((q, c) => {
      if (q[2] < cam.x - hw || q[0] > cam.x + hw || q[3] < cam.y - hh || q[1] > cam.y + hh) return;
      for (let j = c * CHUNK, end = Math.min(n, j + CHUNK); j < end; j++) {
        const age = time - h[j * 12 + 8], kind = b[j * 24 + 20], o = j * 6, gone = h[j * 12 + 11];
        if (age <= 0 || (gone > 0 && time >= gone + 1) !== !!style.past || !style.c[kind][3] || (style.dated && b[j * 24 + 21] > 1)) continue;
        if (style.only && age >= (style.span || 5) + NEW) continue;
        const path = paths[kind * 2 + (age < (style.span || 5) + NEW && style.fresh[3] >= .5)] ||= new Path2D();
        path.moveTo(f[o] * k + ox, oy - f[o + 1] * k); path.lineTo(f[o + 2] * k + ox, oy - f[o + 3] * k);
      }
    });
    const x = this.#start(); if (how === 'erase') x.globalCompositeOperation = 'destination-out';
    for (let i = 4; i >= 0; i--) for (const now of [0, 1]) { // Interstates go on top
      const path = paths[i * 2 + now]; if (!path) continue;
      x.lineWidth = style.w[i] * (1 + .35 * now) + wide * 2; x.lineCap = x.lineWidth > 1.5 ? 'round' : 'butt';
      x.strokeStyle = css(wide ? style.edge : now ? style.fresh : style.c[i]); x.stroke(path);
    }
    x.restore();
  }

  points(cam, time, key, { px, col, fresh, square, span = 5, only = false }) {
    const D = this.dots.get(key); if (!D) return;
    const x = this.#start(), { k } = cam, ox = this.w / 2 - cam.x * k, oy = this.h / 2 + cam.y * k;
    x.strokeStyle = '#fff'; x.lineWidth = 1.6;
    for (const now of only ? [1] : [0, 1]) {
      const s = px * (1 + .5 * now), r = s / 2; x.fillStyle = css(now ? fresh : col);
      for (let i = 0; i < D.n; i++) {
        const age = time - D.year[i]; if (age <= 0 || +(age < span + NEW) !== now) continue;
        const X = D.xy[i * 2] * k + ox, Y = oy - D.xy[i * 2 + 1] * k; if (X < -s || X > this.w + s || Y < -s || Y > this.h + s) continue;
        x.fillRect(X - r, Y - r, s, s); if (square && s > 6) x.strokeRect(X - r + .8, Y - r + .8, s - 1.6, s - 1.6);
      }
    }
    x.restore();
  }
}
