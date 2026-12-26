import { Film } from './engine.js';
import { $, $$, engine, faces, hand, jpeg, photo, picture, save, still, words } from './studio/shared.js';
$$('[data-lang]').forEach(a => a.addEventListener('click', () => { try { localStorage.setItem('lang', a.dataset.lang); } catch { /* private window */ } }));

// Strip of the menu: the lit frame shows where you are.
const frames = $('#top') ? $$('.reelnav a') : [];
if (frames.length) { const seen = new Map(), lit = new IntersectionObserver(list => { for (const e of list) seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio * e.boundingClientRect.height : 0); const top = [...seen].sort((a, b) => b[1] - a[1])[0]; frames.forEach(f => f.classList.toggle('lit', top?.[1] > 0 && f.dataset.spy === top[0])); }, { threshold: [0, .1, .25, .5, .75, 1], rootMargin: '-90px 0px -30% 0px' }); frames.forEach(f => { const el = $(`#${f.dataset.spy}`); if (el) lit.observe(el); }); }
const sheet = $('#sheet'); $('#menu')?.addEventListener('click', () => sheet.showModal()); sheet?.addEventListener('click', e => { if (e.target === sheet || e.target.closest('a,.shut')) sheet.close(); });
const tongues = $('.tongues'); addEventListener('click', e => { if (tongues?.open && !tongues.contains(e.target)) tongues.open = false; }); addEventListener('keydown', e => { if (e.key === 'Escape' && tongues?.open) { tongues.open = false; $('summary', tongues).focus(); } });

// Time machine: one photo, any year.
const machine = $('#machine');
if (machine) Promise.all([engine(), import('./studio/picture.js'), faces()]).then(async ([data, { Darkroom, canvas, fresh }]) => {
  const table = $('canvas', machine), g = table.getContext('2d'), dial = $('#year'), drum = $$('#drum b'), flash = $('.blink', machine), eras = JSON.parse($('#eras').textContent), room = new Darkroom(data), page = canvas(8, 8);
  let shot = await picture('/assets/duo-me.webp'), year = +dial.value, seen = false, last = -1, own = false, sheetMode = null, dirty = true;
  const era = y => eras.filter(e => e[0] <= y).pop(), edit = y => ({ ...fresh(), look: era(y)[1], ratio: '4:5', stamp: y >= 1980 && y < 2000 ? room.camera(era(y)[1]).kind === 'tape' ? 'tape' : 'date' : 'none', paper: y < 1930 ? 'white' : 'none' }), day = y => { const d = new Date(); d.setFullYear(y); return d; };
  const set = y => { const was = era(year)[1]; year = Math.round(y); dirty = true; sheetMode = null; String(year).split('').forEach((d, i) => { drum[i].style.setProperty('--d', d); }); dial.setAttribute('aria-valuetext', `${year}, ${room.camera(era(year)[1]).name}`); $('#era-name').textContent = room.camera(era(year)[1]).name; $('#era-note').textContent = room.camera(era(year)[1]).note; if (was !== era(year)[1] && !still) { flash.classList.remove('go'); void flash.offsetWidth; flash.classList.add('go'); } };
  dial.addEventListener('input', () => set(dial.value));
  const draw = now => {
    if (!seen || document.hidden) return; requestAnimationFrame(draw); const fps = Math.min(30, room.camera(era(year)[1]).fps || 30), n = Math.floor(now / 1000 * fps); if (sheetMode && !dirty || (n === last || still) && !dirty) return; last = n; dirty = false;
    const c = sheetMode ?? room.render(shot, edit(year), { most: 900, time: still ? 3.37 : n / fps, at: day(year), shown: now / 1000 % 3600, into: page }); if (table.width !== c.width || table.height !== c.height) { table.width = c.width; table.height = c.height; } g.drawImage(c, 0, 0);
  };
  const take = async f => { if (!f) return; try { shot = await photo(f, 3000); own = true; machine.classList.add('own'); set(year); $('#machine-say').textContent = ''; } catch (e) { console.warn(e); $('#machine-say').textContent = words.badFile.replace('{}', f.name); } };
  $$('.send-photo').forEach(i => i.addEventListener('change', async () => { const f = i.files[0]; if (i.dataset.year) { dial.value = i.dataset.year; set(i.dataset.year); } machine.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'center' }); await take(f); i.value = ''; }));
  machine.addEventListener('dragover', e => e.preventDefault()); machine.addEventListener('drop', e => { e.preventDefault(); take(e.dataTransfer.files[0]); });
  $('#keep').addEventListener('click', async () => save(await jpeg(sheetMode ?? room.render(shot, edit(year), { most: 2400, at: day(year) })), `yai-${sheetMode ? '9' : year}.jpg`));
  // Nine frames come up one after another, as in a tray with developer.
  $('#nine').addEventListener('click', async () => {
    const years = [1895, 1920, 1937, 1959, 1970, 1984, 1991, 2003, 2012], w = 460, h = 575, gap = 20, c = canvas(w * 3 + gap * 4, (h + 54) * 3 + gap * 2 + 60), q = c.getContext('2d'); q.fillStyle = '#150d0a'; q.fillRect(0, 0, c.width, c.height); q.fillStyle = '#ffb347'; q.font = '600 26px Onest'; q.fillText('YAi RETRO CAMERA', gap, c.height - 26); q.textAlign = 'right'; q.fillText('yaicam.pages.dev', c.width - gap, c.height - 26);
    for (const [i, y] of years.entries()) { const made = room.render(shot, { ...edit(y), paper: 'none' }, { size: [w, h], at: day(y) }), x = gap + (w + gap) * (i % 3), t = gap + (h + 54) * Math.floor(i / 3); q.drawImage(made, x, t); q.textAlign = 'left'; q.font = '30px Dela'; q.fillText(String(y), x, t + h + 36); sheetMode = c; dirty = true; if (!still) await new Promise(r => setTimeout(r, 190)); }
  });
  $('#onward').addEventListener('click', async e => { if (!own) return; e.preventDefault(); const c = canvas(shot.width, shot.height); c.getContext('2d').drawImage(shot, 0, 0); try { await hand.give(await jpeg(c)); } catch (x) { console.warn(x); } location.href = e.currentTarget?.href ?? $('#onward').href; });
  new IntersectionObserver(e => { const was = seen; seen = e[0].isIntersecting; if (seen && !was) requestAnimationFrame(draw); }, { rootMargin: '200px' }).observe(machine); document.addEventListener('visibilitychange', () => { if (!document.hidden && seen) requestAnimationFrame(draw); });
  set(year); dial.disabled = false;
}).catch(e => console.warn('machine', e));

// First screen. The library is heavy, so it comes after the text.
const strip = $('#reel');
if (strip) Promise.all([import('./reel.js'), picture('/assets/frames.webp'), document.fonts?.load('600 19px Onest').catch(() => 0)]).then(([m, image]) => {
  const film = m.reel(strip, image, still), years = $('#years');
  if (years && !still) { years.className = 'years'; years.innerHTML = [...years.textContent].map(d => `<span><b style="--d:${d}">${[...'0123456789'].map(n => `<i>${n}</i>`).join('')}</b></span>`).join(''); }
  const drums = $$('#years b'), turn = y => { String(y).split('').forEach((d, i) => drums[i].style.setProperty('--d', d)); film.era(y); };
  strip.classList.add('on');
  if (still || !drums.length) return;
  // The year rolls back from today to 1988, and then the film travels on by itself while the first screen is in sight.
  const stops = [1988, 1924, 1955, 1974, 1988, 1997, 2004]; let at = 0;
  turn(new Date().getFullYear()); setTimeout(() => turn(1988), 1100);
  setInterval(() => { if (document.hidden || scrollY > innerHeight * .7) return; at = (at + 1) % stops.length; turn(stops[at]); }, 5200);
}).catch(e => console.warn('reel', e));

// Live viewfinder.
const finder = $('#finder');
if (finder) engine().then(async data => {
  const canvas = $('canvas', finder), cameras = data.cameras, rec = $('.rec', finder), count = $('.rec b', finder), name = $('#camera-name'), note = $('#camera-note');
  let film; try { film = new Film(canvas, data); } catch (e) { console.warn(e); $('.finder-off').hidden = false; canvas.hidden = true; return; }
  let camera = cameras.find(c => c.id === 'film-8'), plain = false, seen = false, last = -1, touched = still, stream, dirty = true;
  const spots = { canal: -1.26, dawn: -1.1, night: .68 }, began = performance.now();
  const size = () => { const w = Math.round(Math.min(960, canvas.clientWidth * Math.min(devicePixelRatio, 1.6)) / 2) * 2, h = Math.round(w * canvas.clientHeight / canvas.clientWidth / 2) * 2; if (w && (canvas.width !== w || canvas.height !== h)) { film.size(w, h); dirty = true; } };
  const place = async id => { const image = await picture(`/assets/place-${id}.webp`); stop(); film.look.yaw = spots[id]; film.look.pitch = .05; film.show(image, 'room'); dirty = true; $$('[data-place]').forEach(b => b.setAttribute('aria-pressed', b.dataset.place === id)); };
  const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = undefined; $('#mine').setAttribute('aria-pressed', 'false'); $('#photo').removeAttribute('data-on'); };
  const loose = () => $$('[data-place]').forEach(b => b.setAttribute('aria-pressed', 'false'));
  const held = $('#held'), wink = $('.blink', finder);
  const pick = id => { camera = cameras.find(c => c.id === id); name.textContent = camera.name; note.textContent = camera.note; rec.hidden = camera.kind !== 'tape'; dirty = true; $$('.look').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id));
    // The finder wears the camera's own colours, and its body stands next to it.
    const own = $(`.look[data-id="${id}"]`); if (!own) return;
    const [plate, , leather] = own.dataset.skin.split(','), body = $('i.body', own); finder.style.setProperty('--plate', plate); finder.style.setProperty('--leather', leather);
    held.hidden = !body; if (body) held.style.backgroundPosition = body.style.backgroundPosition;
    if (!still) for (const e of [held, wink]) { e.classList.remove('go'); void e.offsetWidth; e.classList.add('go'); } };
  const group = n => { $$('[data-group]').forEach(x => x.setAttribute('aria-pressed', x.dataset.group === String(n))); $$('.look').forEach(l => { l.hidden = l.dataset.set !== String(n); }); };
  $$('.look').forEach(b => b.addEventListener('click', () => pick(b.dataset.id)));
  $$('[data-pick]').forEach(b => b.addEventListener('click', () => { const own = $(`.look[data-id="${b.dataset.pick}"]`); guide = false; group(own.dataset.set); pick(b.dataset.pick); own.scrollIntoView({ block: 'nearest', inline: 'center' }); $('#try').scrollIntoView({ behavior: still ? 'auto' : 'smooth' }); }));
  // Until somebody touches it, the finder shows by itself what it can do.
  const tour = ['film-8', 'infra-69', 'vhs-80', 'red-84', 'noir-47', 'violet-14', 'golden-77', 'silent-20', 'neon-84']; let guide = !still, stop_ = 0;
  $('#try').addEventListener('pointerdown', () => { guide = false; }, { passive: true }); $('#try').addEventListener('keydown', () => { guide = false; });
  setInterval(() => { if (!guide || !seen || document.hidden) return; stop_ = (stop_ + 1) % tour.length; const own = $(`.look[data-id="${tour[stop_]}"]`); group(own.dataset.set); pick(tour[stop_]); }, 4200);
  $$('[data-group]').forEach(b => b.addEventListener('click', () => { group(b.dataset.group); $('.looks').scrollTo({ left: 0, top: 0 }); }));
  $$('[data-place]').forEach(b => b.addEventListener('click', () => place(b.dataset.place)));
  $('#mine').addEventListener('click', async () => {
    if (stream) { place('canal'); return; }
    try {
      const mine = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 } } });
      const video = document.createElement('video'); video.muted = true; video.playsInline = true; video.srcObject = mine; await video.play();
      stop(); loose(); stream = mine; film.show(video, 'flat', true); $('#mine').setAttribute('aria-pressed', 'true'); $('#trouble').textContent = '';
    } catch (e) { console.warn(e); $('#trouble').textContent = words.noCamera; }
  });
  $('#photo input').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; const own = await createImageBitmap(f, { imageOrientation: 'from-image' }).catch(() => null); if (!own) return; const k = Math.min(1, 2048 / Math.max(own.width, own.height)), c = document.createElement('canvas'); c.width = own.width * k; c.height = own.height * k; c.getContext('2d').drawImage(own, 0, 0, c.width, c.height); stop(); loose(); film.show(c, 'flat'); $('#photo').setAttribute('data-on', ''); dirty = true; e.target.value = ''; });
  $('#save').addEventListener('click', () => canvas.toBlob(b => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `yai-retro-${camera.id}.jpg`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/jpeg', .92));
  const hold = $('#compare'), bare = on => { plain = on; dirty = true; };
  hold.addEventListener('pointerdown', () => bare(true)); for (const n of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) hold.addEventListener(n, () => bare(false));
  hold.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); bare(true); } }); hold.addEventListener('keyup', () => bare(false));
  let from;
  canvas.addEventListener('pointerdown', e => { from = [e.clientX, e.clientY]; touched = true; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => { if (!from) return; const k = 1.5 / canvas.clientHeight, l = film.look; l.yaw -= (e.clientX - from[0]) * k; l.pitch = Math.max(-.42, Math.min(.5, l.pitch + (e.clientY - from[1]) * k)); from = [e.clientX, e.clientY]; dirty = true; });
  for (const n of ['pointerup', 'pointercancel']) canvas.addEventListener(n, () => { from = undefined; });
  canvas.addEventListener('keydown', e => { const m = { ArrowLeft: [-.09, 0], ArrowRight: [.09, 0], ArrowUp: [0, .06], ArrowDown: [0, -.06] }[e.key]; if (!m) return; e.preventDefault(); touched = true; dirty = true; film.look.yaw += m[0]; film.look.pitch = Math.max(-.42, Math.min(.5, film.look.pitch + m[1])); });
  const clean = cameras.find(c => c.id === 'clean');
  const loop = now => {
    if (!seen || document.hidden) return;
    requestAnimationFrame(loop);
    // Every camera moves at its own number of frames a second, as it does in the app.
    const t = (now - began) / 1000, n = Math.floor(t * camera.fps);
    if (n === last || still && !dirty && !stream) return;
    last = n; dirty = false;
    if (!touched) film.look.yaw += Math.cos(t * .35) * .0022 * 30 / camera.fps;
    film.draw(plain ? clean : camera, still ? 3.37 : n / camera.fps);
    count.textContent = [t / 3600, t / 60 % 60, t % 60].map((v, i) => String(Math.floor(v)).padStart(i ? 2 : 1, '0')).join(':');
  };
  new IntersectionObserver(e => { const was = seen; seen = e[0].isIntersecting; if (seen && !was) { size(); requestAnimationFrame(loop); } }, { rootMargin: '120px' }).observe(canvas);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && seen) requestAnimationFrame(loop); });
  new ResizeObserver(size).observe(canvas);
  size(); await place('canal'); pick('film-8'); film.draw(camera, 3.37);
}).catch(e => console.warn('finder', e));

// One video with pauses.
const tape = $('#tape');
if (tape) {
  const line = $('.tape-line', tape), roll = $('#roll'), turn = $('#turn'), done = $('#done'), status = $('#tape-status');
  let on = false, side = 'view', parts = [], timer;
  const total = () => parts.reduce((a, p) => a + p.ms, 0), sec = () => (total() / 1000).toFixed(1).replace('.', words.comma);
  const draw = () => { line.innerHTML = parts.map(p => `<span class="${p.side}" style="flex-grow:${Math.max(300, p.ms)}">${p.ms > 700 ? words[p.side] : ''}</span>`).join(''); status.textContent = parts.length ? words.sec.replace('{}', sec()) : words.tapeEmpty; };
  const set = go => { on = go; clearInterval(timer); if (go) { line.classList.remove('whole'); parts.push({ side, ms: 0 }); timer = setInterval(() => { parts[parts.length - 1].ms += 100; if (total() > 30000) set(false); draw(); }, 100); } roll.textContent = go ? words.pause : words.rec; roll.classList.toggle('going', go); done.disabled = go || !parts.length; draw(); };
  roll.addEventListener('click', () => { if (line.classList.contains('whole')) parts = []; set(!on); });
  turn.addEventListener('click', () => { const was = on; if (was) set(false); side = side === 'view' ? 'me' : 'view'; tape.dataset.side = side; if (was) set(true); });
  done.addEventListener('click', () => { status.textContent = words.oneFile.replace('{}', sec()); line.innerHTML = '<span class="view" style="flex-grow:1"></span>'; line.classList.add('whole'); done.disabled = true; });
  draw();
}

// Two cameras.
const duo = $('#duo');
if (duo) {
  const swap = () => duo.classList.toggle('swapped');
  $$('[data-layout]').forEach(b => b.addEventListener('click', () => { duo.dataset.kind = b.dataset.layout; $$('[data-layout]').forEach(x => x.setAttribute('aria-pressed', x === b)); }));
  duo.addEventListener('click', swap);
}

// Phones on a carousel.
const ring = $('#ring');
if (ring) {
  const phones = $$('figure', ring); let at = 0, from;
  const lay = (drag = 0) => phones.forEach((p, i) => { const d = i - at + drag, a = Math.abs(d); p.style.transform = `translateX(${d * 74 - Math.sign(d) * Math.min(a, 1) * 4}%) translateZ(${-Math.min(a, 3) * 190}px) rotateY(${Math.max(-1, Math.min(1, d)) * -38}deg)`; p.style.opacity = a > 2.6 ? 0 : 1; p.style.zIndex = 20 - Math.round(a * 2); p.setAttribute('aria-hidden', Math.round(a) > 0); });
  const go = n => { at = Math.max(0, Math.min(phones.length - 1, n)); lay(); $('#ring-prev').disabled = at === 0; $('#ring-next').disabled = at === phones.length - 1; };
  $('#ring-prev').addEventListener('click', () => go(at - 1)); $('#ring-next').addEventListener('click', () => go(at + 1));
  ring.addEventListener('pointerdown', e => { from = e.clientX; ring.classList.add('held'); });
  addEventListener('pointermove', e => { if (from !== undefined) lay((e.clientX - from) / 260); });
  for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { if (from === undefined) return; const d = (e.clientX - from) / 260; from = undefined; ring.classList.remove('held'); go(at - Math.round(Math.abs(d) > .18 && Math.abs(d) < .5 ? Math.sign(d) : d)); });
  go(2);
}

// The version comes from the same file the app looks at, so it is never out of date.
const meta = $('#meta');
if (meta) fetch('https://raw.githubusercontent.com/eai-apps/YAi-Retro-Camera/ota/apk.json', { cache: 'no-cache' }).then(r => r.json()).then(v => {
  if (!/^[\d.]{3,12}$/.test(v.version) || !/^[0-9a-f]{64}$/.test(v.sha256)) return;
  meta.textContent = words.getMeta.replace('{}', v.version).replace('{}', Math.round(v.size / 1e6)); $('#sum').textContent = v.sha256; $('#sum-box').hidden = false;
}).catch(() => undefined);

// A hundred looks: the text is copied, the picture is made on the person's own page of ChatGPT, Gemini or Flow.
const looks100 = $('#prompts');
if (looks100) {
  const told = $('#told'), file = $('#own-photo'), where = () => $('#where [aria-pressed=true]'); let timer, waiting = '', mine = null;
  const say = text => { told.textContent = text; told.hidden = false; clearTimeout(timer); timer = setTimeout(() => { told.hidden = true; }, 5000); };
  const show = kind => { if (!$(`[data-kind="${kind}"]`)) return; $$('#kinds button').forEach(b => b.setAttribute('aria-pressed', b.dataset.kind === kind)); $$('.recipe').forEach(c => { c.hidden = c.dataset.group !== kind; }); };
  const choose = id => { const b = $(`[data-where="${id}"]`); if (!b) return; $$('#where button').forEach(x => x.setAttribute('aria-pressed', x === b)); $$('[data-act=go] span').forEach(s => { s.textContent = `${s.dataset.text ??= s.textContent} ${b.textContent}`; }); try { localStorage.setItem('ai', id); } catch { /* private window */ } };
  let last = 'chatgpt'; try { last = localStorage.getItem('ai') || last; } catch { /* private window */ } choose(last);
  $('#where').addEventListener('click', e => { const b = e.target.closest('[data-where]'); if (b) choose(b.dataset.where); });
  $('#kinds').addEventListener('click', e => { const b = e.target.closest('[data-kind]'); if (!b) return; show(b.dataset.kind); history.replaceState(null, '', `#${b.dataset.kind}`); if ($('#recipes').getBoundingClientRect().top < 0) $('#kinds').scrollIntoView(); });
  const arrive = () => { const at = decodeURIComponent(location.hash.slice(1)), one = at.startsWith('p-') && document.getElementById(at); if (one) { show(one.dataset.group); one.scrollIntoView({ block: 'center' }); } else if (at) { show(at); if ($(`[data-kind="${CSS.escape(at)}"]`)) $('#kinds').scrollIntoView(); } };
  arrive(); addEventListener('hashchange', arrive);
  const copy = async text => { try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); } };
  // Phones can hand a photo and a text to an installed app; the photo does not pass through us.
  const can = (() => { try { return matchMedia('(pointer:coarse)').matches && !!navigator.canShare?.({ files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] }); } catch { return false; } })();
  if (can) $$('[data-act=photo]').forEach(b => { b.hidden = false; });
  const share = async () => { try { await copy(waiting); await navigator.share({ files: [mine], text: waiting }); mine = null; say(told.dataset.share); } catch (e) { if (e.name === 'NotAllowedError') say(told.dataset.again); else mine = null; } };
  file.addEventListener('change', () => { mine = file.files[0] ?? null; file.value = ''; if (mine) void share(); });
  $('#recipes').addEventListener('click', e => {
    const b = e.target.closest('[data-act]'); if (!b) return; const text = $('details p', b.closest('.recipe')).textContent;
    if (b.dataset.act === 'photo') { waiting = text; if (mine) void share(); else file.click(); return; }
    void copy(text).then(() => say(told.dataset.done)); if (b.dataset.act === 'go') window.open(where().dataset.url, '_blank', 'noopener');
  });
}
