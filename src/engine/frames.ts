import { BlendMode, BlurStyle, ClipOp, FilterMode, MipmapMode, PaintStyle, SkCanvas, SkImage, SkPath, Skia, SkSurface, TileMode } from '@shopify/react-native-skia';
import { Paper } from '../cameras/types';

/** Frames of old photographs, drawn from scratch: card, brass, glass and black album paper with their own grain, light and age. */
export const oldFrames: Paper[] = ['deckle', 'dated', 'rounded', 'cabinet', 'oval', 'case', 'glass', 'peel', 'album', 'worn', 'neg120', 'gold'];
type Write = (canvas: SkCanvas, value: string, x: number, y: number, size: number, face: 'title' | 'label' | 'body' | 'hand' | 'segment' | 'pixel', color: string, align?: 'left' | 'right' | 'center', glow?: number) => unknown;
interface Tools { make: (w: number, h: number) => SkSurface; text: Write; month: (at: number) => string; words: { studio: string; plate: string } }

const PAPER_SKSL = `uniform float2 size; uniform float3 base; uniform float age; uniform float fibre; uniform float seed;
float h(float2 p) { float3 a = fract(float3(p.x, p.y, p.x) * 0.1031); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
float n(float2 p) { float2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + float2(1, 0)), f.x), mix(h(i + float2(0, 1)), h(i + 1.0), f.x), f.y); }
half4 main(float2 p) {
    float u = min(size.x, size.y) / 1000.0; float2 q = p / u + seed * 17.0;
    float thread = n(float2(q.x * 0.9 + q.y * 0.25, q.y * 0.06)) * 0.5 + n(float2(q.x * 0.07, q.y * 0.8 - q.x * 0.2)) * 0.5;
    float grain = n(q * 0.75) * 0.6 + h(floor(q * 1.4)) * 0.4;
    float3 c = base * (1.0 + ((thread - 0.5) * 0.10 + (grain - 0.5) * 0.09) * fibre);
    float cloud = n(q * 0.0042) * 0.6 + n(q * 0.013) * 0.4;
    float2 m = min(p, size - p) / u;
    float rim = exp(-min(m.x, m.y) / 42.0) * (0.5 + n(q * 0.02));
    float old = clamp(rim * 0.9 + smoothstep(0.48, 0.8, cloud) * 0.55, 0.0, 1.0) * age;
    c = mix(c, c * float3(0.86, 0.72, 0.50), old);
    float2 id = floor(q / 58.0); float2 at = q - (id + 0.2 + 0.6 * float2(h(id + 2.0), h(id + 7.0))) * 58.0; float pick = h(id * 1.3);
    float spot = smoothstep(1.0 + 5.0 * fract(pick * 13.0), 0.0, length(at) + (n(q * 0.4) - 0.5) * 2.5) * step(1.0 - 0.2 * age, pick);
    c = mix(c, c * float3(0.72, 0.52, 0.34), spot * 0.7);
    return half4(half3(clamp(c, 0.0, 1.0)), 1.0);
}`;
let paperProgram: ReturnType<typeof Skia.RuntimeEffect.Make> = null;
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
function stock(w: number, h: number, color: string, age = .4, fibre = 1, seed = 1) {
    paperProgram ??= Skia.RuntimeEffect.Make(PAPER_SKSL);
    if (!paperProgram) throw new Error('Не удалось подготовить бумагу');
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setShader(paperProgram.makeShader([w, h, ...rgb(color), age, fibre, seed]));
    return p;
}
const ink = (color: string, alpha = 1) => { const p = Skia.Paint(); p.setAntiAlias(true); p.setColor(Skia.Color(color)); p.setAlphaf(alpha); return p; };
const line = (color: string, width: number, alpha = 1) => { const p = ink(color, alpha); p.setStyle(PaintStyle.Stroke); p.setStrokeWidth(width); return p; };
const soft = (color: string, blur: number, alpha: number) => { const p = ink(color, alpha); p.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, blur, true)); return p; };
const rect = (x: number, y: number, w: number, h: number) => { const p = Skia.Path.Make(); p.addRect(Skia.XYWHRect(x, y, w, h)); return p; };
const round = (x: number, y: number, w: number, h: number, r: number) => { const p = Skia.Path.Make(); p.addRRect(Skia.RRectXY(Skia.XYWHRect(x, y, w, h), r, r)); return p; };
const oval = (x: number, y: number, w: number, h: number) => { const p = Skia.Path.Make(); p.addOval(Skia.XYWHRect(x, y, w, h)); return p; };
const random = (seed: number) => { let s = seed * 9301 + 49297; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; };
/** Rectangle whose sides were cut with wavy scissors, torn or eaten by chemistry. */
function ragged(x: number, y: number, w: number, h: number, step: number, bite: number, seed: number, wave = true): SkPath {
    const p = Skia.Path.Make(), next = random(seed), side = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number, first: boolean) => {
        const count = Math.max(4, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
        for (let i = first ? 0 : 1; i <= count; i++) {
            const t = i / count, d = i === count || i === 0 ? 0 : wave ? (i % 2 ? bite : 0) * (.55 + next() * .6) : bite * next(), px = x0 + (x1 - x0) * t + nx * d, py = y0 + (y1 - y0) * t + ny * d;
            if (first && i === 0) p.moveTo(px, py);
            else if (wave) { const m = (i - .5) / count; p.quadTo(x0 + (x1 - x0) * m + nx * d * .5, y0 + (y1 - y0) * m + ny * d * .5, px, py); } else p.lineTo(px, py);
        }
    };
    side(x, y, x + w, y, 0, 1, true); side(x + w, y, x + w, y + h, -1, 0, false); side(x + w, y + h, x, y + h, 0, -1, false); side(x, y + h, x, y, 1, 0, false);
    p.close();
    return p;
}
/** The same rectangle with soft, flowing shores. */
function blob(x: number, y: number, w: number, h: number, step: number, bite: number, seed: number): SkPath {
    const next = random(seed), points: [number, number][] = [], side = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => {
        const count = Math.max(3, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
        for (let i = 0; i < count; i++) { const t = (i + next() * .6) / count, d = bite * next(); points.push([x0 + (x1 - x0) * t + nx * d, y0 + (y1 - y0) * t + ny * d]); }
    };
    side(x, y, x + w, y, 0, 1); side(x + w, y, x + w, y + h, -1, 0); side(x + w, y + h, x, y + h, 0, -1); side(x, y + h, x, y, 1, 0);
    const p = Skia.Path.Make(), middle = (i: number) => { const a = points[i % points.length], b = points[(i + 1) % points.length]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const; };
    p.moveTo(...middle(0));
    for (let i = 1; i <= points.length; i++) p.quadTo(...points[i % points.length], ...middle(i));
    p.close();
    return p;
}
function photo(c: SkCanvas, image: SkImage, x: number, y: number, w: number, h: number, shape?: SkPath) {
    const own = image.width() / image.height(), want = w / h, cw = own > want ? want / own : 1, ch = own > want ? 1 : own / want;
    c.save();
    if (shape) c.clipPath(shape, ClipOp.Intersect, true);
    c.drawImageRectOptions(image, Skia.XYWHRect(image.width() * (1 - cw) / 2, image.height() * (1 - ch) * .25, image.width() * cw, image.height() * ch), Skia.XYWHRect(x, y, w, h), FilterMode.Linear, MipmapMode.Linear, Skia.Paint());
    c.restore();
}
/** Dark inner edge: the card lies above the picture. */
function sunk(c: SkCanvas, shape: SkPath, u: number, depth = 1) {
    c.save();
    c.clipPath(shape, ClipOp.Intersect, true);
    const p = line('#000000', 26 * u * depth, .55);
    p.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 11 * u * depth, true));
    c.translate(0, 5 * u * depth);
    c.drawPath(shape, p);
    c.restore();
}
function lifted(c: SkCanvas, shape: SkPath, u: number, height = 1) { c.save(); c.translate(0, 7 * u * height); c.drawPath(shape, soft('#000000', 14 * u * height, .55)); c.restore(); }
function metal(w: number, h: number, stops: string[], angle = 1) {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setShader(Skia.Shader.MakeLinearGradient(Skia.Point(0, 0), Skia.Point(w * angle, h), stops.map(x => Skia.Color(x)), null, TileMode.Mirror));
    return p;
}
const BRASS = ['#8A6426', '#E9CB82', '#B58A3E', '#FBE9B6', '#9A7230', '#D9B565', '#7A5720'];
/** Draws one developed frame into an old frame. The caller owns the picture and the returned surface. */
export function drawOldFrame(kind: Paper, image: SkImage, note: string, long: number, at: number, tools: Tools): SkSurface {
    const { make, text } = tools, wide = image.width() >= image.height(), ratio = image.width() / image.height(), seed = at % 89 + 1;
    const tall = (inside: number) => wide ? [long, long / ratio * inside] : [long * ratio * inside, long];
    if (kind === 'deckle' || kind === 'worn' || kind === 'rounded') {
        const [w, h] = tall(1.02), u = Math.min(w, h) / 1000, m = 26 * u, made = make(w, h), c = made.getCanvas();
        c.drawRect(Skia.XYWHRect(0, 0, w, h), stock(w, h, kind === 'rounded' ? '#3A302A' : '#27231F', .3, 1.4, seed));
        const card = kind === 'rounded' ? round(m, m, w - m * 2, h - m * 2, 46 * u) : kind === 'deckle' ? ragged(m, m, w - m * 2, h - m * 2, 13 * u, 9 * u, seed) : ragged(m, m, w - m * 2, h - m * 2, 21 * u, 4 * u, seed, false);
        if (kind === 'worn') {
            // A corner that was torn off long ago.
            const cut = Skia.Path.Make(), next = random(seed + 3), x = w - m, y = m;
            cut.moveTo(x - 150 * u, y - 20 * u);
            for (let i = 1; i <= 9; i++) cut.lineTo(x - 150 * u + i * 19 * u + next() * 10 * u, y + i * 13 * u + next() * 12 * u);
            cut.lineTo(x + 40 * u, y - 40 * u);
            cut.close();
            card.op(cut, 0);
        }
        lifted(c, card, u);
        c.drawPath(card, stock(w, h, kind === 'rounded' ? '#F6F1E6' : '#F1E9D8', kind === 'worn' ? 1 : .45, .8, seed + 4));
        const edge = (kind === 'rounded' ? 22 : 46) * u, foot = note ? 62 * u : 0, x = m + edge, y = m + edge, pw = w - x * 2, ph = h - y * 2 - foot, hole = kind === 'rounded' ? round(x, y, pw, ph, 30 * u) : rect(x, y, pw, ph);
        c.save();
        c.clipPath(card, ClipOp.Intersect, true);
        photo(c, image, x, y, pw, ph, hole);
        c.drawPath(hole, line('#2A1F14', 1.6 * u, .35));
        if (note) text(c, note, w / 2, h - m - 30 * u, 60 * u, 'hand', '#3A3A56', 'center');
        if (kind === 'worn') {
            const next = random(seed + 11);
            for (let k = 0; k < 2; k++) {
                // Folds: white where the picture broke, a shadow on one side.
                const fold = Skia.Path.Make(), across = k === 0, from = (.3 + next() * .4) * (across ? h : w);
                fold.moveTo(across ? 0 : from, across ? from : 0);
                for (let i = 1; i <= 26; i++) { const t = i / 26, d = from + (next() - .5) * 9 * u + Math.sin(t * 4 + k) * 9 * u; fold.lineTo(across ? t * w : d, across ? d : t * h); }
                const dark = line('#000000', 16 * u, .22);
                dark.setMaskFilter(Skia.MaskFilter.MakeBlur(BlurStyle.Normal, 7 * u, true));
                c.save(); c.translate(across ? 0 : 6 * u, across ? 6 * u : 0); c.drawPath(fold, dark); c.restore();
                c.drawPath(fold, line('#F3EBDA', (2.6 - k) * u, .85));
            }
            for (let i = 0; i < 70; i++) { const s = next() * 4, a = next() * w, b = next() * h; c.drawCircle(a, b, (.6 + s * .5) * u, ink('#F0E7D4', .55)); }
        }
        c.restore();
        return made;
    }
    if (kind === 'dated') {
        const [w, h] = tall(1.02), u = Math.min(w, h) / 1000, m = 58 * u, foot = 40 * u, made = make(w, h), c = made.getCanvas();
        c.drawRect(Skia.XYWHRect(0, 0, w, h), stock(w, h, '#F6F0E1', .55, .6, seed));
        photo(c, image, m, m, w - m * 2, h - m * 2 - foot);
        c.drawRect(Skia.XYWHRect(m, m, w - m * 2, h - m * 2 - foot), line('#3A2D1C', 1.5 * u, .3));
        const y = h - m * .62;
        text(c, tools.month(at), w - m, y, 25 * u, 'label', '#7C6F5C', 'right');
        if (note) text(c, note, m, y + 6 * u, 52 * u, 'hand', '#34406A');
        return made;
    }
    if (kind === 'cabinet') {
        // Studio card of the 1880s: stout board, gilt bevel, name of the studio pressed in gold.
        const w = long * .68, h = long, u = w / 1000, made = make(w, h), c = made.getCanvas(), m = 74 * u, ph = h - 330 * u;
        c.drawRect(Skia.XYWHRect(0, 0, w, h), stock(w, h, '#4A3324', .5, 1.1, seed));
        c.drawRRect(Skia.RRectXY(Skia.XYWHRect(9 * u, 9 * u, w - 18 * u, h - 18 * u), 20 * u, 20 * u), (() => { const p = metal(w, h, BRASS); p.setStyle(PaintStyle.Stroke); p.setStrokeWidth(9 * u); return p; })());
        const spot = rect(m, m, w - m * 2, ph);
        lifted(c, spot, u, .5);
        photo(c, image, m, m, w - m * 2, ph, spot);
        c.drawPath(spot, line('#D9B565', 2.4 * u, .8));
        c.drawPath(rect(m - 13 * u, m - 13 * u, w - m * 2 + 26 * u, ph + 26 * u), line('#C99F57', 1.6 * u, .7));
        const base = m + ph + 118 * u;
        text(c, note || tools.words.studio, w / 2, base, note ? 104 * u : 72 * u, note ? 'hand' : 'title', '#E3BE72', 'center');
        c.drawLine(w * .2, base + 38 * u, w * .43, base + 38 * u, line('#C99F57', 2 * u, .9));
        c.drawLine(w * .57, base + 38 * u, w * .8, base + 38 * u, line('#C99F57', 2 * u, .9));
        const gem = Skia.Path.Make(); gem.moveTo(w / 2, base + 24 * u); gem.lineTo(w / 2 + 15 * u, base + 38 * u); gem.lineTo(w / 2, base + 52 * u); gem.lineTo(w / 2 - 15 * u, base + 38 * u); gem.close();
        c.drawPath(gem, ink('#E3BE72'));
        text(c, String(new Date(at).getFullYear()), w / 2, base + 100 * u, 42 * u, 'title', '#C99F57', 'center');
        return made;
    }
    if (kind === 'oval') {
        const w = long * .78, h = long, u = w / 1000, made = make(w, h), c = made.getCanvas(), ow = 690 * u, oh = 890 * u, x = (w - ow) / 2, y = 130 * u, hole = oval(x, y, ow, oh);
        c.drawRect(Skia.XYWHRect(0, 0, w, h), stock(w, h, '#D8CBB1', .75, 1.3, seed));
        c.drawRect(Skia.XYWHRect(34 * u, 34 * u, w - 68 * u, h - 68 * u), line('#9A8763', 2 * u, .55));
        for (const [grow, color, a] of [[46, '#FFFFFF', .5], [42, '#8B7650', .55], [18, '#8B7650', .4]] as const) c.drawPath(oval(x - grow * u, y - grow * u, ow + grow * 2 * u, oh + grow * 2 * u), line(color, 2.4 * u, a));
        photo(c, image, x, y, ow, oh, hole);
        sunk(c, hole, u);
        c.drawPath(hole, line('#F7EFDC', 5 * u, .9));
        text(c, note || tools.words.studio, w / 2, h - 100 * u, note ? 88 * u : 46 * u, note ? 'hand' : 'title', '#6E5835', 'center');
        return made;
    }
    if (kind === 'case') {
        // Daguerreotype case: dark velvet, stamped brass mat with an arched window.
        const w = long * .82, h = long, u = w / 1000, made = make(w, h), c = made.getCanvas(), m = 62 * u, iw = w - m * 2, ih = h - m * 2;
        c.drawRect(Skia.XYWHRect(0, 0, w, h), stock(w, h, '#3A1216', .2, 2.4, seed));
        const mat = round(m, m, iw, ih, 16 * u), hole = Skia.Path.Make(), hx = m + 138 * u, hw = iw - 276 * u, hy = m + 150 * u, hh = ih - 300 * u;
        hole.moveTo(hx, hy + 210 * u); hole.cubicTo(hx, hy + 40 * u, hx + hw * .24, hy, hx + hw / 2, hy); hole.cubicTo(hx + hw * .76, hy, hx + hw, hy + 40 * u, hx + hw, hy + 210 * u);
        hole.lineTo(hx + hw, hy + hh - 210 * u); hole.cubicTo(hx + hw, hy + hh - 40 * u, hx + hw * .76, hy + hh, hx + hw / 2, hy + hh); hole.cubicTo(hx + hw * .24, hy + hh, hx, hy + hh - 40 * u, hx, hy + hh - 210 * u); hole.close();
        lifted(c, mat, u, 1.3);
        c.drawPath(mat, metal(w, h * .8, BRASS));
        c.save(); c.clipPath(mat, ClipOp.Intersect, true);
        const dust = stock(w, h, '#B9954E', .6, 3.2, seed + 2); dust.setBlendMode(BlendMode.SoftLight); dust.setAlphaf(.8); c.drawPath(mat, dust);
        c.restore();
        // Beads along the mat.
        for (let i = 0; i < 46; i++) for (const y of [m + 26 * u, h - m - 26 * u]) { const x = m + 34 * u + i * (iw - 68 * u) / 45; c.drawCircle(x, y, 6.5 * u, ink('#FFF0BF', .85)); c.drawCircle(x + 1.6 * u, y + 2 * u, 5 * u, ink('#8A6426', .75)); }
        for (let i = 1; i < 57; i++) for (const x of [m + 26 * u, w - m - 26 * u]) { const y = m + 26 * u + i * (ih - 52 * u) / 57; c.drawCircle(x, y, 6.5 * u, ink('#FFF0BF', .85)); c.drawCircle(x + 1.6 * u, y + 2 * u, 5 * u, ink('#8A6426', .75)); }
        c.save(); c.translate(0, -3 * u); c.drawPath(hole, line('#FFF4CC', 9 * u, .9)); c.restore();
        photo(c, image, hx, hy, hw, hh, hole);
        sunk(c, hole, u, 1.2);
        c.drawPath(hole, line('#6B4A1D', 4 * u, .9));
        if (note) text(c, note, w / 2, h - m - 62 * u, 62 * u, 'hand', '#4A300F', 'center');
        return made;
    }
    if (kind === 'glass') {
        // Glass plate bound with black paper tape; a lamp shines through it.
        const [w, h] = tall(1), u = Math.min(w, h) / 1000, m = 52 * u, made = make(w, h), c = made.getCanvas();
        c.drawRect(Skia.XYWHRect(0, 0, w, h), stock(w, h, '#1B1917', .2, 2, seed));
        const hole = ragged(m, m, w - m * 2, h - m * 2, 46 * u, 5 * u, seed, false);
        photo(c, image, m, m, w - m * 2, h - m * 2, hole);
        sunk(c, hole, u, .7);
        c.save(); c.clipPath(hole, ClipOp.Intersect, true);
        const gleam = Skia.Paint(); gleam.setShader(Skia.Shader.MakeLinearGradient(Skia.Point(0, 0), Skia.Point(w * .75, h * .6), [Skia.Color('rgba(255,255,255,0.20)'), Skia.Color('rgba(255,255,255,0.02)'), Skia.Color('rgba(255,255,255,0.10)'), Skia.Color('rgba(255,255,255,0)')], [0, .32, .46, .6], TileMode.Clamp));
        c.drawRect(Skia.XYWHRect(0, 0, w, h), gleam);
        c.restore();
        for (const [x, y, a] of [[m, m, 1], [w - m, m, -1], [m, h - m, -1], [w - m, h - m, 1]] as const) c.drawLine(0 + (x > w / 2 ? w : 0), 0 + (y > h / 2 ? h : 0), x, y, line('#000000', 2 * u * Math.abs(a), .8));
        const lw = 300 * u, lh = 74 * u, tag = ragged(m * .5, h - m - lh * .55, lw, lh, 30 * u, 3 * u, seed + 5, false);
        lifted(c, tag, u, .5);
        c.drawPath(tag, stock(w, h, '#EFE3C6', .9, 1, seed + 6));
        text(c, note || `${tools.words.plate} ${at % 900 + 100}`, m * .5 + lw / 2, h - m + lh * .13, note ? 44 * u : 40 * u, 'hand', '#2B2F45', 'center');
        return made;
    }
    if (kind === 'peel') {
        const [w, h] = tall(1.03), u = Math.min(w, h) / 1000, m = 72 * u, made = make(w, h), c = made.getCanvas();
        c.drawRect(Skia.XYWHRect(0, 0, w, h), stock(w, h, '#F7F4EC', .35, .5, seed));
        const pw = w - m * 2, ph = h - m * 2 - (note ? 46 * u : 0);
        // Developer that ran out past the picture: soft brown shores, then black.
        const pool = (out: number, bite: number, step: number, k: number) => blob(m - out * u, m - out * u, pw + out * 2 * u, ph + out * 2 * u, step * u, bite * u, seed + k);
        for (const [out, bite, step, color, a, k] of [[34, 34, 60, '#8A6A45', .28, 1], [22, 26, 44, '#4A3522', .5, 2], [11, 15, 26, '#15110E', .96, 3]] as const) c.drawPath(pool(out, bite, step, k), ink(color, a));
        photo(c, image, m, m, pw, ph, blob(m, m, pw, ph, 22 * u, 6 * u, seed + 4));
        if (note) text(c, note, w / 2, h - 34 * u, 56 * u, 'hand', '#2B2B33', 'center');
        return made;
    }
    if (kind === 'album') {
        const [w, h] = tall(1.02), u = Math.min(w, h) / 1000, m = 108 * u, foot = 70 * u, made = make(w, h), c = made.getCanvas(), pw = w - m * 2, ph = h - m * 2 - foot;
        c.drawRect(Skia.XYWHRect(0, 0, w, h), stock(w, h, '#23201E', .1, 2.6, seed));
        const card = rect(m - 20 * u, m - 20 * u, pw + 40 * u, ph + 40 * u);
        lifted(c, card, u, .9);
        c.drawPath(card, stock(w, h, '#F3ECDC', .5, .7, seed + 1));
        photo(c, image, m, m, pw, ph);
        for (const [x, y, sx, sy] of [[m - 32 * u, m - 32 * u, 1, 1], [m + pw + 32 * u, m - 32 * u, -1, 1], [m - 32 * u, m + ph + 32 * u, 1, -1], [m + pw + 32 * u, m + ph + 32 * u, -1, -1]] as const) {
            const t = Skia.Path.Make(), s = 112 * u;
            t.moveTo(x, y); t.lineTo(x + s * sx, y); t.lineTo(x, y + s * sy); t.close();
            lifted(c, t, u, .35);
            c.drawPath(t, stock(w, h, '#3B3633', 0, 2, seed + 3));
            c.drawLine(x + s * sx, y, x, y + s * sy, line('#FFFFFF', 1.6 * u, .22));
        }
        text(c, note || new Date(at).getFullYear().toString(), w / 2, h - 58 * u, 76 * u, 'hand', '#E9E4D6', 'center');
        return made;
    }
    if (kind === 'neg120') {
        // Whole negative with its clear base, cut roughly by the enlarger's filed holder.
        const [w, h] = tall(1), u = Math.min(w, h) / 1000, m = 64 * u, made = make(w, h), c = made.getCanvas();
        c.drawRect(Skia.XYWHRect(0, 0, w, h), stock(w, h, '#FBFAF6', .1, .3, seed));
        c.drawPath(ragged(12 * u, 12 * u, w - 24 * u, h - 24 * u, 26 * u, 9 * u, seed, false), ink('#0B0A09'));
        const hole = round(m, m, w - m * 2, h - m * 2, 9 * u);
        photo(c, image, m, m, w - m * 2, h - m * 2, hole);
        c.drawPath(hole, line('#000000', 5 * u, .6));
        text(c, note || 'YAI SAFETY FILM', w * .1, m - 20 * u, 26 * u, 'label', '#E9DDBF');
        text(c, String(at % 11 + 1), w * .5, m - 18 * u, 32 * u, 'label', '#E9DDBF', 'center');
        const arrow = Skia.Path.Make(); arrow.moveTo(w * .87, m - 40 * u); arrow.lineTo(w * .9, m - 28 * u); arrow.lineTo(w * .87, m - 16 * u); arrow.close();
        c.drawPath(arrow, ink('#E9DDBF'));
        text(c, `${at % 11 + 1}A`, w * .9, h - 22 * u, 28 * u, 'label', '#E9DDBF', 'right');
        return made;
    }
    // 'gold': carved gilt frame with a linen mat.
    const [w, h] = tall(1.03), u = Math.min(w, h) / 1000, made = make(w, h), c = made.getCanvas(), rail = 104 * u, mat = 66 * u;
    const steps = [[0, ['#5A3F16', '#C9A253', '#7E5B22']], [12, ['#FBE7AE', '#B98C3E', '#F2D38A', '#8C6526']], [34, ['#6B4A1B', '#D4AC5C', '#5E4116']], [58, ['#FFF0C4', '#C79A48', '#FFE7A6', '#9A7230']], [88, ['#4A3210', '#A97F37']]] as const;
    for (const [inset, stops] of steps) c.drawRect(Skia.XYWHRect(inset * u, inset * u, w - inset * 2 * u, h - inset * 2 * u), metal(w, h, [...stops], .7));
    const count = Math.round((w * 2 + h * 2) / (30 * u)), per = (w + h - rail) * 2;
    for (let i = 0; i < count; i++) {
        let d = i / count * per; const a = 46 * u, W = w - a * 2, H = h - a * 2, k = (W + H) * 2 / per; d *= k;
        const [x, y] = d < W ? [a + d, a] : d < W + H ? [a + W, a + d - W] : d < W * 2 + H ? [a + W - (d - W - H), a + H] : [a, a + H - (d - W * 2 - H)];
        c.drawCircle(x, y, 10.5 * u, ink('#4E3512', .8)); c.drawCircle(x - 1.8 * u, y - 2.2 * u, 7.6 * u, ink('#F6DB97', .95));
    }
    for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) c.drawLine(x, y, x === 0 ? rail : w - rail, y === 0 ? rail : h - rail, line('#3A270C', 2 * u, .6));
    const linen = rect(rail, rail, w - rail * 2, h - rail * 2);
    c.drawPath(linen, stock(w, h, '#E9E0CC', .35, 2, seed));
    sunk(c, linen, u, .9);
    const x = rail + mat, foot = note ? 44 * u : 0, pw = w - x * 2, ph = h - x * 2 - foot, hole = rect(x, x, pw, ph);
    photo(c, image, x, x, pw, ph);
    sunk(c, hole, u, .45);
    c.drawPath(rect(x - 5 * u, x - 5 * u, pw + 10 * u, ph + 10 * u), line('#C9A253', 5 * u));
    if (note) text(c, note, w / 2, h - rail - 26 * u, 58 * u, 'hand', '#4A3A22', 'center');
    return made;
}
