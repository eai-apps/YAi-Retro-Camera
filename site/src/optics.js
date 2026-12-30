// The lens of YAi Pro Camera in a browser: the shaders are taken from the app word for word (take-pro.mjs).
const QUAD = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), ONE = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
export const PLAIN = [1, 1, 1, 0, 0, 0, 1, 1, 1, 0, 0];
export const image = src => new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = fail; i.src = src; });
export class Optics {
  constructor(canvas, glsl) {
    this.canvas = canvas; this.glsl = glsl; this.programs = {};
    const g = this.g = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }); if (!g) throw Error('no webgl');
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, QUAD, g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  }
  program(name) {
    return this.programs[name] ??= (() => {
      const { g, glsl: s } = this, top = 'precision highp float;\n', pic = `${top}uniform sampler2D uPic;\n`, body = name === 'field' ? pic + s.FIELD : name === 'bokeh' ? `${top}#define TAPS 72\n${s.BOKEH}` : name === 'settle' ? top + s.SETTLE : name === 'cut' ? s.CUT : pic + name.split('+').filter(x => x !== 'plain').map(x => `#define ${x.toUpperCase()}\n`).join('') + s.PAINT, p = g.createProgram();
      const vertex = name === 'cut' ? 'attribute vec2 aAt; varying vec2 vAt; void main() { vAt = aAt; gl_Position = vec4(aAt * 2.0 - 1.0, 0.0, 1.0); }' : s.VERTEX;
      for (const [k, t] of [[g.VERTEX_SHADER, vertex], [g.FRAGMENT_SHADER, body]]) { const x = g.createShader(k); g.shaderSource(x, t); g.compileShader(x); if (!g.getShaderParameter(x, g.COMPILE_STATUS)) throw Error(`${name}: ${g.getShaderInfoLog(x)}`); g.attachShader(p, x); }
      g.bindAttribLocation(p, 0, 'aAt'); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw Error(g.getProgramInfoLog(p)); const places = {};
      return { p, at: n => places[n] ??= g.getUniformLocation(p, n) };
    })();
  }
  texture() { const g = this.g, t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); for (const [k, v] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, k, v); return t; }
  picture(media) { const g = this.g, t = this.texture(); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, media); return { t, w: media.naturalWidth || media.width, h: media.naturalHeight || media.height }; }
  /** The small picture with nearness in alpha, as the app builds it from its depth model. */
  map(media, depth) {
    const w = depth.naturalWidth, h = depth.naturalHeight, c = document.createElement('canvas'), q = c.getContext('2d', { willReadFrequently: true }), g = this.g; c.width = w; c.height = h;
    q.drawImage(media, 0, 0, w, h); const a = q.getImageData(0, 0, w, h).data; q.drawImage(depth, 0, 0, w, h); const d = q.getImageData(0, 0, w, h).data, out = new Uint8Array(w * h * 4), near = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, o = ((h - 1 - y) * w + x) * 4; out[o] = a[i]; out[o + 1] = a[i + 1]; out[o + 2] = a[i + 2]; out[o + 3] = d[i]; near[y * w + x] = d[i] / 255; }
    const t = this.texture(); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, out);
    /** Middle nearness around a point, 0..1 from the upper left corner. */
    return { t, w, h, at: (x, y) => { const v = [], cx = Math.round(x * w), cy = Math.round(y * h); for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) v.push(near[Math.max(0, Math.min(h - 1, cy + j)) * w + Math.max(0, Math.min(w - 1, cx + i))]); return v.sort((m, n) => m - n)[24]; } };
  }
  sheet(w, h) { const g = this.g, t = this.texture(), f = g.createFramebuffer(); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, null); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); return { t, f, w, h }; }
  run(name, target, textures, values) {
    const g = this.g, { p, at } = this.program(name), w = target?.w ?? this.canvas.width, h = target?.h ?? this.canvas.height; g.bindFramebuffer(g.FRAMEBUFFER, target?.f ?? null); g.viewport(0, 0, w, h); g.useProgram(p);
    const all = { uPlace: [0, 0, 1, 1], uOut: [1, 0], uHold: [1, 0], uUnhold: [1, 0], uCrop: [1, 1], uFlip: [1], uSize: [w, h], uGraded: [0], uRadius: [0], uDate: [-1, 0, 0, 0], uFx: [0, 0, 0], uPower: [1], ...values };
    for (const [k, v] of Object.entries(all)) { const u = at(k); if (u) g[`uniform${v.length}f`](u, ...v); } if (at('uTurn')) g.uniformMatrix4fv(at('uTurn'), false, ONE);
    Object.entries(textures).forEach(([k, t], i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, t); g.uniform1i(at(k), i); }); g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  }
  /** Opens the lens: [focus] is the sharp nearness, [open] is 1 at f/1.4. */
  lens(pic, map, focus, open, short = 620, gain = 1.15) {
    const k = short / Math.min(pic.w, pic.h), w = Math.round(pic.w * k), h = Math.round(pic.h * k); if (this.field?.w !== w || this.field?.h !== h) { this.field = this.sheet(w, h); this.second = this.sheet(w, h); }
    this.run('field', this.field, { uPic: pic.t, uMap: map.t }, { uGrid: [map.w, map.h], uStep: [.35 / w, .35 / h], uGlass: [focus, gain * 1.15 / Math.max(.4, focus) * open, .05, 0] });
    const r = short * .046; this.run('bokeh', this.second, { uSource: this.field.t }, { uReach: [r / w, r / h] }); this.run('settle', this.field, { uSource: this.second.t }, { uReach: [r * .2 / w, r * .2 / h] }); return this.field.t;
  }
  /** Paints like the app does. [part]: middle of the seen part and its size, 0..1 of the picture. */
  paint(pic, { look = {}, soft, tools, seconds = 7, crop, target } = {}) {
    const g = look.grade ?? PLAIN, f = look.film, fx = look.fx, rich = !!(f || fx?.[0]), frame = look.frame, w = target?.w ?? this.canvas.width, h = target?.h ?? this.canvas.height, place = frame?.length ? inside(frame, w, h) : [0, 0, 1, 1], own = pic.w / pic.h, room = place[2] * w / (place[3] * h), c = crop ?? (own > room ? [room / own, 1] : [1, own / room]);
    if (frame?.length) { const q = this.g; q.bindFramebuffer(q.FRAMEBUFFER, target?.f ?? null); q.clearColor(frame[4], frame[5], frame[6], 1); q.clear(q.COLOR_BUFFER_BIT); }
    const now = new Date(), two = n => [Math.floor(n / 10), n % 10], date = f?.[15] ? [...two(now.getDate()), ...two(now.getMonth() + 1), ...two(now.getFullYear() % 100)] : null;
    this.run(['plain', soft && 'soft', tools && 'tools', rich && 'fx'].filter(Boolean).join('+'), target, { uPic: pic.t, ...soft ? { uSoft: soft } : {} }, {
      uPlace: place, uSize: [place[2] * w, place[3] * h], uCrop: c, uGraded: [1], uGain: g.slice(0, 3), uLift: g.slice(3, 6), uTone: g.slice(6, 10), uGrain: [g[10], seconds % 61],
      ...rich ? { uShade: f ? f.slice(0, 3) : [1, 1, 1], uShine: f ? f.slice(3, 6) : [1, 1, 1], uFilmA: f ? f.slice(6, 10) : [0, 0, 0, 0], uFilmB: f ? f.slice(10, 14) : [0, 0, 0, 0], uFx: fx ?? [0, 0, 0], ...date ? { uDate: date.slice(0, 4), uDay: date.slice(4) } : {} } : {},
      ...tools ? { uZebra: [tools.zebra ?? 0], uPeak: [tools.peak ?? 0], uHeat: [tools.heat ? 1 : 0], uNear: [1.4 / 1080, 1.4 / 1080] } : {} });
  }
}
/** Where a picture stands in its frame: the rule of Setup.kt. */
export function inside(f, w, h) { const s = Math.min(w, h); let x = f[0] * s / w, y = f[1] * s / h, pw = 1 - x - f[2] * s / w, ph = 1 - y - f[3] * s / h; if (f[7] > 0) { const own = pw * w / (ph * h), to = w > h || f[7] > 1.9 ? f[7] : 1 / f[7]; if (own > to) { const n = ph * h * to / w; x += (pw - n) / 2; pw = n; } else { const n = pw * w / to / h; y += (ph - n) / 2; ph = n; } } return [x, y, pw, ph]; }
/** Keeps a canvas as sharp as its place asks for, but not heavier than the chip can carry. */
export function fit(canvas, most, then) { const set = () => { const k = Math.min(devicePixelRatio || 1, 2, most / Math.max(canvas.clientWidth, canvas.clientHeight, 1)), w = Math.max(2, Math.round(canvas.clientWidth * k)), h = Math.max(2, Math.round(canvas.clientHeight * k)); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; then?.(); } }; new ResizeObserver(set).observe(canvas); set(); }
/** Runs only while the thing is seen. [draw] gets seconds and answers false when nothing has changed. */
export function live(el, draw, rate = 60) { let seen = false, on = false, last = 0; const loop = now => { on = seen && !document.hidden; if (!on) return; requestAnimationFrame(loop); if (now - last < 1000 / rate - 4) return; const dt = Math.min(.1, (now - last) / 1000); last = now; draw(now / 1000, dt); }, wake = () => { if (seen && !document.hidden && !on) { on = true; requestAnimationFrame(loop); } }; new IntersectionObserver(e => { seen = e[0].isIntersecting; wake(); }, { rootMargin: '80px' }).observe(el); document.addEventListener('visibilitychange', wake); }
