// node build.mjs -> dist. Cameras, stories, app words and release notes come from the app itself, so the site never lags behind.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import QR from 'qrcode';
import { all, history, how, langs, policy, t as texts } from './src/text.mjs';
const require = createRequire(import.meta.url), here = path.dirname(fileURLToPath(import.meta.url)), app = path.join(here, '..'), out = path.join(here, 'dist');
const HOME = 'https://yaicam.pages.dev', REPO = 'https://github.com/eai-apps/YAi-Retro-Camera', APK = `${REPO}/releases/latest/download/YAi-Retro-Camera.apk`;
const read = f => fs.readFileSync(path.join(app, f), 'utf8'), ts = require('typescript');
const load = f => { const m = {}; new Function('exports', 'require', ts.transpile(read(f), { module: 1, target: 7 }))(m, () => ({})); return m; };
const { cameras } = load('src/cameras/catalog.ts'), { stories } = load('src/features/extras.ts'), release = JSON.parse(read('src/release.json')), words = JSON.parse(read('src/i18n/words.json')).texts;
const engine = require(path.join(app, 'scripts/generate-shaders.cjs'));
const missing = new Set();
const app_ = (text, l) => { if (!l || !/[А-Яа-яЁё]/.test(text)) return text; const w = words[text]?.[l - 1]; if (!w) missing.add(text); return w ?? text; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const uniform = n => 'u' + n[0].toUpperCase() + n.slice(1);
const groups = ['Кино', 'Плёнка', 'Кассета и цифра', 'Старые телефоны', 'Фильтры', 'Фотосессия', 'Необычные'];
const dirOf = i => i ? `/${langs[i][0]}/` : '/';

fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(path.join(out, 'assets'), { recursive: true });
fs.cpSync(path.join(here, 'assets'), path.join(out, 'assets'), { recursive: true });
fs.copyFileSync(path.join(app, 'assets/brand/icon.png'), path.join(out, 'assets/icon.png'));
fs.writeFileSync(path.join(out, '_headers'), '/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: DENY\n/js/*\n  Cache-Control: public, max-age=31536000, immutable\n/assets/*\n  Cache-Control: public, max-age=86400\n');
const js = await build({ entryPoints: [path.join(here, 'src/main.js')], bundle: true, splitting: true, format: 'esm', minify: true, outdir: path.join(out, 'js'), entryNames: '[name]-[hash]', chunkNames: '[name]-[hash]', metafile: true, target: 'es2021' });
const main = '/js/' + path.basename(Object.keys(js.metafile.outputs).find(f => js.metafile.outputs[f].entryPoint?.endsWith('main.js')));
const css = (await build({ stdin: { contents: fs.readFileSync(path.join(here, 'src/style.css'), 'utf8'), loader: 'css' }, minify: true, write: false })).outputFiles[0].text;
const qr = await QR.toString(`${HOME}/#get`, { type: 'svg', margin: 0, color: { dark: '#0E1536', light: '#0000' } });
// The same text of the film shader as in the app; only the way it reads the picture is for a browser.
const fragment = engine.glsl.replace(/vec3 tex\(vec2 uv\).*/, 'vec3 tex(vec2 uv){return texture2D(uTexSampler,clamp(uv,0.0,1.0)).rgb;}').replace('decode(film(', '(film(');

const page = (l, title, description, body, at) => `<!doctype html><html lang="${langs[l][0]}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}"><meta name="theme-color" content="#14204F"><link rel="icon" href="/assets/icon.png"><link rel="apple-touch-icon" href="/assets/icon.png">
<link rel="canonical" href="${HOME}${dirOf(l)}${at}">${langs.map(([id], i) => `<link rel="alternate" hreflang="${id}" href="${HOME}${dirOf(i)}${at}">`).join('')}<link rel="alternate" hreflang="x-default" href="${HOME}/en/${at}">
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:image" content="${HOME}/assets/share.jpg"><meta property="og:type" content="website"><meta name="twitter:card" content="summary_large_image">
${l ? '' : `<script>try{var k=['ru','de','en','uk'],s=localStorage.getItem('lang'),n=(navigator.language||'ru').slice(0,2),w=k.includes(s)?s:k.includes(n)?n:['be','kk','ky','uz','tg','hy','az','ka'].includes(n)?'ru':'en';if(w!=='ru')location.replace('/'+w+'/${at}'+location.hash)}catch(e){}</script>`}
<link rel="preload" href="/assets/fonts/${l === 0 || l === 3 ? 'dela-cyrillic' : 'dela-latin'}.woff2" as="font" type="font/woff2" crossorigin><style>${css}</style></head><body>${body}</body></html>`;

const count = cameras.length;
langs.forEach(([code], l) => {
  const T = (k, ...v) => { let i = 0; return esc(texts[k][l]).replace(/\{\}/g, () => v[i++] ?? '{}'); }, A = s => esc(app_(s, l));
  const label = s => esc(s).replace(/\[\[(.+?)\]\]/g, (_, k) => `<b>${A(k)}</b>`);
  const lang = at => `<nav class="langs" aria-label="${T('language')}">${langs.map(([id, name], i) => `<a href="${dirOf(i)}${at}" lang="${id}" data-lang="${id}"${i === l ? ' aria-current="true"' : ''} title="${name}">${id === 'uk' ? 'UA' : id.toUpperCase()}</a>`).join('')}</nav>`;
  const story = stories.find(s => s.id === 'street-60'), long = story.shots.reduce((a, s) => a + s.sec, 0);
  const cell = id => { const i = cameras.findIndex(c => c.id === id); return `background-position:${(i % 10) / 9 * 100}% ${Math.floor(i / 10) / (Math.ceil(count / 10) - 1) * 100}%`; };
  const foot = `<footer><div class="wrap"><p>${T('footer')}</p><nav><a href="${dirOf(l)}privacy/">${T('privacy')}</a><a href="${REPO}/blob/beta/assets/LICENSES.md">${T('licences')}</a><a href="${REPO}">GitHub</a></nav></div></footer>`;
  const body = `<a class="skip" href="#try">${T('skip')}</a>
<header><a class="brand" href="#top"><img src="/assets/icon.png" width="36" height="36" alt="">YAi Retro Camera</a><nav class="menu"><a href="#try">${T('navTry')}</a><a href="#what">${T('navWhat')}</a><a href="#how">${T('navHow')}</a><a href="#news">${T('navNews')}</a></nav>${lang('')}<a class="button sun small" href="#get">${T('navGet')}</a></header>
<main id="top"><section class="hero"><canvas id="reel" aria-hidden="true"></canvas><div class="hero-text"><h1>${T('hero')}</h1><p>${T('heroText')}</p><div class="row"><a class="button sun" href="#get">${T('heroGet')}</a><a class="button line" href="#try">${T('heroTry')}</a></div></div></section>
<section class="try" id="try"><div class="wrap"><div class="head"><h2>${T('tryTitle')}</h2><p>${T('tryText')}</p></div>
<div class="demo"><div id="finder"><canvas tabindex="0" width="900" height="675" role="img" aria-label="${T('finder')}"></canvas><p class="finder-off" hidden>${T('noGl')}</p><div class="rec" hidden><i></i>REC <b>0:00:00</b></div></div>
<div class="panel"><div class="now" aria-live="polite"><strong id="camera-name"></strong><span id="camera-note"></span></div>
<div class="tabs">${groups.map((g, i) => `<button type="button" data-group="${i}" aria-pressed="${!i}">${A(g)}</button>`).join('')}</div>
<div class="looks">${groups.flatMap((g, i) => cameras.filter(c => c.group === g).map(c => `<button type="button" class="look" data-id="${c.id}" data-set="${i}" aria-pressed="false"${i ? ' hidden' : ''}><i style="${cell(c.id)}"></i>${A(c.name)}</button>`)).join('')}</div></div>
<div class="controls"><div class="row">${[['canal', 'placeCanal'], ['dawn', 'placeDawn'], ['night', 'placeNight']].map(([id, k]) => `<button type="button" class="chip" data-place="${id}" aria-pressed="false">${T(k)}</button>`).join('')}<button type="button" class="chip" id="mine" aria-pressed="false">${T('mine')}</button><label class="chip" id="photo">${T('myPhoto')}<input type="file" accept="image/*"></label></div>
<div class="row"><button type="button" class="chip dark" id="compare">${T('compare')}</button><button type="button" class="chip dark" id="save">${T('save')}</button></div></div></div>
<p class="fine">${T('private')} <span id="trouble" role="status"></span></p></div></section>
<section class="what" id="what"><div class="wrap">
<div class="pair"><div class="words"><h2>${T('pauseTitle')}</h2><p>${T('pauseText')}</p></div><div id="tape" data-side="view"><div class="tape-line"></div><p id="tape-status" role="status"></p><div class="row"><button type="button" class="button red" id="roll">${T('rec')}</button><button type="button" class="button ink" id="turn">${T('turn')}</button><button type="button" class="button ink" id="done" disabled>${T('done')}</button></div></div></div>
<div class="pair flip"><div class="words"><h2>${T('duoTitle')}</h2><p>${T('duoText')}</p><div class="row">${[['pip', 'window'], ['round', 'circle'], ['rows', 'rows'], ['sides', 'sides']].map(([id, k], i) => `<button type="button" class="chip dark" data-layout="${id}" aria-pressed="${!i}">${T(k)}</button>`).join('')}</div></div><button type="button" id="duo" data-kind="pip" aria-label="${T('swap')}"><img src="/assets/duo-view.webp" alt="" loading="lazy" width="720" height="960"><img src="/assets/duo-me.webp" alt="" loading="lazy" width="600" height="600"></button></div>
<div class="story"><div class="words"><h2>${T('storyTitle')}</h2><p>${T('storyText', stories.length)}</p></div><h3>${A(story.label)}, ${T('sec', long)}</h3><ol class="shots">${story.shots.map(s => `<li style="flex-grow:${s.sec}"><i style="${cell(s.camera)}"></i><b>${T('sec', s.sec)}</b><span>${A(s.text)}</span></li>`).join('')}</ol></div>
</div></section>
<section class="screens"><div class="wrap"><h2>${T('screensTitle')}</h2></div><div id="ring">${['camera', 'shelf', 'duo', 'words', 'story', 'cut', 'about'].map(n => `<figure><img src="/assets/screens/${code}-${n}.webp" alt="" loading="lazy" width="393" height="818" draggable="false"></figure>`).join('')}</div><div class="row center"><button type="button" class="button line" id="ring-prev">${T('prev')}</button><button type="button" class="button line" id="ring-next">${T('next')}</button></div></section>
<section class="all"><div class="wrap"><h2>${T('allTitle')}</h2><div class="lists">${all.map(([h, rows]) => `<div><h3>${esc(h[l])}</h3><ul>${rows.map(r => `<li>${esc(r[l])}</li>`).join('')}</ul></div>`).join('')}</div></div></section>
<section class="how" id="how"><div class="wrap"><h2>${T('howTitle')}</h2><div class="steps">${how.map(([h, rows], i) => `<details name="how"${i ? '' : ' open'}><summary>${esc(h[l])}</summary><ol>${rows.map(r => `<li>${label(r[l])}</li>`).join('')}</ol></details>`).join('')}</div></div></section>
<section class="get" id="get"><div class="wrap"><h2>${T('getTitle')}</h2><div class="stores"><div class="android"><h3>${T('getAndroid')}</h3><a class="button sun big" href="${APK}">${T('getButton')}</a><p id="meta">${T('getMeta', release.version, 154)}</p><p>${T('getNote')}</p><details id="sum-box" hidden><summary>${T('check')}</summary><code id="sum"></code></details></div><div class="qr">${qr}<p>${T('qr')}</p></div><div class="soon"><div><h3>${T('iphone')}</h3><p>${T('soon')}</p></div><div><h3>RuStore</h3><p>${T('soon')}</p></div></div></div></div></section>
<section class="news" id="news"><div class="wrap"><h2>${T('newsTitle')}</h2><h3>${release.version}</h3><ul>${release.notes.map(n => { const s = app_(n, l), k = s.indexOf(':'); return `<li>${k > 0 && k < 14 ? `<b>${esc(s.slice(0, k))}</b> ${esc(s.slice(k + 2)[0].toUpperCase() + s.slice(k + 3))}` : esc(s)}</li>`; }).join('')}</ul><details><summary>${T('older')}</summary>${history.map(([v, d, rows]) => `<h3>${v} <small>${d}</small></h3><ul>${rows.map(r => `<li>${esc(r[l])}</li>`).join('')}</ul>`).join('')}</details></div></section></main>${foot}
<script type="application/json" id="words">${JSON.stringify({ ...Object.fromEntries(['noCamera', 'rec', 'pause', 'view', 'me', 'oneFile', 'tapeEmpty', 'sec', 'getMeta'].map(k => [k, texts[k][l]])), comma: code === 'en' ? '.' : ',' }).replace(/</g, '\\u003c')}</script><script type="module" src="${main}"></script>`;
  const dir = path.join(out, l ? code : ''); fs.mkdirSync(path.join(dir, 'privacy'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), page(l, texts.title[l], texts.description[l], body, ''));
  fs.writeFileSync(path.join(dir, 'privacy/index.html'), page(l, `${texts.privacy[l]}: YAi Retro Camera`, texts.privacy[l], `<header><a class="brand" href="${dirOf(l)}"><img src="/assets/icon.png" width="36" height="36" alt="">YAi Retro Camera</a>${lang('privacy/')}<a class="button sun small" href="${dirOf(l)}">${T('home')}</a></header><main class="paper"><div class="wrap"><h1>${T('privacy')}</h1><p>25.12.2026</p>${policy.map(([h, p]) => `<h2>${esc(h[l])}</h2><p>${esc(p[l])}</p>`).join('')}</div></main>${foot}<script type="application/json" id="words">{}</script><script type="module" src="${main}"></script>`, 'privacy/'));
  // The engine is one for all; names and notes are in the language of the page.
  fs.writeFileSync(path.join(out, `assets/engine-${code}.json`), JSON.stringify({ vertex: engine.vertex, fragment, names: engine.parameters.map(p => uniform(p[0])), cameras: cameras.map(c => ({ id: c.id, name: app_(c.name, l), note: app_(c.note, l), kind: c.kind, fps: c.fps, v: engine.parameters.map(p => c.filterConfig[p[0]] ?? p[1]) })) }));
});
fs.writeFileSync(path.join(out, '404.html'), page(2, 'YAi Retro Camera', 'YAi Retro Camera', `<main class="paper"><div class="wrap"><h1>404</h1><p><a href="/">YAi Retro Camera</a></p></div></main>`, ''));
fs.writeFileSync(path.join(out, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${HOME}/sitemap.xml\n`);
fs.writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${langs.flatMap((_, i) => ['', 'privacy/'].map(a => `<url><loc>${HOME}${dirOf(i)}${a}</loc></url>`)).join('')}</urlset>`);
if (missing.size) throw Error('No translation: ' + [...missing].join(' | '));
console.log('Site', release.version, count, 'cameras');
