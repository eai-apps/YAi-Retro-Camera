// The film engine of the app in a browser: the same shader and the same camera settings.
const ROOM = `precision highp float;varying vec2 q;uniform sampler2D s;uniform vec4 v;uniform vec4 c;
void main(){if(c.w>.5){vec2 p=q*.5+.5;if(c.z>.5)p.x=1.-p.x;gl_FragColor=vec4(texture2D(s,(p-.5)*c.xy+.5).rgb,1.);return;}
vec3 d=normalize(vec3(q.x*v.z*v.w,q.y*v.z,1.));float a=cos(v.y),b=sin(v.y);d=vec3(d.x,d.y*a-d.z*b,d.y*b+d.z*a);
float lon=atan(d.x,d.z)+v.x,lat=asin(clamp(-d.y,-1.,1.));gl_FragColor=vec4(texture2D(s,vec2(fract(lon/6.2831853+.5),clamp(.5-lat/2.0943951,.002,.998))).rgb,1.);}`;
export class Film {
  constructor(canvas, data) {
    this.canvas = canvas; this.data = data;
    const g = this.g = canvas.getContext('webgl', { alpha: false, preserveDrawingBuffer: true });
    if (!g) throw Error('no webgl');
    const shader = (type, text) => { const s = g.createShader(type); g.shaderSource(s, text); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw Error(g.getShaderInfoLog(s)); return s; };
    const program = (v, f) => { const p = g.createProgram(); g.attachShader(p, shader(g.VERTEX_SHADER, v)); g.attachShader(p, shader(g.FRAGMENT_SHADER, f)); g.bindAttribLocation(p, 0, 'aFramePosition'); g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw Error(g.getProgramInfoLog(p)); const seen = {}; return { p, u: n => seen[n] ??= g.getUniformLocation(p, n) }; };
    this.room = program('attribute vec4 aFramePosition;varying vec2 q;void main(){q=aFramePosition.xy;gl_Position=aFramePosition;}', ROOM);
    this.film = program(data.vertex, data.fragment);
    g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
    g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 0, 1, 1, -1, 0, 1, -1, 1, 0, 1, 1, 1, 0, 1]), g.STATIC_DRAW);
    g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 4, g.FLOAT, false, 0, 0);
    this.source = this.texture(); this.stage = this.texture(); this.frame = g.createFramebuffer();
    this.kind = 'room'; this.look = { yaw: 0, pitch: 0, zoom: .66 };
    this.size(canvas.width, canvas.height);
  }
  texture() { const g = this.g, t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); for (const [k, v] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, k, v); return t; }
  size(w, h) {
    const g = this.g; this.canvas.width = w; this.canvas.height = h;
    g.bindTexture(g.TEXTURE_2D, this.stage); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, w, h, 0, g.RGBA, g.UNSIGNED_BYTE, null);
    g.bindFramebuffer(g.FRAMEBUFFER, this.frame); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, this.stage, 0);
  }
  /** @param kind 'room' for a panorama, 'flat' for a photo or a video */
  show(media, kind, mirror = false) { this.media = media; this.kind = kind; this.mirror = mirror; this.load(); }
  load() { const g = this.g; g.bindTexture(g.TEXTURE_2D, this.source); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, this.media); }
  draw(camera, time) {
    const g = this.g, { width: w, height: h } = this.canvas, { room, film } = this;
    if (!this.media) return;
    if (this.media.tagName === 'VIDEO') { if (this.media.readyState < 2) return; this.load(); }
    g.viewport(0, 0, w, h);
    g.bindFramebuffer(g.FRAMEBUFFER, this.frame); g.useProgram(room.p); g.bindTexture(g.TEXTURE_2D, this.source);
    g.uniform4f(room.u('v'), this.look.yaw, this.look.pitch, this.look.zoom, w / h);
    const mw = this.media.videoWidth || this.media.width, mh = this.media.videoHeight || this.media.height, own = mw / mh, want = w / h;
    g.uniform4f(room.u('c'), own > want ? want / own : 1, own > want ? 1 : own / want, this.mirror ? 1 : 0, this.kind === 'flat' ? 1 : 0);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
    g.bindFramebuffer(g.FRAMEBUFFER, null); g.useProgram(film.p); g.bindTexture(g.TEXTURE_2D, this.stage);
    g.uniform2f(film.u('uCanvas'), w, h); g.uniform1f(film.u('uTime'), time);
    this.data.names.forEach((n, i) => g.uniform1f(film.u(n), camera.v[i]));
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  }
}
