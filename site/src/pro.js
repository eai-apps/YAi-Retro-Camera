// The page of YAi Pro Camera.
import { fit, image, live, Optics, PLAIN } from './optics.js';
import data from './pro-data.json';
const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)], still = matchMedia('(prefers-reduced-motion: reduce)').matches, words = JSON.parse($('#words')?.textContent || '{}'), comma = s => String(s).replace('.', words.comma ?? ',');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, k) => a + (b - a) * k;
$$('[data-lang]').forEach(a => a.addEventListener('click', () => { try { localStorage.setItem('lang', a.dataset.lang); } catch { /* private window */ } }));
const tongues = $('.tongues'); addEventListener('click', e => { if (tongues?.open && !tongues.contains(e.target)) tongues.open = false; });
const sheet = $('#sheet'); $('#menu')?.addEventListener('click', () => sheet.showModal()); sheet?.addEventListener('click', e => { if (e.target === sheet || e.target.closest('a,.shut')) sheet.close(); });
const press = (list, on) => list.forEach(b => b.setAttribute('aria-pressed', b === on));
/** One broken demonstration must not take the others with it. */
const part = (q, f) => { const el = $(q); if (el) Promise.resolve().then(() => f(el)).catch(e => { console.warn(q, e); el.classList.add('plain'); }); };

// ---- the lens
part('#lens', async box => {
  const [desk, depth] = await Promise.all([image('/assets/pro/desk.webp'), image('/assets/pro/desk-map.webp')]), eye = new Optics($('canvas', box), data.glsl), pic = eye.picture(desk), map = eye.map(desk, depth), ring = $('#ring'), out = $('#f-now'), spot = $('.spot', box), stops = [1.4, 1.8, 2, 2.8, 4, 5.6, 8, 11, 16];
  let f = 1.4, focus = map.at(.46, .66), target = focus, own = false, dirty = true, crop = [1, 1], tour = 0;
  // On a narrow screen the camera on the table stays in the middle.
  const view = () => { const w = eye.canvas.width / eye.canvas.height, o = pic.w / pic.h; crop = o > w ? [w / o, 1] : [1, o / w]; dirty = true; };
  const paint = () => { eye.paint(pic, { soft: eye.lens(pic, map, focus, 1.4 / f, 640), crop }); dirty = false; };
  const aim = (x, y, by) => { const px = .5 + (x - .5) * crop[0], py = .5 + (y - .5) * crop[1]; target = map.at(px, py); spot.style.left = `${x * 100}%`; spot.style.top = `${y * 100}%`; spot.classList.remove('go'); void spot.offsetWidth; spot.classList.add('go'); if (by) own = true; };
  const open = v => { f = v; const i = Number(ring.value); out.textContent = `f/${comma(f)}`; ring.setAttribute('aria-valuetext', `f/${comma(f)}`); $('#blades').style.setProperty('--shut', i / 8); $('#engraved').style.setProperty('--turn', i); dirty = true; };
  ring.addEventListener('input', () => { own = true; open(stops[ring.value]); }); eye.canvas.addEventListener('click', e => { const r = eye.canvas.getBoundingClientRect(); aim((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, true); });
  fit(eye.canvas, 1700, () => { view(); paint(); }); open(1.4); box.classList.add('on'); if (still) { new MutationObserver(paint).observe(ring, { attributes: true }); eye.canvas.addEventListener('click', () => { focus = target; paint(); }); return; }
  const path = [[.17, .68], [.88, .82], [.5, .13], [.46, .66]]; setInterval(() => { if (own || document.hidden || scrollY > innerHeight * .6) return; const [x, y] = path[tour++ % path.length], sx = .5 + (x - .5) / crop[0]; if (sx > .06 && sx < .94) aim(sx, y); }, 3800);
  live(eye.canvas, (_, dt) => { if (Math.abs(target - focus) > .0015) { focus += (target - focus) * (1 - Math.exp(-dt / .24)); dirty = true; } if (dirty) paint(); });
});

// ---- by hand
part('#hands', async box => {
  const eye = new Optics($('canvas', box), data.glsl), pic = eye.picture(await image('/assets/view-dawn.webp')), graph = $('#graph').getContext('2d'), tiny = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); tiny.canvas.width = 96; tiny.canvas.height = 72;
  const isos = [50, 100, 200, 400, 800, 1600, 3200, 6400], times = [2000, 1000, 500, 250, 125, 60, 30, 15], v = { iso: 1, time: 4, kelvin: 5200 }, tools = { zebra: 0, peak: 0, heat: false }; let dirty = true;
  const bars = () => { tiny.drawImage(eye.canvas, 0, 0, 96, 72); const d = tiny.getImageData(0, 0, 96, 72).data, rows = [0, 1, 2].map(() => new Float32Array(64)); for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) rows[c][d[i + c] >> 2]++; const { width: w, height: h } = graph.canvas, top = Math.max(...rows.flatMap(r => [...r.slice(1, 63)]), 30); graph.clearRect(0, 0, w, h); graph.globalCompositeOperation = 'lighter'; rows.forEach((r, c) => { graph.fillStyle = ['#e8443c', '#39b26a', '#3f79e6'][c]; graph.beginPath(); graph.moveTo(0, h); r.forEach((n, i) => graph.lineTo(i / 63 * w, h - Math.min(1, n / top) * h * .94)); graph.lineTo(w, h); graph.fill(); }); graph.globalCompositeOperation = 'source-over'; };
  const paint = s => { const stop = (v.iso - 1) + (v.time - 4), e = 2 ** (stop * .62), t = (v.kelvin - 5200) / 4800, look = { grade: [e * (1 + t * .32), e, e * (1 - t * .38), 0, 0, 0, 1, 1, 1, 0, .012 * 1.72 ** v.iso] }; eye.paint(pic, { look: { grade: tools.heat || tools.peak ? [...look.grade.slice(0, 10), 0] : look.grade }, tools: tools.zebra || tools.peak || tools.heat ? tools : null, seconds: s }); };
  const say = () => { $('#iso-now').textContent = isos[v.iso]; $('#time-now').textContent = `1/${times[v.time]}`; $('#kelvin-now').textContent = `${v.kelvin} K`; const stop = (v.iso - 1) + (v.time - 4); $('#meter i').style.left = `${50 + clamp(stop, -3, 3) / 3 * 46}%`; dirty = true; };
  for (const k of ['iso', 'time', 'kelvin']) $(`#${k}`).addEventListener('input', e => { v[k] = +e.target.value; say(); if (still) { paint(3); bars(); } });
  $$('[data-tool]', box).forEach(b => b.addEventListener('click', () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); if (b.dataset.tool === 'zebra') tools.zebra = on ? .93 : 0; if (b.dataset.tool === 'peak') tools.peak = on ? .1 : 0; if (b.dataset.tool === 'heat') tools.heat = on; dirty = true; if (still) paint(3); }));
  fit(eye.canvas, 1200, () => { paint(3); bars(); }); say(); let n = 0, tick = 0; if (still) return; live(eye.canvas, s => { tick++; if (!dirty && tick % 3) return; paint(s); if (dirty || n++ % 6 === 0) bars(); dirty = false; }, 45);
});

// ---- retro cameras, effects, frames
part('#films', async box => {
  const eye = new Optics($('canvas', box), data.glsl), views = await Promise.all(['view-canal', 'view-night'].map(async n => eye.picture(await image(`/assets/${n}.webp`)))), state = { retro: 'gold', effect: 'none', frame: 'none' }, flash = $('.blink', box); let dirty = true;
  const look = () => { const r = data.retros.find(x => x.id === state.retro), e = data.effects.find(x => x.id === state.effect), f = data.frames.find(x => x.id === state.frame); return { grade: r?.grade ?? PLAIN, film: r?.film, fx: e?.kind ? [e.kind, .62, .55] : null, frame: f?.frame?.length ? f.frame : r?.film?.[14] ? [.06, .22, .06, .06, .955, .945, .915, 0] : null }; };
  const paint = s => eye.paint(state.effect === 'star' ? views[1] : views[0], { look: look(), seconds: s });
  const choose = (k, id) => { state[k] = id; press($$(`[data-${k}]`, box), $(`[data-${k}="${id}"]`, box)); const r = data.retros.find(x => x.id === state.retro); $('#film-note').textContent = r ? $(`[data-retro="${r.id}"]`).title : ''; dirty = true; if (!still) { flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go'); } else paint(3); };
  for (const k of ['retro', 'effect', 'frame']) $$(`[data-${k}]`, box).forEach(b => b.addEventListener('click', () => { hands = true; choose(k, k === 'retro' && state.retro === b.dataset.retro ? '' : b.dataset[k]); }));
  fit(eye.canvas, 1200, () => paint(3)); choose('retro', 'gold'); let hands = false, at = 2; if (still) return;
  live(eye.canvas, s => paint(s), 24); setInterval(() => { if (hands || document.hidden || !near(box)) return; at = (at + 1) % data.retros.length; choose('retro', data.retros[at].id); }, 3800);
});
const near = el => { const r = el.getBoundingClientRect(); return r.top < innerHeight * .8 && r.bottom > innerHeight * .2; };

// ---- night: more frames, less noise. The noise is added here on purpose, the arithmetic is honest: it falls as the root of their number.
part('#night', async box => {
  const c = $('canvas', box), g = c.getContext('2d'), photo = await image('/assets/view-night.webp'), W = 900, H = 600, N = 8, grain = []; c.width = W; c.height = H;
  g.drawImage(photo, 0, 180, 1500, 1000, 0, 0, W, H); const base = g.getImageData(0, 0, W, H), dark = new Float32Array(W * H * 3); for (let i = 0, j = 0; i < base.data.length; i += 4) for (let k = 0; k < 3; k++) dark[j++] = base.data[i + k] * .36;
  let seed = 9; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; for (let i = 0; i < 65536; i++) grain.push((rnd() + rnd() + rnd() + rnd() - 2) * 1.75);
  const sums = [], acc = new Float32Array(W * H * 3); for (let n = 1; n <= N; n++) { let o = Math.floor(rnd() * 65536); for (let i = 0; i < acc.length; i++) { o = (o + 1 + (i % 3 === 2 ? 7 : 0)) & 65535; acc[i] += grain[o] * (9 + Math.sqrt(dark[i]) * 1.5); if (i % (W * 3) === 0) o = Math.floor(rnd() * 65536); } if ([1, 2, 4, 8].includes(n)) sums.push([n, Float32Array.from(acc)]); }
  // The merged picture may be opened up: with one frame that would only show the noise.
  const show = k => { const [n, s] = sums[k], d = base.data, lift = 1.15 + k * .3; for (let i = 0, j = 0; i < d.length; i += 4) { for (let q = 0; q < 3; q++, j++) { const v = Math.max(0, dark[j] + s[j] / n) * lift; d[i + q] = v > 190 ? 190 + (v - 190) * .5 : v; } } g.putImageData(base, 0, 0); $('#frames-now').textContent = n; $$('.stack i', box).forEach((e, i) => e.classList.toggle('lit', i < n)); };
  const r = $('#frames'); let hands = false; r.addEventListener('input', () => { hands = true; show(+r.value); }); show(0); if (!still) setInterval(() => { if (hands || document.hidden || !near(box)) return; r.value = (+r.value + 1) % 4; show(+r.value); }, 1700); else { r.value = 3; show(3); }
});

// ---- panorama: strips are laid side by side as the phone turns
part('#pano', async box => {
  const c = $('canvas', box), g = c.getContext('2d'), wide = await image('/assets/place-dawn.webp'), hand = $('.hand', box), W = c.width = 1600, H = c.height = 420, slide = $('#turn'); let k = 0, hands = false;
  const draw = () => { g.fillStyle = '#0b0e18'; g.fillRect(0, 0, W, H); const seen = 230 + k * (W - 230), sw = wide.width, sh = sw * H / W; g.drawImage(wide, 0, wide.height - sh - 60, sw * seen / W, sh, 0, 0, seen, H); g.fillStyle = '#ffffff24'; for (let x = 230; x < seen - 8; x += 34) g.fillRect(x, 0, 1, H); hand.style.left = `${(seen - 115) / W * 100}%`; box.classList.toggle('done', k > .985); };
  slide.addEventListener('input', () => { hands = true; k = slide.value / 100; draw(); }); draw(); if (still) { k = 1; draw(); return; } live(c, (s, dt) => { if (hands) return; const t = s % 9; k = t < 6 ? t / 6 : 1; k = k * k * (3 - 2 * k); slide.value = k * 100; draw(); }, 50);
});

// ---- splices of films
part('#cuts', async box => {
  const eye = new Optics($('canvas', box), data.glsl), pics = await Promise.all(['view-canal', 'view-dawn', 'view-night'].map(async n => eye.picture(await image(`/assets/${n}.webp`)))), kinds = ['', 'black', 'white', 'zoom', 'whip', 'spin', 'glitch']; let kind = 'zoom', stage, t = 0, hands = false; const line = $('.line b', box);
  const size = () => { stage = eye.sheet(eye.canvas.width, eye.canvas.height); }, paint = s => { const LONG = 2.1, HALF = .34, at = s / LONG, n = Math.floor(at), p = s - n * LONG, come = clamp(1 - p / HALF, 0, 1), go = clamp(1 - (LONG - p) / HALF, 0, 1), e = Math.max(come, go), drift = .86 - .05 * Math.sin(p * .7), w = eye.canvas.width / eye.canvas.height, pic = pics[n % 3], o = pic.w / pic.h, c = o > w ? [w / o, 1] : [1, o / w];
    eye.paint(pic, { target: stage, crop: c.map(x => x * drift) }); eye.run('cut', null, { uPic: stage.t }, { uHow: [kinds.indexOf(kind), kind ? e : 0, go > come ? 1 : -1, w] }); line.style.left = `${at % 3 / 3 * 100}%`; };
  $$('[data-cut]', box).forEach(b => b.addEventListener('click', () => { hands = true; kind = b.dataset.cut; press($$('[data-cut]', box), b); t = 2.1 * Math.floor(t / 2.1) + 1.35; if (still) paint(1.95); }));
  fit(eye.canvas, 1100, () => { size(); paint(t); }); if (still) { paint(1.95); return; } let count = 0, last = 0; live(eye.canvas, (_, dt) => { t += dt; paint(t); const n = Math.floor(t / 2.1); if (!hands && n !== last && n % 2 === 0) { count++; const all = $$('[data-cut]', box); kind = all[(count + 1) % all.length].dataset.cut; press(all, $(`[data-cut="${kind}"]`, box)); } last = n; }, 50);
});

// ---- poses
part('#poses', box => { const say = $('#pose-say'), all = $$('[data-pose]', box); const go = b => { press(all, b); say.textContent = b.title; }; all.forEach(b => b.addEventListener('click', () => go(b))); go(all[0]); });

// ---- the version that lies ready
const meta = $('#meta'); if (meta) fetch(meta.dataset.from).then(r => r.json()).then(r => { const v = /\d+\.\d+\.\d+/.exec(r.name ?? '')?.[0], a = r.assets?.find(x => x.name.endsWith('.apk')); if (v && a) meta.textContent = words.meta.replace('{}', v).replace('{}', Math.round(a.size / 1e6)); }).catch(() => undefined);
// Things come up once as they are reached.
if (!still) { const o = new IntersectionObserver(l => l.forEach(e => { if (e.isIntersecting) { e.target.classList.add('up'); o.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' }); $$('.rise').forEach(e => { if (e.getBoundingClientRect().top > innerHeight) { e.classList.add('down'); o.observe(e); } }); }
