export const $ = (q, el = document) => el.querySelector(q), $$ = (q, el = document) => [...el.querySelectorAll(q)];
export const words = JSON.parse($('#words').textContent), still = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const picture = src => new Promise((done, fail) => { const i = new Image(); i.onload = () => done(i); i.onerror = fail; i.src = src; });
export const engine = () => engine.data ??= fetch(`/assets/engine-${document.documentElement.lang}.json`).then(r => r.json());
export const faces = () => Promise.all([['DSEG', '88'], ['Pixelify', 'REC рек'], ['Caveat', 'лето so'], ['Dela', 'Лето So'], ['Onest', 'YAi']].map(([f, t]) => document.fonts.load(`40px ${f}`, t).catch(() => 0)));
/** Photo of any size and turn -> canvas not larger than the browser can hold. */
export async function photo(file, most = 6000) { const b = await createImageBitmap(file, { imageOrientation: 'from-image' }), k = Math.min(1, most / Math.max(b.width, b.height), Math.sqrt(24e6 / (b.width * b.height))), c = document.createElement('canvas'); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(b, 0, 0, c.width, c.height); b.close(); return c; }
export const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); };
export const jpeg = (c, png) => new Promise((done, fail) => c.toBlob(b => b ? done(b) : fail(Error('memory')), png ? 'image/png' : 'image/jpeg', .93));
/** The sheet slides out of the frame counter: a photo travels from the front page to the studio inside the browser. */
const box = () => caches.open('yai-hand-1');
export const hand = { give: async blob => (await box()).put('/hand', new Response(blob)), take: async () => { const b = await box(), r = await b.match('/hand'); if (!r) return null; await b.delete('/hand'); return r.blob(); } };
