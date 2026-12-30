// The first page: one table, photographed by both cameras at once.
import { Film } from './engine.js';
import { fit, image, live, Optics } from './optics.js';
import data from './pro-data.json';
const $ = q => document.querySelector(q), still = matchMedia('(prefers-reduced-motion: reduce)').matches, hub = $('#hub');
document.querySelectorAll('[data-lang]').forEach(a => a.addEventListener('click', () => { try { localStorage.setItem('lang', a.dataset.lang); } catch { /* private window */ } }));
const tongues = $('.tongues'); addEventListener('click', e => { if (tongues?.open && !tongues.contains(e.target)) tongues.open = false; });

// The seam between the cameras follows the hand; left alone it breathes.
let want = .5, cut = .5, touched = 0, leaving = null; const tall = () => innerWidth / innerHeight < .9;
const put = v => { hub.style.setProperty('--cut', `${v * 100}%`); };
hub.addEventListener('pointermove', e => { if (leaving || e.pointerType === 'touch') return; const at = tall() ? e.clientY / innerHeight : e.clientX / innerWidth; touched = performance.now(); want = at < .5 ? .64 : .36; }, { passive: true });
document.querySelectorAll('.side').forEach(a => { a.addEventListener('focus', () => { touched = performance.now() + 4000; want = a.id === 'to-pro' ? .64 : .36; }); a.addEventListener('click', e => { if (e.metaKey || e.ctrlKey || e.shiftKey || still) return; e.preventDefault(); leaving = a.href; want = a.id === 'to-pro' ? 1.02 : -.02; hub.classList.add('leaving'); setTimeout(() => { location.href = leaving; }, 620); }); });
addEventListener('pageshow', () => { leaving = null; want = .5; hub.classList.remove('leaving'); });
let last = 0; const move = now => { const dt = Math.min(.05, (now - last) / 1000); last = now; if (!leaving && !still && now - touched > 2600) want = .5 + Math.sin(now / 2600) * .045; cut += (want - cut) * (1 - Math.exp(-dt * (leaving ? 9 : 5))); put(cut); requestAnimationFrame(move); }; put(.5); if (!still) requestAnimationFrame(move);

Promise.all([image('/assets/pro/desk.webp'), image('/assets/pro/desk-map.webp')]).then(([desk, depth]) => {
  const pro = new Optics($('#pro-view'), data.glsl), pic = pro.picture(desk), map = pro.map(desk, depth), stops = [[.46, .66], [.17, .68], [.88, .82], [.55, .13], [.83, .59]].map(p => map.at(...p)); let focus = stops[0];
  const crop = () => { const w = pro.canvas.width / pro.canvas.height, own = pic.w / pic.h; return own > w ? [w / own, 1] : [1, own / w]; };
  const paint = () => { pro.paint(pic, { soft: pro.lens(pic, map, focus, .9, 520), crop: crop() }); };
  fit(pro.canvas, 1500, paint); hub.classList.add('on'); if (still) return;
  live(pro.canvas, (s, dt) => { const to = stops[Math.floor(s / 3.4) % stops.length]; if (Math.abs(to - focus) < .002) return; focus += (to - focus) * (1 - Math.exp(-dt / .4)); paint(); }, 40);
}).catch(e => { console.warn('pro', e); hub.classList.add('plain'); });

fetch(`/assets/engine-${document.documentElement.lang}.json`).then(r => r.json()).then(async engine => {
  const canvas = $('#retro-view'), film = new Film(canvas, engine), names = $('#retro-name'), tour = ['film-8', 'golden-77', 'vhs-80', 'violet-14', 'neon-84'].map(id => engine.cameras.find(c => c.id === id)).filter(Boolean); let at = 0;
  const size = () => { const k = Math.min(1, 1100 / Math.max(canvas.clientWidth, canvas.clientHeight)); film.size(Math.round(canvas.clientWidth * k / 2) * 2, Math.round(canvas.clientHeight * k / 2) * 2); film.draw(tour[at], 3.4); };
  film.show(await image('/assets/pro/desk.webp'), 'flat'); new ResizeObserver(size).observe(canvas); size(); names.textContent = tour[0].name; if (still) return;
  setInterval(() => { if (document.hidden) return; at = (at + 1) % tour.length; names.textContent = tour[at].name; hub.classList.remove('click'); void hub.offsetWidth; hub.classList.add('click'); }, 3600);
  live(canvas, s => film.draw(tour[at], s % 3600), 24);
}).catch(e => console.warn('retro', e));
