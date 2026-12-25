import { $, $$, engine, faces, hand, jpeg, photo, picture, save, still, words as T } from './shared.js';
import { Darkroom, Sway, canvas, fresh } from './picture.js';
const MB = { enhance: 5, cutout: 5, erase: 27, colour: 64, depth: 18 };
const put = (text, v) => text.replace('{}', v), wait = ms => new Promise(r => setTimeout(r, ms));
const data = await engine(); await faces();
let room; try { room = new Darkroom(data); } catch (e) { console.warn(e); $('#trouble').textContent = T.noGl; throw e; }
const light = $('#light'), view = light.getContext('2d'), roll = $('#roll'), dock = $('#busy'), note = $('#note');
let items = [], now, tool = 'look', plain = false, dirty = true, busy = false, stopped = false, playing = false, group = '0', mine = [], stroke, tune = null;
const film = { stay: 2.5, cut: 'none', volume: .7 };
try { mine = JSON.parse(localStorage.getItem('yai-filters') || '[]').filter(f => f && typeof f.n === 'string').slice(0, 40); } catch { /* private window */ }
const say = (text, bad) => { note.textContent = text; note.classList.toggle('bad', !!bad); };

// ---------- files
const small = source => { const k = 150 / Math.max(source.videoWidth || source.width, source.videoHeight || source.height), c = canvas((source.videoWidth || source.width) * k, (source.videoHeight || source.height) * k); c.getContext('2d').drawImage(source, 0, 0, c.width, c.height); return c; };
async function load(files) {
  const list = [...files]; if (!list.length) return; say('');
  for (const f of list) {
    try {
      const it = { name: (f.name || 'photo').replace(/\.[^.]+$/, ''), edit: { ...fresh(), ...now ? { look: now.edit.look, strength: now.edit.strength, mix: { ...now.edit.mix } } : gift ? { look: gift.b, strength: gift.s, mix: gift.m } : {} }, at: new Date(), past: [] };
      if (/^video\//.test(f.type) || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name || '')) {
        const v = document.createElement('video'); v.src = URL.createObjectURL(f); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.loop = false;
        await new Promise((done, fail) => { v.onloadeddata = done; v.onerror = fail; setTimeout(fail, 15000); v.load(); });
        Object.assign(it, { kind: 'video', file: f, video: v, from: 0, to: v.duration, speed: 1, sound: 'own' });
      } else Object.assign(it, { kind: 'photo', base: await photo(f) });
      it.thumb = small(it.video ?? it.base); items.push(it);
    } catch (e) { console.warn(e); say(put(T.badFile, f.name || ''), true); }
  }
  if (!items.length) return;
  $('#start').hidden = true; $('#desk').hidden = false; choose(items[items.length - 1]);
}
const source = (it = now) => it.video ?? it.swing?.at(clock()) ?? it.scene ?? it.base;
const clock = () => performance.now() / 1000;
function choose(it) {
  if (now?.video) now.video.pause(); playing = false; now = it; $('#play').hidden = it.kind !== 'video'; if (it.video) it.video.currentTime = Math.min(it.from + .05, it.to);
  if (it.kind === 'video' && ['back', 'erase', 'enhance', 'colour', 'sway'].includes(tool)) show('look'); else show(tool); strip(); sync(); fit(); dirty = true;
}
function strip() {
  roll.replaceChildren(...items.map((it, i) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'shot'; b.setAttribute('aria-pressed', it === now); b.setAttribute('aria-label', `${i + 1}. ${it.name}`); b.append(it.thumb); if (it.kind === 'video') b.classList.add('moving'); b.onclick = () => choose(it); return b; }));
  $('#order').hidden = items.length < 2; $('#save-all').hidden = items.filter(i => i.kind === 'photo').length < 2; $('#film-text').textContent = put(T.filmText, items.length);
}

// ---------- light table
function fit() {
  if (!now) return; const s = now.video ?? now.base, most = Math.min(1500, Math.max(light.parentElement.clientWidth, light.parentElement.clientHeight) * Math.min(2, devicePixelRatio)), made = room.render(s, now.edit, { most, at: now.at });
  if (light.width !== made.width || light.height !== made.height) { light.width = made.width; light.height = made.height; } now.view = most;
}
let last = -1;
function loop(t) {
  requestAnimationFrame(loop); if (!now || busy || document.hidden) return;
  const c = room.camera(now.edit.look), fps = Math.min(30, c.fps || 30), n = Math.floor(t / 1000 * fps), alive = playing || now.swing || !still && moving(now.edit);
  if (!dirty && (!alive || n === last)) return; last = n; dirty = false;
  if (now.video && playing && now.video.currentTime >= now.to - .03) now.video.currentTime = now.from;
  const shown = now.video ? Math.max(0, now.video.currentTime - now.from) : 0, made = room.render(source(), now.edit, { most: now.view ?? 1200, time: still ? 3.37 : n / fps, at: now.at, shown, bare: plain, into: made0 });
  if (light.width !== made.width || light.height !== made.height) { light.width = made.width; light.height = made.height; }
  view.clearRect(0, 0, light.width, light.height);
  if (now.clear && !plain) { hole(made); view.drawImage(made, 0, 0); } else view.drawImage(made, 0, 0);
  if (stroke && tool === 'erase') { view.globalAlpha = .55; view.drawImage(paintOver(), 0, 0, light.width, light.height); view.globalAlpha = 1; }
}
const made0 = canvas(8, 8);
/** Grain and dust live, so a picture with them is drawn again and again; a clean one is drawn once. */
const moving = e => { const v = room.values(e); return ['grain', 'dust', 'scratches', 'flicker', 'weave', 'jitter', 'tracking', 'burn', 'edge', 'stain'].some(k => v[data.keys.indexOf(k)] > .02) || e.stamp === 'tape'; };
/** Cuts the background out of the finished picture (transparent PNG). */
function hole(made) { if (!now.mask) return; const [w, h] = [room.gl.width, room.gl.height], m = document.createElement('canvas'); m.width = made.width; m.height = made.height; const g = m.getContext('2d'); g.drawImage(new Darkframe(now.mask, now.edit, w, h).c, (made.width - w) / 2, (made.height - h) / 2); const q = made.getContext('2d'); q.globalCompositeOperation = 'destination-in'; q.drawImage(m, 0, 0); q.globalCompositeOperation = 'source-over'; }
class Darkframe { constructor(mask, edit, w, h) { const c = room.crop(mask, edit, w, h); this.c = canvas(w, h); const g = this.c.getContext('2d'); g.drawImage(c, 0, 0); const d = g.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = d.data[i]; g.putImageData(d, 0, 0); } }

// ---------- history
const keep = (whole = false) => { now.past.push({ edit: structuredClone(now.edit), ...whole ? { base: now.base, scene: now.scene, mask: now.mask, clear: now.clear, back: now.back } : {}, whole }); if (now.past.length > 25) now.past.shift(); $('#undo').disabled = false; };
$('#undo').onclick = () => { const p = now.past.pop(); if (!p) return; now.edit = p.edit; if (p.whole) { Object.assign(now, { base: p.base, scene: p.scene, mask: p.mask, clear: p.clear, back: p.back, swing: undefined }); now.thumb = small(now.base); strip(); } fit(); sync(); dirty = true; };
const edit = patch => { keep(); Object.assign(now.edit, patch); if ('ratio' in patch || 'turn' in patch || 'paper' in patch) fit(); sync(); dirty = true; };
function sync() {
  const e = now.edit, press = (q, key, value) => $$(q).forEach(b => b.setAttribute('aria-pressed', b.dataset[key] === String(value)));
  $('#undo').disabled = !now.past.length; press('.look', 'id', e.look); press('[data-ratio]', 'ratio', e.ratio); press('[data-stamp]', 'stamp', e.stamp); press('[data-paper]', 'paper', e.paper); press('[data-sound]', 'sound', now.sound); press('[data-speed]', 'speed', now.speed); press('[data-cut]', 'cut', film.cut); press('[data-back]', 'back', now.back ?? '');
  const c = room.camera(e.look); $('#now-name').textContent = c.name; $('#now-note').textContent = c.note;
  const v = room.values(e); $$('[data-knob]').forEach(i => { i.value = v[data.keys.indexOf(i.dataset.knob)]; });
  for (const k of ['strength', 'tilt', 'zoom']) $(`#${k}`).value = e[k]; for (const k of ['event', 'caption']) if (document.activeElement !== $(`#${k}`)) $(`#${k}`).value = e[k];
  $('#when').value = new Date(now.at - now.at.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); $('#when-box').hidden = e.stamp === 'none'; $('#backs').hidden = !now.mask; $('#cut').hidden = !!now.mask; $('#sway-go span').textContent = now.swing ? T.swayStop : T.swayGo;
  const video = now.kind === 'video'; $('#clip-box').hidden = !video; $('#clip-none').hidden = video; if (video) { for (const k of ['from', 'to']) { $(`#${k}`).max = now.video.duration; $(`#${k}`).value = now[k]; $(`#${k}-out`).textContent = now[k].toFixed(1); } }
  $('#strength').disabled = e.look === 'clean';
}

// ---------- tools
function show(id) {
  tool = id; const forPhoto = ['back', 'erase', 'enhance', 'colour', 'sway'].includes(id), wrong = forPhoto && now?.kind === 'video';
  $$('[data-tool]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tool === id)); $$('[data-panel]').forEach(p => { p.hidden = p.dataset.panel !== id || wrong; }); $('#photo-only').hidden = !wrong; light.classList.toggle('brush', id === 'erase'); if (id !== 'erase') stroke = undefined; dirty = true;
}
$$('[data-tool]').forEach(b => { b.onclick = () => { show(b.dataset.tool); history.replaceState(null, '', `#${b.dataset.tool}`); b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: still ? 'auto' : 'smooth' }); }; });
$$('.look').forEach(b => { b.onclick = () => edit({ look: b.dataset.id, mix: {} }); });
$$('[data-group]').forEach(b => { b.onclick = () => { group = b.dataset.group; $$('[data-group]').forEach(x => x.setAttribute('aria-pressed', x === b)); $$('.look').forEach(l => { l.hidden = l.dataset.set !== group; }); $('.looks').scrollTo(0, 0); }; });
$('#surprise').onclick = () => { const c = data.cameras[Math.floor(Math.random() * data.cameras.length)]; edit({ look: c.id, mix: {}, strength: 1 }); $(`[data-group="${$(`.look[data-id="${c.id}"]`)?.dataset.set ?? 0}"]`)?.click(); };
/** One step of undo for a whole drag of a slider. */
const slider = (el, set) => { let begun = false; el.addEventListener('input', () => { if (!begun) { keep(); begun = true; } set(+el.value); dirty = true; }); el.addEventListener('change', () => { begun = false; }); };
slider($('#strength'), v => { now.edit.strength = v; }); slider($('#tilt'), v => { now.edit.tilt = v; }); slider($('#zoom'), v => { now.edit.zoom = v; fit(); });
$$('[data-knob]').forEach(i => slider(i, v => { now.edit.mix[i.dataset.knob] = v; }));
$('#mix-reset').onclick = () => edit({ mix: {} });
for (const [q, k] of [['[data-ratio]', 'ratio'], ['[data-stamp]', 'stamp'], ['[data-paper]', 'paper']]) $$(q).forEach(b => { b.onclick = () => edit({ [k]: b.dataset[k], ...k === 'ratio' ? { x: 0, y: 0 } : {} }); });
$('#turn').onclick = () => edit({ turn: (now.edit.turn + 1) % 4, x: 0, y: 0 }); $('#flip').onclick = () => edit({ flip: !now.edit.flip });
for (const k of ['event', 'caption']) $(`#${k}`).addEventListener('input', e => { now.edit[k] = e.target.value; dirty = true; });
$('#when').addEventListener('input', e => { const d = new Date(e.target.value); if (!isNaN(d)) { now.at = d; dirty = true; } });
$('#to-all').onclick = () => { const { look, strength, mix, stamp, event, caption, paper } = now.edit; for (const it of items) if (it !== now) Object.assign(it.edit, structuredClone({ look, strength, mix, stamp, event, caption, paper })); say(T.ready); };
const hold = $('#compare'), bare = on => { plain = on; dirty = true; }; hold.addEventListener('pointerdown', () => bare(true)); for (const n of ['pointerup', 'pointerleave', 'pointercancel', 'blur', 'keyup']) hold.addEventListener(n, () => bare(false)); hold.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); bare(true); } }); hold.addEventListener('contextmenu', e => e.preventDefault());

// own filters
const pack = f => btoa(unescape(encodeURIComponent(JSON.stringify(f)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function unpack(text) {
  try {
    const f = JSON.parse(decodeURIComponent(escape(atob(text.replace(/-/g, '+').replace(/_/g, '/'))))), m = {};
    for (const [k, v] of Object.entries(f.m ?? {})) { const i = data.keys.indexOf(k); if (i >= 0 && Number.isFinite(v)) m[k] = Math.max(data.min[i], Math.min(data.max[i], v)); }
    return { n: String(f.n ?? '').slice(0, 40) || T.unnamed, b: data.cameras.some(c => c.id === f.b) ? f.b : 'clean', s: Math.max(0, Math.min(1, +f.s || 0)), m };
  } catch { return null; }
}
const current = () => ({ n: $('#mix-name').value.trim() || T.unnamed, b: now.edit.look, s: +now.edit.strength.toFixed(2), m: Object.fromEntries(Object.entries(now.edit.mix).map(([k, v]) => [k, +v.toFixed(3)])) });
const store = () => { try { localStorage.setItem('yai-filters', JSON.stringify(mine)); } catch { /* private window */ } shelf(); };
function shelf() {
  $('#mine').replaceChildren(...mine.map((f, i) => { const p = document.createElement('span'), a = document.createElement('button'), x = document.createElement('button'); p.className = 'own'; a.type = x.type = 'button'; a.className = 'key'; a.textContent = f.n; a.onclick = () => { edit({ look: f.b, strength: f.s, mix: { ...f.m } }); $('#mix-name').value = f.n; }; x.className = 'cross'; x.textContent = '×'; x.setAttribute('aria-label', `${T.remove}: ${f.n}`); x.onclick = () => { mine.splice(i, 1); store(); }; p.append(a, x); return p; }));
}
$('#mix-save').onclick = () => { const f = current(); mine = [f, ...mine.filter(x => x.n !== f.n)].slice(0, 40); store(); };
$('#mix-link').onclick = async () => { const url = `${location.origin}${location.pathname}#f=${pack(current())}`; try { await navigator.clipboard.writeText(url); say(T.mixCopied); } catch { prompt(T.mixLink, url); } };
let gift = null; const got = /^#f=([\w-]+)$/.exec(location.hash); if (got) { gift = unpack(got[1]); if (gift) { $('#gift').textContent = put(T.mixGot, gift.n); mine = [gift, ...mine.filter(x => x.n !== gift.n)].slice(0, 40); store(); $('#mix-name').value = gift.n; tool = 'mix'; } }
shelf();

// moving the frame and the brush
let from, line;
const spot = e => { const r = light.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * light.width, (e.clientY - r.top) / r.height * light.height]; };
light.addEventListener('pointerdown', e => { if (!now || busy) return; light.setPointerCapture(e.pointerId); if (tool === 'erase' && now.kind === 'photo') { stroke ??= []; line = { size: +$('#brush').value * light.width / 100, dots: [spot(e)] }; stroke.push(line); dirty = true; return; } if (tool === 'frame') { keep(); from = [e.clientX, e.clientY, now.edit.x, now.edit.y]; } });
light.addEventListener('pointermove', e => { if (line) { line.dots.push(spot(e)); dirty = true; return; } if (!from) return; const k = 3.4 / light.clientWidth, lim = v => Math.max(-1, Math.min(1, v)); now.edit.x = lim(from[2] + (e.clientX - from[0]) * k); now.edit.y = lim(from[3] + (e.clientY - from[1]) * k); dirty = true; });
for (const n of ['pointerup', 'pointercancel']) light.addEventListener(n, () => { from = line = undefined; });
function paintOver() { const c = canvas(light.width, light.height), g = c.getContext('2d'); g.strokeStyle = '#F2452D'; g.lineCap = g.lineJoin = 'round'; for (const l of stroke) { g.lineWidth = l.size; g.beginPath(); l.dots.forEach((d, i) => i ? g.lineTo(...d) : g.moveTo(...d)); if (l.dots.length === 1) g.lineTo(l.dots[0][0] + .1, l.dots[0][1]); g.stroke(); } return c; }

// ---------- neural tools
let worker;
const parts = JSON.parse($('#models').textContent);
function ask(name, message, transfer = []) {
  return new Promise((done, fail) => {
    worker ??= new Worker($('#worker').value, { type: 'module' });
    worker.onmessage = ({ data: m }) => { if (m.kind === 'load') bar(T.loading, m.value); else if (m.kind === 'think') bar(T.thinking); else if (m.kind === 'work') bar(T.thinking, m.value); else if (m.kind === 'done') done(m.value); else fail(Error(/net|fetch/i.test(m.value) ? 'net' : m.value)); };
    worker.onerror = () => fail(Error('worker')); worker.postMessage({ name, parts: parts[name], ...message }, transfer);
  });
}
function bar(text, value) { dock.hidden = false; $('#busy-text').textContent = value === undefined || !Number.isFinite(value) ? text : `${text} ${Math.round(value * 100)}%`; $('#busy i').style.width = value === undefined ? '100%' : `${value * 100}%`; dock.classList.toggle('unknown', value === undefined); }
async function job(work, stoppable) {
  if (busy) return; busy = true; stopped = false; say(''); $('#busy-stop').hidden = !stoppable; bar(T.thinking); $$('#desk .key,#desk .button').forEach(b => { if (b.id !== 'busy-stop') b.inert = true; });
  try { await wait(30); await work(); } catch (e) { console.warn(e); const m = String(e?.message); say(m === 'net' ? T.badModel : m === 'codec' || m === 'video' ? T.badVideo : T.badWork, true); if (m !== 'net') { worker?.terminate(); worker = undefined; } }
  finally { busy = false; dock.hidden = true; $$('#desk .key,#desk .button').forEach(b => { b.inert = false; }); dirty = true; if (now) sync(); }
}
$('#busy-stop').onclick = () => { stopped = true; };
const bits = (c, most) => { const k = Math.min(1, most / Math.max(c.width, c.height)); return createImageBitmap(c, { resizeWidth: Math.round(c.width * k), resizeHeight: Math.round(c.height * k), resizeQuality: 'high' }); };
const base = c => { now.base = c; now.scene = now.mask = now.clear = now.back = now.swing = undefined; now.thumb = small(c); strip(); fit(); };
$('#colour-go').onclick = () => job(async () => {
  const b = now.base, image = await bits(b, 640), tint = await ask('colour', { image }, [image]); keep(true);
  // Colour from the network, light and detail from the original.
  const c = canvas(b.width, b.height), g = c.getContext('2d'); g.filter = 'grayscale(1)'; g.drawImage(b, 0, 0); g.filter = 'none'; g.globalCompositeOperation = 'color'; g.imageSmoothingQuality = 'high'; g.drawImage(tint, 0, 0, c.width, c.height); base(c); if (now.edit.look !== 'clean' && !Object.keys(now.edit.mix).length) now.edit.look = 'clean';
});
$$('[data-times]').forEach(b => { b.onclick = () => job(async () => {
  const n = +b.dataset.times, k = Math.min(1, Math.sqrt((n === 4 ? .55e6 : 1.3e6) / (now.base.width * now.base.height))), image = await bits(now.base, Math.max(now.base.width, now.base.height) * k), out = Math.min(6000, Math.round(image.width * n)), made = await ask('enhance', { image, out }, [image]);
  keep(true); const c = canvas(made.width, made.height); c.getContext('2d').drawImage(made, 0, 0); made.close(); base(c); if (now.edit.look !== 'clean' && !Object.keys(now.edit.mix).length) now.edit.look = 'clean';
}); });
$('#erase-go').onclick = () => job(async () => {
  if (!stroke?.length) return; const b = now.base, over = paintOver(), m = canvas(b.width, b.height), g = m.getContext('2d'), e = now.edit;
  // Back from the screen to the original: undo crop, tilt, turn and mirror.
  const [w, h] = [room.gl.width, room.gl.height], [tw, th] = e.turn % 2 ? [b.height, b.width] : [b.width, b.height], a = e.tilt * Math.PI / 180, need = Math.max((w * Math.cos(Math.abs(a)) + h * Math.sin(Math.abs(a))) / tw, (h * Math.cos(Math.abs(a)) + w * Math.sin(Math.abs(a))) / th), k = need * e.zoom;
  g.translate(b.width / 2, b.height / 2); g.scale(e.flip ? -1 / k : 1 / k, 1 / k); g.rotate(-(a + e.turn * Math.PI / 2)); g.translate(-(w / 2 + e.x * Math.max(0, tw * k - w) / 2), -(h / 2 + e.y * Math.max(0, th * k - h) / 2)); const lay = LAY[e.paper]?.(Math.min(w, h)) ?? [0, 0]; g.drawImage(over, -lay[0], -lay[1]); g.resetTransform();
  const tiny = canvas(200, 200), q = tiny.getContext('2d', { willReadFrequently: true }); q.drawImage(m, 0, 0, 200, 200); const d = q.getImageData(0, 0, 200, 200).data; let x0 = 200, y0 = 200, x1 = 0, y1 = 0; for (let i = 0; i < 40000; i++) if (d[i * 4 + 3] > 8) { const x = i % 200, y = i / 200 | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); }
  if (x1 <= x0) return; const cx = (x0 + x1) / 400 * b.width, cy = (y0 + y1) / 400 * b.height, side = Math.min(Math.min(b.width, b.height), Math.max((x1 - x0) / 200 * b.width, (y1 - y0) / 200 * b.height) * 2.2 + 60), sx = Math.max(0, Math.min(b.width - side, cx - side / 2)), sy = Math.max(0, Math.min(b.height - side, cy - side / 2));
  const part = src => createImageBitmap(src, Math.round(sx), Math.round(sy), Math.round(side), Math.round(side), { resizeWidth: 512, resizeHeight: 512, resizeQuality: 'high' }), image = await part(b), mask = await part(m), made = await ask('erase', { image, mask }, [image, mask]); keep(true);
  const c = canvas(b.width, b.height), z = c.getContext('2d'), patch = canvas(side, side), p = patch.getContext('2d'); p.filter = `blur(${side / 170}px)`; for (let i = 0; i < 3; i++) p.drawImage(m, sx, sy, side, side, 0, 0, side, side); p.filter = 'none'; p.globalCompositeOperation = 'source-in'; p.imageSmoothingQuality = 'high'; p.drawImage(made, 0, 0, side, side); z.drawImage(b, 0, 0); z.drawImage(patch, sx, sy); stroke = undefined; base(c);
});
const LAY = { instant: s => [Math.round(s * .06), Math.round(s * .06)], white: s => [Math.round(s * .07), Math.round(s * .07)], film: s => [Math.round(s * .03), Math.round(s * .15)], cinema: s => [0, Math.round(s * .14)] };
$('#cut').onclick = () => job(async () => {
  const image = await bits(now.base, 1280), low = await ask('cutout', { image }, [image]); keep(true);
  // A soft mask becomes confident: the middle greys are pushed to black or white.
  const c = canvas(now.base.width, now.base.height), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.filter = 'contrast(2.4)'; g.drawImage(low, 0, 0, c.width, c.height); now.mask = c; await behind('blur');
});
async function behind(kind) {
  const b = now.base, { width: w, height: h } = b; now.back = kind; now.clear = kind === 'clear'; now.swing = undefined; if (kind === '' || kind === 'clear') { now.scene = undefined; if (!kind) now.mask = undefined; dirty = true; sync(); return; }
  const cut = canvas(w, h), g = cut.getContext('2d', { willReadFrequently: true }); g.drawImage(now.mask, 0, 0); const d = g.getImageData(0, 0, w, h); for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = d.data[i]; g.putImageData(d, 0, 0); g.globalCompositeOperation = 'source-in'; g.drawImage(b, 0, 0);
  const c = canvas(w, h), q = c.getContext('2d'); if (kind === 'blur') { q.filter = `blur(${Math.max(w, h) / 70}px)`; q.drawImage(b, -w * .03, -h * .03, w * 1.06, h * 1.06); q.filter = 'none'; } else if (kind === 'paint') { q.fillStyle = $('#paint').value; q.fillRect(0, 0, w, h); } else { const p = await picture(`/assets/view-${kind}.webp`), k = Math.max(w / p.width, h / p.height); q.filter = `blur(${Math.max(w, h) / 420}px)`; q.drawImage(p, (w - p.width * k) / 2, (h - p.height * k) / 2, p.width * k, p.height * k); q.filter = 'none'; }
  q.drawImage(cut, 0, 0); now.scene = c; dirty = true; sync();
}
$$('[data-back]').forEach(b => { b.onclick = () => { keep(true); behind(b.dataset.back); }; }); $('#paint').addEventListener('input', () => behind('paint'));
$('#sway-go').onclick = () => { if (now.swing) { now.swing = undefined; dirty = true; sync(); return; } job(async () => { const s = now.scene ?? now.base, image = await bits(s, 640), depth = await ask('depth', { image }, [image]); now.swing = new Sway(s, depth); }); };

// ---------- sound, time, film
$('#play').onclick = () => { playing = !playing; if (playing) { now.video.playbackRate = now.speed; now.video.muted = now.sound === 'none'; if (now.video.currentTime < now.from || now.video.currentTime > now.to - .1) now.video.currentTime = now.from; now.video.play(); } else now.video.pause(); $('#play').setAttribute('aria-pressed', playing); };
for (const k of ['from', 'to']) $(`#${k}`).addEventListener('input', e => { now[k] = +e.target.value; if (now.to - now.from < .3) now[k] = k === 'from' ? Math.max(0, now.to - .3) : Math.min(now.video.duration, now.from + .3); now.video.currentTime = Math.min(now[k], now.video.duration - .05); $(`#${k}-out`).textContent = now[k].toFixed(1); setTimeout(() => { dirty = true; }, 150); });
$$('[data-speed]').forEach(b => { b.onclick = () => { now.speed = +b.dataset.speed; now.video.playbackRate = now.speed; sync(); }; }); $$('[data-sound]').forEach(b => { b.onclick = () => { now.sound = b.dataset.sound; now.video.muted = now.sound === 'none'; sync(); }; });
$$('[data-cut]').forEach(b => { b.onclick = () => { film.cut = b.dataset.cut; sync(); }; }); $('#stay').addEventListener('input', e => { film.stay = +e.target.value; $('#stay-out').textContent = film.stay.toFixed(1); });
const player = new Audio(); player.loop = true;
const audio = async blob => { const c = new OfflineAudioContext(2, 48000, 48000); return c.decodeAudioData(await blob.arrayBuffer()); };
$$('.tune').forEach(b => { b.onclick = () => job(async () => { const all = $$(`.tune[data-tune="${b.dataset.tune}"]`), on = b.getAttribute('aria-pressed') === 'true'; $$('.tune').forEach(x => x.setAttribute('aria-pressed', 'false')); player.pause(); tune = null; if (on || !b.dataset.tune) return; const blob = await fetch(`/music/${b.dataset.tune}.m4a`).then(r => { if (!r.ok) throw Error('net'); return r.blob(); }); tune = await audio(blob); all.forEach(x => x.setAttribute('aria-pressed', 'true')); player.src = URL.createObjectURL(blob); player.volume = film.volume; player.play().catch(() => 0); setTimeout(() => player.pause(), 9000); }); });
$$('.my-music input').forEach(i => i.addEventListener('change', e => { const f = e.target.files[0]; if (f) job(async () => { $$('.tune').forEach(x => x.setAttribute('aria-pressed', 'false')); try { tune = await audio(f); $$('.my-music').forEach(l => l.setAttribute('data-on', '')); } catch { say(put(T.badFile, f.name), true); } }); }));
$$('.loud').forEach(i => i.addEventListener('input', () => { film.volume = player.volume = +i.value; }));
const piece = async (it, video) => it.kind === 'video' ? { clip: await video.open(it.file), edit: it.edit, from: it.from, to: it.to, speed: it.speed, sound: it.sound, at: it.at } : { source: t => it.swing?.at(t) ?? it.scene ?? it.base, edit: it.edit, seconds: it.swing && items.length === 1 ? 4 : film.stay, at: it.at };
async function movie(list, single) {
  const video = await import('./video.js'); if (!video.possible()) throw Error('codec'); player.pause(); now.video?.pause(); playing = false;
  const made = []; for (const it of list) made.push(await piece(it, video)); if (single && !made[0].clip) made[0].seconds = 4;
  const blob = await video.make(made, room, { most: 1280, music: tune, volume: film.volume, cut: single ? 'none' : film.cut, report: v => bar(T.printing, v), stopped: () => stopped }); if (!blob) return null; return new File([blob], `yai-${single ? list[0].name : 'film'}.${blob.type.includes('mp4') ? 'mp4' : 'webm'}`, { type: blob.type });
}
async function print(it) { const made = room.render(it.scene ?? it.base, it.edit, { most: 4096, at: it.at }); if (it.clear) { const was = now; now = it; hole(made); now = was; } const blob = await jpeg(made, it.clear); return new File([blob], `yai-${it.name}.${it.clear ? 'png' : 'jpg'}`, { type: blob.type }); }
let made; const deliver = file => { if (!file) return; made = file; save(file, file.name); say(T.ready); $('#send').hidden = !navigator.canShare?.({ files: [file] }); $('#cta').hidden = false; };
$('#save').onclick = () => job(async () => deliver(now.kind === 'video' || now.swing ? await movie([now], true) : await print(now)), now.kind === 'video' || !!now.swing);
$('#save-all').onclick = () => job(async () => { for (const it of items.filter(i => i.kind === 'photo')) { deliver(await print(it)); await wait(350); } });
$('#send').onclick = () => navigator.share({ files: [made] }).catch(() => 0);
$('#film-go').onclick = () => job(async () => deliver(await movie(items, false)), true);
const shift = n => { const i = items.indexOf(now), j = i + n; if (j < 0 || j >= items.length) return; [items[i], items[j]] = [items[j], items[i]]; strip(); }; $('#left').onclick = () => shift(-1); $('#right').onclick = () => shift(1);
$('#drop-one').onclick = () => { const i = items.indexOf(now); items.splice(i, 1); if (!items.length) { now = undefined; $('#desk').hidden = true; $('#start').hidden = false; return; } choose(items[Math.min(i, items.length - 1)]); };

// ---------- doors
$$('.pick').forEach(i => i.addEventListener('change', async () => { await load(i.files); i.value = ''; }));
$$('[data-sample]').forEach(b => { b.onclick = async () => { if (b.dataset.go) tool = b.dataset.go; await load([new File([await fetch(b.dataset.sample).then(r => r.blob())], b.dataset.name, { type: b.dataset.sample.endsWith('jpg') ? 'image/jpeg' : 'image/webp' })]); }; });
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('over'); }); for (const n of ['dragleave', 'drop']) addEventListener(n, e => { if (n === 'drop' || !e.relatedTarget) document.body.classList.remove('over'); }); addEventListener('drop', e => { e.preventDefault(); load(e.dataTransfer.files); });
addEventListener('paste', e => { const f = [...e.clipboardData?.files ?? []]; if (f.length) load(f); });
addEventListener('resize', () => { if (now) { fit(); dirty = true; } });
$$('[data-mb]').forEach(p => { p.textContent = put(T.size, MB[p.dataset.mb]); });
const wanted = location.hash.slice(1); if ($(`[data-tool="${CSS.escape(wanted)}"]`)) tool = wanted;
const given = await hand.take().catch(() => null); if (given) await load([new File([given], 'photo.jpg', { type: given.type || 'image/jpeg' })]);
document.body.classList.add('live'); requestAnimationFrame(loop);
window.studio = { load, get now() { return now; }, movie, print, items };
