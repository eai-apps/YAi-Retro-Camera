// One picture from start to end: crop -> film of the app -> words -> paper. The same road for the screen, for a file and for every frame of a video.
import { Film } from '../engine.js';
export const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
export const RATIOS = { own: 0, '1:1': 1, '4:5': .8, '3:4': .75, '9:16': 9 / 16, '3:2': 1.5, '16:9': 16 / 9 };
export const fresh = () => ({ look: 'film-8', strength: 1, mix: {}, ratio: 'own', turn: 0, flip: false, tilt: 0, zoom: 1, x: 0, y: 0, stamp: 'none', event: '', caption: '', paper: 'none' });
const width = c => c.videoWidth || c.width, height = c => c.videoHeight || c.height;
export class Darkroom {
  constructor(data) { this.data = data; this.gl = canvas(8, 8); this.film = new Film(this.gl, data); this.room = canvas(8, 8); this.limit = this.film.g.getParameter(this.film.g.MAX_TEXTURE_SIZE); }
  camera(id) { return this.data.cameras.find(c => c.id === id) ?? this.data.cameras.find(c => c.id === 'clean'); }
  /** Numbers for the engine: camera, its strength and the hand-made filter over it. */
  values(edit) { const c = this.camera(edit.look), { keys, neutral, fixed } = this.data; return keys.map((k, i) => k in edit.mix ? edit.mix[k] : fixed.includes(k) ? c.v[i] : neutral[i] + (c.v[i] - neutral[i]) * edit.strength); }
  size(source, edit, most) {
    let w = width(source), h = height(source); if (edit.turn % 2) [w, h] = [h, w];
    const want = Number(edit.ratio) || RATIOS[edit.ratio] || w / h, k = Math.max(1, edit.zoom); if (w / h > want) w = h * want; else h = w / want;
    w /= k; h /= k; const s = Math.min(1, Math.min(most, this.limit, 8192) / Math.max(w, h)); return [Math.max(2, Math.round(w * s / 2) * 2), Math.max(2, Math.round(h * s / 2) * 2)];
  }
  crop(source, edit, w, h) {
    const c = this.room, g = c.getContext('2d'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    let sw = width(source), sh = height(source); const [tw, th] = edit.turn % 2 ? [sh, sw] : [sw, sh], a = edit.tilt * Math.PI / 180, r = w / h;
    // Even a tilted picture covers the whole frame.
    const need = Math.max((w * Math.cos(Math.abs(a)) + h * Math.sin(Math.abs(a))) / tw, (h * Math.cos(Math.abs(a)) + w * Math.sin(Math.abs(a))) / th), k = need * edit.zoom, spareX = Math.max(0, tw * k - w) / 2, spareY = Math.max(0, th * k - h) / 2;
    g.save(); g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.imageSmoothingQuality = 'high'; g.translate(w / 2 + edit.x * spareX, h / 2 + edit.y * spareY); g.rotate(a + edit.turn * Math.PI / 2); g.scale(edit.flip ? -k : k, k); g.drawImage(source, -sw / 2, -sh / 2, sw, sh); g.restore(); void r;
    return c;
  }
  /** @returns {HTMLCanvasElement} finished picture; `into` is reused between frames */
  render(source, edit, { most = 1200, time = 3.37, at = new Date(), shown = 0, into, size, bare = false } = {}) {
    const [w, h] = size ?? this.size(source, edit, most), base = this.crop(source, edit, w, h), out = into ?? canvas(w, h);
    if (this.gl.width !== w || this.gl.height !== h) this.film.size(w, h);
    this.film.show(base, 'flat'); this.film.draw({ v: bare ? this.data.neutral : this.values(edit) }, time);
    const paper = bare ? 'none' : edit.paper, [W, H, x, y] = sheet(paper, w, h); if (out.width !== W || out.height !== H) { out.width = W; out.height = H; }
    const g = out.getContext('2d'); if (paper !== 'none') under(g, paper, W, H, w, h, x, y);
    g.drawImage(this.gl, x, y); if (!bare) { g.save(); g.translate(x, y); words(g, edit, w, h, at, shown); g.restore(); over(g, edit, W, H, w, h, x, y); }
    return out;
  }
}
const pad = n => String(Math.floor(n)).padStart(2, '0');
function words(g, e, w, h, at, shown) {
  const u = Math.min(w, h) / 100, glow = (text, x, y, color, blur) => { g.fillStyle = color; g.shadowColor = blur; g.shadowBlur = u * 1.6; g.fillText(text, x, y); g.shadowBlur = 0; };
  if (e.stamp === 'date') { g.textAlign = 'right'; g.font = `${u * 4.6}px DSEG`; glow(`${pad(at.getFullYear() % 100)} ${pad(at.getMonth() + 1)} ${pad(at.getDate())}`, w - u * 6, h - u * 6, '#ff9a3c', '#ff4d00'); }
  if (e.stamp === 'tape') {
    g.font = `${u * 5.4}px Pixelify`; g.textBaseline = 'top'; g.shadowColor = '#000b'; g.shadowBlur = u * .8; g.shadowOffsetX = g.shadowOffsetY = u * .4; g.fillStyle = '#fff';
    g.textAlign = 'left'; g.fillText('REC', u * 11, u * 6); g.fillText(`${pad(at.getHours())}:${pad(at.getMinutes())}`, u * 6, h - u * 19); g.fillText(`${pad(at.getDate())}.${pad(at.getMonth() + 1)}.${at.getFullYear()}`, u * 6, h - u * 12);
    g.textAlign = 'right'; g.fillText('SP', w - u * 6, u * 6); g.fillText(`${Math.floor(shown / 3600)}:${pad(shown / 60 % 60)}:${pad(shown % 60)}`, w - u * 6, u * 13);
    if (Math.floor(shown * 2) % 2 === 0) { g.fillStyle = '#ff2a1c'; g.beginPath(); g.arc(u * 7.6, u * 8.9, u * 1.7, 0, 7); g.fill(); }
    g.shadowColor = 'transparent'; g.shadowOffsetX = g.shadowOffsetY = 0; g.textBaseline = 'alphabetic';
  }
  if (e.event) { g.textAlign = 'center'; let s = e.stamp === 'tape' ? 6.4 : 6; const face = e.stamp === 'tape' ? 'Pixelify' : 'Dela'; do { g.font = `${u * s}px ${face}`; s *= .94; } while (g.measureText(e.event).width > w * .84 && s > 2); glow(e.event, w / 2, u * (e.stamp === 'tape' ? 26 : 14), '#fff', '#000c'); }
}
/** Whole sheet and the place of the picture on it. */
function sheet(kind, w, h) {
  const s = Math.min(w, h), even = v => Math.round(v / 2) * 2;
  if (kind === 'instant') return [even(w + s * .12), even(h + s * .3), Math.round(s * .06), Math.round(s * .06)];
  if (kind === 'white') return [even(w + s * .14), even(h + s * .14), Math.round(s * .07), Math.round(s * .07)];
  if (kind === 'film') return [even(w + s * .06), even(h + s * .3), Math.round(s * .03), Math.round(s * .15)];
  if (kind === 'cinema') return [w, even(h + s * .28), 0, Math.round(s * .14)];
  return [w, h, 0, 0];
}
function under(g, kind, W, H, w, h, x, y) {
  const s = Math.min(w, h); g.fillStyle = kind === 'film' ? '#1d120d' : kind === 'cinema' ? '#000' : '#f7f4ec'; g.fillRect(0, 0, W, H);
  if (kind === 'film') { const n = Math.max(5, Math.round(W / (s * .115))), step = W / n; g.fillStyle = '#fff'; for (let i = 0; i < n; i++) for (const t of [.035, 0]) { g.beginPath(); g.roundRect(i * step + step * .28, t ? s * .038 : H - s * .108, step * .44, s * .07, s * .014); g.fill(); } }
  if (kind === 'instant') { g.fillStyle = '#0002'; g.fillRect(x - 1, y - 1, w + 2, h + 2); }
}
function over(g, e, W, H, w, h, x, y) {
  const s = Math.min(w, h), line = (text, cx, cy, size, face, color, most) => { let z = size; g.textAlign = 'center'; do { g.font = `${s * z}px ${face}`; z *= .94; } while (g.measureText(text).width > most && z > .015); g.fillStyle = color; g.fillText(text, cx, cy); };
  if (e.paper === 'film') { g.font = `600 ${s * .026}px Onest`; g.textAlign = 'left'; g.fillStyle = '#ffb347'; g.fillText('YAi RETRO 62', x + s * .02, y - s * .012); g.fillText('12A', x + w * .7, y + h + s * .032); }
  if (!e.caption) return;
  if (e.paper === 'instant') line(e.caption, W / 2, y + h + s * .15, .1, 'Caveat', '#2b3350', w * .94);
  else if (e.paper === 'cinema') line(e.caption, W / 2, y + h + s * .085, .052, 'Onest', '#fff', w * .92);
  else { g.shadowColor = '#000c'; g.shadowBlur = s * .02; line(e.caption, W / 2, y + h - s * .13, .1, 'Caveat', '#fff', w * .88); g.shadowBlur = 0; }
}
/** A still picture that sways in space: near things move more than far ones. */
export class Sway {
  constructor(image, depth) {
    const k = Math.min(1, 1440 / Math.max(image.width, image.height)); this.canvas = canvas(Math.round(image.width * k / 2) * 2, Math.round(image.height * k / 2) * 2);
    const g = this.g = this.canvas.getContext('webgl', { preserveDrawingBuffer: true }), p = this.p = g.createProgram();
    for (const [t, s] of [[g.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}'], [g.FRAGMENT_SHADER, 'precision highp float;varying vec2 v;uniform sampler2D i,d;uniform vec2 m;uniform float z;void main(){vec2 p=(v-.5)/z+.5;vec2 q=p;for(int n=0;n<8;n++)q=p+m*(texture2D(d,q).r-.45);gl_FragColor=texture2D(i,clamp(q,.001,.999));}']]) { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); g.attachShader(p, o); }
    g.bindAttribLocation(p, 0, 'a'); g.linkProgram(p); g.useProgram(p); g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
    // Soft edges of the depth: hard ones tear the picture.
    const soft = canvas(256, 256), q = soft.getContext('2d'); q.filter = 'blur(3px)'; q.drawImage(depth, 0, 0, 256, 256);
    [image, soft].forEach((m, n) => { g.activeTexture(g.TEXTURE0 + n); g.bindTexture(g.TEXTURE_2D, g.createTexture()); for (const [k2, v] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, k2, v); let t = m; if (!n && k < 1) { t = canvas(this.canvas.width, this.canvas.height); t.getContext('2d').drawImage(m, 0, 0, t.width, t.height); } g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, t); });
    g.uniform1i(g.getUniformLocation(p, 'd'), 1);
  }
  at(seconds) { const g = this.g, a = seconds / 4 * Math.PI * 2; g.viewport(0, 0, this.canvas.width, this.canvas.height); g.uniform2f(g.getUniformLocation(this.p, 'm'), Math.sin(a) * .032, Math.cos(a) * .012); g.uniform1f(g.getUniformLocation(this.p, 'z'), 1.06 + .02 * Math.sin(a / 2) ** 2); g.drawArrays(g.TRIANGLE_STRIP, 0, 4); return this.canvas; }
}
